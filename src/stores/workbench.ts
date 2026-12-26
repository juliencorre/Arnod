import { defineStore } from "pinia";
import { computed, reactive, ref, toRaw, watch, type ComputedRef } from "vue";

import { events, ipc, IpcError } from "@/lib/ipc";
import { movedPath, parentPath, stepTestOf } from "@/lib/tree";
import { targetOf } from "@/lib/url";
import { useContractsStore } from "@/stores/contracts";
import { useDatasetsStore } from "@/stores/datasets";
import { useEditorViewStore } from "@/stores/editorView";
import { useFlowsStore } from "@/stores/flows";
import { contentKey, MAIN_WINDOW, useWindowsStore } from "@/stores/windows";
import { useToastStore } from "@/stores/toasts";
import type {
  ConflictSide,
  ContentRef,
  Protocol,
  FilesChange,
  RequestConflict,
  DrawnValue,
  EnvironmentDoc,
  EnvironmentsView,
  EnvironmentUsage,
  ProjectChange,
  RequestDoc,
  RequestResult,
  RequestStatuses,
  RunView,
  SendOutcome,
  ShownStep,
  TestView,
  TreeNode,
  TreeView,
  VariableUser,
  PathGeneralization,
  TransferredTrial,
  NetworkFailure,
  NewEnvironment,
  PastedTest,
  VariableScope,
} from "@/types/ipc";

/** Attente après la dernière modification avant l'enregistrement automatique (EP1). */
export const AUTOSAVE_MS = 600;

/** État d'enregistrement d'une requête ouverte (EP1). */
export type SaveState = "saved" | "pending" | "saving" | "error";

/**
 * Issue d'un enregistrement (plan qualité, R6) : écrit (ou rien à écrire), suspendu (conflit,
 * fichier supprimé hors d'Arnod, secret en attente d'un choix) ou en échec. L'appelant qui
 * ferme, détache, déplace ou quitte s'arrête sur tout autre résultat que `saved`.
 */
export type SaveOutcome = "saved" | "held" | "failed";

/** Valeur rangée dans une variable (docs/plan-test-une-page.md, R7). */
export interface KeptValue {
  /** Nom de la variable. */
  name: string;
  /** Retire la variable créée ; `null` si elle lisait déjà la valeur. */
  undo: (() => void) | null;
}

/** Requête ouverte : brouillon, version enregistrée, dernière réponse. */
export interface Editor {
  /** Numéro de l'éditeur : il le garde quand sa requête change de nom ou de place. */
  serial: number;
  projectId: string;
  path: string;
  draft: RequestDoc | null;
  /** Brouillon tel qu'enregistré, en JSON, pour savoir s'il a changé. */
  saved: string;
  outcome: SendOutcome | null;
  /** Heure de réception de la dernière réponse (EP9). */
  receivedAt: Date | null;
  sending: boolean;
  sendError: string | null;
  /** Lot H : échec réseau classé du dernier envoi (5.1-i). */
  sendFailure?: NetworkFailure | null;
  /** Lecture impossible (fichier supprimé, illisible). */
  loadError: string | null;
  /**
   * Lot I : fichier modifié sur le disque (hors d'Arnod ou dans une autre fenêtre) alors que
   * l'onglet a un brouillon. Tant qu'il n'est pas réglé, rien n'est enregistré (R9).
   */
  conflict: RequestConflict | null;
  /** Version choisie pour chaque élément en conflit (« disque » ou « brouillon »). */
  choices: Record<string, ConflictSide>;
  /** Lot I : fichier supprimé hors d'Arnod alors que l'onglet a un brouillon (R4). */
  removedOnDisk: boolean;
  /** Lot I : relue depuis le disque il y a quelques secondes (R3). */
  reloaded: boolean;
  /** Lot I : heure du début du brouillon, montrée dans le conflit. */
  draftSince: Date | null;
  execId: string | null;
  saveState: SaveState;
  /** Raison d'un enregistrement impossible (B7). */
  saveError: string | null;
  /**
   * Requête telle qu'envoyée la dernière fois, en JSON aux clés triées (lot E, R12) : de quoi
   * dire « modifié, pas encore envoyé » et y revenir. `null` avant le premier envoi.
   */
  sent: string | null;
  /**
   * Lot K (4.2-c) : un secret est saisi en clair dans l'authentification. Rien n'est enregistré
   * tant que l'utilisateur n'a pas choisi : variable locale ou laisser dans la requête.
   */
  secretHold?: boolean;
}

/** JSON aux clés triées : deux requêtes égales ont le même texte, quel que soit l'ordre. */
function canonical(value: unknown): string {
  return JSON.stringify(value, (_key, item: unknown) =>
    item !== null && typeof item === "object" && !Array.isArray(item)
      ? Object.fromEntries(
          Object.entries(item as Record<string, unknown>).sort(([a], [b]) => a.localeCompare(b)),
        )
      : item,
  );
}

/** Action en attente de la confirmation d'un environnement protégé (R8). */
export type PendingConfirmation =
  | { kind: "send"; key: string }
  /**
   * `stay` : lancé depuis la page d'un test ou d'un contrat, ou depuis l'accueil du projet, le run
   * s'y affiche (T10, E9, PA6).
   */
  | { kind: "run"; projectId: string; folder: string; stay?: boolean }
  | { kind: "contractRun"; projectId: string; path: string; stay?: boolean }
  | { kind: "retry"; projectId: string }
  /** Sélection multiple (4.1-a quater), ou tests relancés depuis l'accueil. */
  | { kind: "selection"; projectId: string; paths: string[]; stay?: boolean };

/** Lot I : résumé d'un lot de changements faits hors d'Arnod (« 4 requêtes modifiées, 1 ajoutée »). */
export function filesSummary(change: FilesChange): string {
  const parts = (
    [
      [change.modified.length, "modifiée", "modifiées"],
      [change.added.length, "ajoutée", "ajoutées"],
      [change.removed.length, "supprimée", "supprimées"],
      [change.renamed.length, "renommée", "renommées"],
    ] as const
  ).filter(([n]) => n > 0);
  return parts
    .map(([n, one, many], index) => {
      const noun = index === 0 ? (n === 1 ? "requête " : "requêtes ") : "";
      return `${String(n)} ${noun}${n === 1 ? one : many}`;
    })
    .join(", ");
}

/** Clé d'une requête ouverte. */
export function requestKey(projectId: string, path: string): string {
  return contentKey({ kind: "request", projectId, path });
}

/** Nœuds de chaque arborescence lue, par chemin : relire un projet en rend une nouvelle. */
const byPath = new WeakMap<TreeNode[], Map<string, TreeNode>>();

function nodesByPath(nodes: TreeNode[]): Map<string, TreeNode> {
  const known = byPath.get(nodes);
  if (known) return known;
  const index = new Map<string, TreeNode>();
  const add = (list: TreeNode[]): void => {
    for (const node of list) {
      index.set(node.path, node);
      if (node.kind === "folder") add(node.children);
    }
  };
  add(nodes);
  byPath.set(nodes, index);
  return index;
}

/** Nœud de requête d'une arborescence, par son chemin : chaque onglet le demande à chaque dessin. */
export function findRequest(nodes: TreeNode[], path: string): TreeNode | null {
  return nodesByPath(toRaw(nodes)).get(path) ?? null;
}

/**
 * Établi : données des projets ouverts (arborescence, environnements, run) et
 * requêtes ouvertes dans les onglets de cette fenêtre. Aucune règle métier :
 * le store affiche l'état renvoyé par le cœur. Les modifications faites dans
 * une autre fenêtre arrivent par `arnod://projet` (F11).
 */
export const useWorkbenchStore = defineStore("workbench", () => {
  const windows = useWindowsStore();
  const trees = ref<Record<string, TreeView>>({});
  const environments = ref<Record<string, EnvironmentsView>>({});
  /**
   * Environnement à montrer à la prochaine ouverture de la page des environnements (AM43), et le
   * secret à saisir (7.1-e, S19).
   */
  const environmentFocus = ref<{ projectId: string; name: string; secret: string | null } | null>(
    null,
  );
  const runs = ref<Record<string, RunView | null>>({});
  /** Dernière exécution de chaque requête, par projet (`docs/plan-fin-premier-usage.md`, R5). */
  const statuses = ref<Record<string, RequestStatuses>>({});
  const editors = reactive<Record<string, Editor>>({});
  /** Projets dépliés dans la barre latérale. */
  const expanded = ref<string[]>([]);
  const pending = ref<PendingConfirmation | null>(null);
  const loading = new Map<string, Promise<void>>();
  let subscribed = false;

  // --- Projets ---------------------------------------------------------------

  /** Charge un projet une fois : arborescence, environnements, dernier run, statuts. */
  function loadProject(projectId: string): Promise<void> {
    if (trees.value[projectId]) return Promise.resolve();
    const existing = loading.get(projectId);
    if (existing) return existing;
    const load = (async () => {
      const [tree, envs, last, known] = await Promise.all([
        ipc.treeLoad(projectId),
        ipc.environmentsLoad(projectId),
        ipc.runLast(projectId),
        ipc.requestStatuses(projectId),
      ]);
      trees.value[projectId] = tree;
      environments.value[projectId] = envs;
      if (!(projectId in runs.value)) runs.value[projectId] = last;
      if (!(projectId in statuses.value)) statuses.value[projectId] = known;
    })().finally(() => loading.delete(projectId));
    loading.set(projectId, load);
    return load;
  }

  /**
   * Attend la fin de l'ouverture du projet, si elle est en cours. Ce qu'elle a lu peut dater d'avant
   * un changement reçu entre-temps : il se relit après elle, jamais pendant.
   */
  async function whenLoaded(projectId: string): Promise<void> {
    await loading.get(projectId)?.catch(() => undefined);
  }

  /** Étiquettes d'un dossier (V2, lot B, ET1) : elles valent pour tout ce qu'il contient. */
  async function setFolderTags(projectId: string, path: string, tags: string[]): Promise<void> {
    await ipc.treeSetFolderTags(projectId, path, tags);
    await refreshTree(projectId);
  }

  async function refreshTree(projectId: string): Promise<void> {
    trees.value[projectId] = await ipc.treeLoad(projectId);
  }

  /**
   * Environnements d'un projet replié, pour sa pastille dans la barre latérale : lus une fois,
   * sans déplier le projet ; une erreur (projet illisible) laisse la pastille absente.
   */
  async function peekEnvironments(projectId: string): Promise<void> {
    if (projectId in environments.value) return;
    try {
      const view = await ipc.environmentsLoad(projectId);
      if (!(projectId in environments.value)) environments.value[projectId] = view;
    } catch {
      // Le projet s'ouvrira avec son erreur quand on le dépliera.
    }
  }

  async function refreshEnvironments(projectId: string): Promise<void> {
    environments.value[projectId] = await ipc.environmentsLoad(projectId);
  }

  function isExpanded(projectId: string): boolean {
    return expanded.value.includes(projectId);
  }

  async function expand(projectId: string): Promise<void> {
    if (!isExpanded(projectId)) expanded.value = [...expanded.value, projectId];
    await loadProject(projectId);
  }

  function collapse(projectId: string): void {
    expanded.value = expanded.value.filter((id) => id !== projectId);
  }

  async function toggleFolder(projectId: string, path: string): Promise<void> {
    const tree = trees.value[projectId];
    if (!tree) return;
    tree.collapsed = tree.collapsed.includes(path)
      ? tree.collapsed.filter((p) => p !== path)
      : [...tree.collapsed, path];
    await ipc.treeSetCollapsed(projectId, tree.collapsed);
  }

  function activeEnvironment(projectId: string): string | null {
    return environments.value[projectId]?.active ?? null;
  }

  // --- Requêtes ouvertes -----------------------------------------------------

  /** Dernier numéro donné à un éditeur (`Editor.serial`). */
  let lastSerial = 0;

  /** Brouillon d'une requête ouverte, lu une fois. */
  async function openEditor(projectId: string, path: string): Promise<Editor> {
    const key = requestKey(projectId, path);
    const existing = editors[key];
    if (existing) return existing;
    const editor: Editor = {
      serial: ++lastSerial,
      projectId,
      path,
      draft: null,
      saved: "",
      outcome: null,
      receivedAt: null,
      sending: false,
      sendError: null,
      loadError: null,
      conflict: null,
      choices: {},
      removedOnDisk: false,
      reloaded: false,
      draftSince: null,
      execId: null,
      saveState: "saved",
      saveError: null,
      sent: null,
    };
    editors[key] = editor;
    await Promise.all([
      loadProject(projectId).catch(() => undefined),
      reload(key),
      loadResult(key),
    ]);
    return editors[key] ?? editor;
  }

  /**
   * Applique le dernier envoi d'une requête, fait dans une autre fenêtre (R5) :
   * « Envoi en cours… », puis la réponse ou l'erreur.
   */
  function applyResult(result: RequestResult): void {
    const editor = editors[requestKey(result.projectId, result.path)];
    if (!editor) return;
    editor.sending = result.sending;
    editor.outcome = result.outcome;
    editor.sendError = result.error;
    editor.sendFailure = result.failure ?? null;
    editor.receivedAt = result.receivedAt === null ? null : new Date(result.receivedAt);
    if (result.request !== null) editor.sent = canonical(result.request);
  }

  /** Reprend le dernier envoi gardé par le cœur, pour une requête ouverte ici (D2). */
  async function loadResult(key: string): Promise<void> {
    const opened = editors[key];
    if (!opened) return;
    const result = await ipc.requestResult(opened.projectId, opened.path).catch(() => null);
    const editor = editors[key];
    if (result && editor && !editor.sending && editor.outcome === null) applyResult(result);
  }

  /**
   * Relit la requête du disque. Une frappe faite pendant la lecture n'est pas écrasée (IN9) : le
   * brouillon reste et, si le fichier a changé depuis sa base, le conflit se règle élément par
   * élément (lot I).
   */
  async function reload(key: string): Promise<void> {
    const editor = editors[key];
    if (!editor) return;
    const before = editor.draft ? draftText(key) : null;
    try {
      const request = await ipc.requestRead(editor.projectId, editor.path);
      if (before !== null && editor.draft && draftText(key) !== before) {
        if (JSON.stringify(request) !== editor.saved) await detectConflict(key);
        return;
      }
      editor.draft = request;
      editor.saved = JSON.stringify(request);
      editor.loadError = null;
      editor.conflict = null;
      editor.choices = {};
      editor.removedOnDisk = false;
      editor.draftSince = null;
    } catch (caught) {
      editor.draft = null;
      editor.loadError = caught instanceof Error ? caught.message : String(caught);
    }
  }

  /**
   * Brouillon sérialisé de chaque requête ouverte. Calculé une fois par modification, quel que
   * soit le nombre de lecteurs (enregistrement automatique, pastilles des onglets et de l'arbre).
   */
  const serialized = new Map<string, ComputedRef<string | null>>();

  function draftText(key: string): string | null {
    let text = serialized.get(key);
    if (!text) {
      text = computed(() => {
        const draft = editors[key]?.draft;
        return draft ? JSON.stringify(draft) : null;
      });
      serialized.set(key, text);
    }
    return text.value;
  }

  /** Requête modifiée ou non : une frappe ne redessine onglets et arbre que si la réponse change. */
  const modified = new Map<string, ComputedRef<boolean>>();

  function isDirty(key: string): boolean {
    // Sans requête ouverte, rien à comparer (ni à mémoriser : une ligne de l'arbre par requête).
    if (!editors[key]?.draft) return false;
    let answer = modified.get(key);
    if (!answer) {
      answer = computed(() => {
        const editor = editors[key];
        return editor?.draft ? draftText(key) !== editor.saved : false;
      });
      modified.set(key, answer);
    }
    return answer.value;
  }

  /** Brouillon aux clés triées, calculé une fois par modification et seulement après un envoi. */
  const canonicalDrafts = new Map<string, ComputedRef<string | null>>();

  /** La requête a changé depuis son dernier envoi (lot E, R12, écart 4.2-b). */
  function isChangedSinceSent(key: string): boolean {
    const editor = editors[key];
    if (!editor?.draft || editor.sent === null) return false;
    let text = canonicalDrafts.get(key);
    if (!text) {
      text = computed(() => {
        const draft = editors[key]?.draft;
        return draft ? canonical(draft) : null;
      });
      canonicalDrafts.set(key, text);
    }
    return text.value !== editor.sent;
  }

  /**
   * La requête telle qu'envoyée la dernière fois : c'est elle qu'un résultat a vérifiée, même
   * modifiée depuis. Avant tout envoi, le brouillon.
   */
  function sentRequest(key: string): RequestDoc | null {
    const editor = editors[key];
    if (!editor) return null;
    return editor.sent === null ? editor.draft : (JSON.parse(editor.sent) as RequestDoc);
  }

  /** Reprend la requête telle qu'envoyée ; elle s'enregistre seule (R12). */
  function revertToSent(key: string): void {
    const editor = editors[key];
    if (!editor || editor.sent === null) return;
    editor.draft = JSON.parse(editor.sent) as RequestDoc;
  }

  const saveTimers = new Map<string, ReturnType<typeof setTimeout>>();
  const saving = new Map<string, Promise<void>>();

  /** Oublie une requête ouverte : brouillon, texte mémorisé et enregistrement programmé. */
  function forget(key: string): void {
    clearSaveTimer(key);
    serialized.delete(key);
    modified.delete(key);
    canonicalDrafts.delete(key);
    Reflect.deleteProperty(editors, key);
  }

  function clearSaveTimer(key: string): void {
    const timer = saveTimers.get(key);
    if (timer !== undefined) clearTimeout(timer);
    saveTimers.delete(key);
  }

  /** Enregistrement automatique, 600 ms après la dernière modification (EP1). */
  function scheduleSave(key: string): void {
    const editor = editors[key];
    if (!editor) return;
    clearSaveTimer(key);
    editor.saveState = "pending";
    saveTimers.set(
      key,
      setTimeout(() => {
        saveTimers.delete(key);
        void save(key).catch(() => undefined);
      }, AUTOSAVE_MS),
    );
  }

  // Toute modification d'un brouillon déclenche son enregistrement automatique : le sien
  // seulement, pour qu'une frappe dans une requête ne retarde pas celui des autres.
  watch(
    () => Object.keys(editors).map((key) => [key, draftText(key)] as const),
    (now, before) => {
      const previous = new Map(before);
      for (const [key, text] of now) {
        if (text === null || text === previous.get(key)) continue;
        const editor = editors[key];
        if (!editor || text === editor.saved) continue;
        editor.draftSince ??= new Date();
        // Conflit ou fichier supprimé : rien n'est enregistré avant le choix (lot I, R9) ; de
        // même pour un secret en clair (lot K, 4.2-c).
        if (editor.conflict || editor.removedOnDisk || editor.secretHold) continue;
        scheduleSave(key);
      }
    },
  );

  /**
   * Enregistre une requête modifiée. Le contenu envoyé est figé avant l'écriture : une frappe
   * pendant l'enregistrement en relance un autre. Un échec est signalé (B7) et rendu (R6).
   */
  async function save(key: string): Promise<SaveOutcome> {
    const running = saving.get(key);
    if (running) await running.catch(() => undefined);
    const editor = editors[key];
    if (editor && (editor.conflict || editor.removedOnDisk || editor.secretHold)) {
      return isDirty(key) || editor.removedOnDisk ? "held" : "saved";
    }
    const snapshot = editor?.draft ? draftText(key) : null;
    if (!editor || snapshot === null || snapshot === editor.saved) {
      if (editor && editor.saveState !== "error") editor.saveState = "saved";
      return editor?.saveState === "error" ? "failed" : "saved";
    }
    clearSaveTimer(key);
    editor.saveState = "saving";
    // Écrite par la tâche d'écriture ci-dessous.
    let outcome = "saved" as SaveOutcome;
    const write = (async () => {
      try {
        await ipc.requestSave(editor.projectId, editor.path, JSON.parse(snapshot) as RequestDoc);
        editor.saved = snapshot;
        editor.saveError = null;
        editor.saveState = isDirty(key) ? "pending" : "saved";
        if (!isDirty(key)) editor.draftSince = null;
      } catch (caught) {
        // Fichier modifié hors d'Arnod depuis sa lecture : conflit, rien d'écrasé (lot I, R8).
        if (caught instanceof IpcError && caught.kind === "changedOnDisk") {
          editor.saveState = "pending";
          outcome = "held";
          await detectConflict(key);
          return;
        }
        editor.saveState = "error";
        editor.saveError = caught instanceof Error ? caught.message : String(caught);
        outcome = "failed";
        return;
      }
      if (trees.value[editor.projectId]) await refreshTree(editor.projectId);
    })();
    saving.set(key, write);
    try {
      await write;
    } finally {
      if (saving.get(key) === write) saving.delete(key);
    }
    // Une frappe pendant l'écriture : elle part aussitôt, l'appelant attend son issue.
    if (outcome === "saved" && isDirty(key)) return save(key);
    return outcome;
  }

  /**
   * Enregistre toutes les requêtes modifiées de la fenêtre (avant fermeture, Z6) ; rend celles
   * qui ne le sont pas (R6).
   */
  async function saveAll(): Promise<string[]> {
    const unsaved: string[] = [];
    for (const key of Object.keys(editors)) {
      const editor = editors[key];
      if (!isDirty(key) && !editor?.removedOnDisk && editor?.saveState !== "error") continue;
      if ((await save(key)) !== "saved") unsaved.push(key);
    }
    return unsaved;
  }

  /** Pourquoi la requête `key` n'est pas enregistrée, en quelques mots (R6). */
  function unsavedReason(key: string): string {
    const editor = editors[key];
    if (!editor) return "requête fermée";
    if (editor.secretHold) return "choisissez où va le secret saisi en clair";
    if (editor.conflict) return "réglez le conflit avec le fichier modifié sur le disque";
    if (editor.removedOnDisk) return "son fichier a été supprimé hors d'Arnod";
    return editor.saveError ?? "l'enregistrement a échoué";
  }

  /** Oublie une requête qui n'est plus ouverte dans aucun onglet de la fenêtre. */
  function release(key: string): void {
    if (isDirty(key)) return;
    forget(key);
  }

  /** Oublie les requêtes ouvertes à `path` ou dessous : elles n'y sont plus. */
  function forgetUnder(projectId: string, path: string): void {
    for (const [key, editor] of Object.entries(editors)) {
      if (editor.projectId === projectId && movedPath(editor.path, path, path) !== null)
        forget(key);
    }
  }

  /** Envoie la requête (E1) ; un environnement protégé demande confirmation (R8). */
  async function send(key: string, confirmed = false): Promise<void> {
    const editor = editors[key];
    const environment = editor ? activeEnvironment(editor.projectId) : null;
    if (!editor?.draft || environment === null || editor.sending) return;
    // Marqué dès maintenant : un second envoi demandé pendant l'enregistrement ne part pas.
    editor.sending = true;
    editor.sendError = null;
    editor.sendFailure = null;
    try {
      // L'envoi part du brouillon (E1) : un enregistrement impossible, signalé par l'éditeur
      // (« Non enregistré · Réessayer »), ne le bloque pas.
      await save(key).catch(() => undefined);
      editor.execId = crypto.randomUUID();
      const sending = canonical(editor.draft);
      if (editor.draft.data) {
        // V4 (4.7-b, R12) : une requête à jeu de données part une fois par cas ; la réponse
        // montrée est celle du cas choisi.
        const datasets = useDatasetsStore();
        const cases = await ipc.requestSendCases(
          editor.projectId,
          editor.execId,
          environment,
          editor.path,
          editor.draft,
          confirmed,
        );
        datasets.setOutcome(key, cases);
        const wanted = datasets.selected[key] ?? 1;
        const shown = cases.cases.find((c) => c.number === wanted) ?? cases.cases[0];
        if (shown && !shown.outcome) throw new Error(shown.error ?? "Cas non envoyé.");
        editor.outcome = shown?.outcome ?? null;
        statuses.value[editor.projectId] = {
          ...(statuses.value[editor.projectId] ?? {}),
          [editor.path]: { passed: cases.passed, at: Date.now() },
        };
      } else {
        editor.outcome = await ipc.requestSend(
          editor.projectId,
          editor.execId,
          environment,
          editor.path,
          editor.draft,
          confirmed,
        );
      }
      editor.receivedAt = new Date();
      editor.sent = sending;
    } catch (caught) {
      if (caught instanceof IpcError && caught.kind === "protectedEnvironment") {
        pending.value = { kind: "send", key };
      } else if (!(caught instanceof IpcError && caught.kind === "cancelled")) {
        editor.outcome = null;
        editor.sendError = caught instanceof Error ? caught.message : String(caught);
        editor.sendFailure = caught instanceof IpcError ? caught.failure : null;
      }
    } finally {
      editor.sending = false;
      editor.execId = null;
    }
  }

  async function cancelSend(key: string): Promise<void> {
    const execId = editors[key]?.execId;
    if (execId) await ipc.requestCancel(execId);
  }

  /** Ajoute au brouillon les vérifications proposées d'après la réponse (R10). */
  async function proposeAssertions(key: string): Promise<void> {
    const editor = editors[key];
    const current = editor?.outcome;
    if (!editor?.draft || !current) return;
    const proposed = await ipc.requestProposeAssertions({
      status: current.response.status,
      durationMs: current.response.totalMs,
      headers: current.response.headers,
      body: current.response.body,
    });
    // Les identifiants sont de session : une vérification déjà présente se reconnaît
    // à sa cible et à son opérateur.
    const signature = (a: { target: string; operator: string }): string =>
      `${a.target}\u0000${a.operator}`;
    const known = new Set(editor.draft.assertions.map(signature));
    const ids = new Set(editor.draft.assertions.map((a) => a.id));
    editor.draft.assertions = [
      ...editor.draft.assertions,
      ...proposed
        .filter((a) => !known.has(signature(a)))
        .map((a) =>
          ids.has(a.id) ? { ...a, id: `${a.id}-${crypto.randomUUID().slice(0, 8)}` } : a,
        ),
    ];
  }

  /**
   * Ajoute la dernière réponse reçue aux réponses attendues (EP9, R7) ; renvoie son index.
   * Le nom donne la date de réception.
   */
  async function addExampleFromResponse(key: string): Promise<number | null> {
    const editor = editors[key];
    const response = editor?.outcome?.response;
    if (!editor?.draft || !response) return null;
    const at = editor.receivedAt ?? new Date();
    const name = `Reçue le ${at.toLocaleDateString("fr-FR", { day: "2-digit", month: "2-digit" })} à ${at.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" })}`;
    const example = await ipc.requestExampleFromResponse(
      {
        status: response.status,
        statusText: response.statusText,
        headers: response.headers,
        body: response.body,
      },
      name,
    );
    editor.draft.examples.push(example);
    return editor.draft.examples.length - 1;
  }

  // --- Tests et étapes (lot E, docs/plan-mvp-e-tests-etapes.md) -------------------

  /** Onglets de test ouverts, par clé de contenu. */
  const tests = ref<Record<string, TestView>>({});
  /** Requête dont l'adresse doit recevoir le curseur à l'ouverture (NT1). */
  const focusUrl = ref<string | null>(null);

  function testKey(projectId: string, path: string): string {
    return contentKey({ kind: "test", projectId, path });
  }

  /** Lit (ou relit) un test ouvert dans un onglet. */
  async function loadTest(projectId: string, path: string): Promise<TestView> {
    const view = await ipc.testRead(projectId, path);
    tests.value[testKey(projectId, path)] = view;
    return view;
  }

  /** Ouvre l'onglet d'un test (TE1) ; en aperçu sur un simple clic (lot F, 1.3-a). */
  function openTest(projectId: string, path: string, preview = false): Promise<boolean> {
    return windows.openSelection({ kind: "test", projectId, path }, preview);
  }

  /** Ouvre la vue d'un dossier (4.1-a bis, AM37) : en aperçu d'un simple clic (Q4). */
  function openFolder(projectId: string, path: string, preview = false): Promise<boolean> {
    return windows.openSelection({ kind: "folder", projectId, path }, preview);
  }

  /** Déplie un dossier replié de la barre latérale. */
  async function unfold(projectId: string, path: string): Promise<void> {
    if (trees.value[projectId]?.collapsed.includes(path)) await toggleFolder(projectId, path);
  }

  /**
   * « Nouveau test » (NT1) : dossier et étape 1 créés, étape ouverte, curseur dans l'adresse.
   * `open` faux (X6) : rien ne s'ouvre, le test se nomme d'abord sur place dans l'arbre.
   */
  async function createTest(
    projectId: string,
    parent: string,
    name: string | null = null,
    open = true,
  ): Promise<string> {
    const created = await ipc.treeCreateTest(projectId, parent, name);
    await unfold(projectId, parent);
    await refreshTree(projectId);
    if (open) await openAtUrl(projectId, created.step);
    return created.step;
  }

  /**
   * Adresse ou commande cURL collée dans l'accueil du projet (docs/plan-accueil-du-projet.md, PA3) :
   * le cœur la reconnaît, crée le test à la racine du référentiel et range les secrets lus ; le test
   * s'ouvre et son étape part aussitôt.
   */
  async function createFromText(projectId: string, text: string): Promise<PastedTest> {
    const created = await ipc.treeCreateFromText(
      projectId,
      text,
      activeEnvironment(projectId) ?? "",
    );
    await refreshTree(projectId);
    // Les secrets rangés sont des variables de l'environnement actif : elles ne sont pas inconnues.
    if (created.secrets.length > 0) await refreshEnvironments(projectId);
    await openRequest(projectId, created.step);
    await openEditor(projectId, created.step);
    void send(requestKey(projectId, created.step));
    return created;
  }

  /** Ouvre une requête ou une étape, le curseur dans son adresse (NT1, X6). */
  async function openAtUrl(projectId: string, path: string): Promise<void> {
    focusUrl.value = requestKey(projectId, path);
    await openRequest(projectId, path);
  }

  /** « + Étape » (NT2) : étape suivante du test, ouverte, curseur dans l'adresse. */
  async function addStep(projectId: string, test: string): Promise<string> {
    const path = await ipc.treeAddStep(projectId, test);
    await unfold(projectId, test);
    await refreshTree(projectId);
    focusUrl.value = requestKey(projectId, path);
    await openRequest(projectId, path);
    return path;
  }

  /**
   * « Garder » une valeur tirée (VD3) : une extraction de la valeur envoyée, nommée d'après sa
   * place (`externalRef`), range la valeur dans une variable du test.
   */
  function keepDrawn(key: string, drawn: DrawnValue): void {
    if (drawn.source !== null) addExtraction(key, drawn.source);
  }

  /**
   * Nom de la variable qui recevrait `source` (`body.items[0].sku` → `sku`), ou `base` s'il est
   * donné, rendu unique parmi les extractions ; celui de l'extraction qui lit déjà `source`.
   */
  function extractionName(key: string, source: string, base?: string): string | null {
    const draft = editors[key]?.draft;
    if (!draft) return null;
    const existing = draft.extractions.find((e) => e.source === source);
    if (existing) return existing.name;
    const first =
      base?.trim() ||
      (source
        .split(/[.[\]]/)
        .filter(Boolean)
        .at(-1) ??
        "valeur");
    let name = first;
    for (let n = 2; draft.extractions.some((e) => e.name === name); n += 1) {
      name = `${first}${String(n)}`;
    }
    return name;
  }

  /**
   * Range la valeur `source` (`body.items[0].sku`) dans une variable (4.2-b bis, E4) : celle qui la
   * lit déjà, activée au besoin, sinon une nouvelle, nommée `name` ou d'après sa place (`sku`).
   */
  function addExtraction(key: string, source: string, name?: string): KeptValue | null {
    const draft = editors[key]?.draft;
    const chosen = extractionName(key, source, name);
    if (!draft || chosen === null) return null;
    const existing = draft.extractions.find((e) => e.source === source);
    if (existing?.enabled) return { name: chosen, undo: null };
    if (existing) existing.enabled = true;
    else draft.extractions.push({ name: chosen, source, enabled: true, scope: "runtime" });
    return {
      name: chosen,
      undo: () => {
        const now = editors[key]?.draft;
        const at = now?.extractions.findIndex((e) => e.source === source) ?? -1;
        const added = now?.extractions[at];
        if (!now || !added) return;
        if (existing) added.enabled = false;
        else now.extractions.splice(at, 1);
      },
    };
  }

  /** Requêtes du projet qui lisent l'une des variables `names` de la requête `path` (EX5). */
  function variableUsers(
    projectId: string,
    path: string,
    names: string[],
  ): Promise<VariableUser[]> {
    return ipc.requestVariableUsers(projectId, path, names);
  }

  // --- Arborescence ----------------------------------------------------------

  /**
   * Ouvre une requête depuis la barre latérale, dans la fenêtre qui suit la sélection (Z5) ; en
   * aperçu sur un simple clic (lot F, 1.3-a). L'étape d'un test s'ouvre dans la page de son test
   * (docs/plan-test-une-page.md, R2).
   */
  function openRequest(projectId: string, path: string, preview = false): Promise<boolean> {
    return showRequest(projectId, path, (content, step) =>
      windows.openSelection(content, preview, step),
    );
  }

  /**
   * Montre la requête `path` à sa place, ouverte par `open` : dans la page de son test, choisie, si
   * elle en est une étape (R2), sinon dans son onglet. L'arborescence d'un projet pas encore ouvert
   * est d'abord lue.
   */
  async function showRequest(
    projectId: string,
    path: string,
    open: (content: ContentRef, step?: ShownStep) => Promise<boolean>,
  ): Promise<boolean> {
    if (!trees.value[projectId]) await loadProject(projectId).catch(() => undefined);
    const test = stepTestOf(trees.value[projectId]?.tests ?? [], path)?.path;
    if (test === undefined) return open({ kind: "request", projectId, path });
    if (!(await open({ kind: "test", projectId, path: test }, { kind: "request", path })))
      return false;
    useFlowsStore().selectFile(projectId, test, path.slice(test.length + 1));
    return true;
  }

  /** Crée une requête et l'ouvre ; `open` faux (X6) : elle se nomme d'abord sur place. */
  async function createRequest(
    projectId: string,
    folder: string,
    name: string | null = null,
    open = true,
    protocol: Protocol = "http",
  ): Promise<string> {
    const path = await ipc.treeCreateRequest(projectId, folder, name, protocol);
    const tree = trees.value[projectId];
    if (tree?.collapsed.includes(folder)) await toggleFolder(projectId, folder);
    await refreshTree(projectId);
    if (open) await openRequest(projectId, path);
    return path;
  }

  /** Crée un dossier, parent déplié ; sans nom, « Nouveau dossier », nommé sur place (X6). */
  async function createFolder(
    projectId: string,
    parent: string,
    name: string | null,
  ): Promise<string> {
    const path = await ipc.treeCreateFolder(projectId, parent, name);
    await unfold(projectId, parent);
    await refreshTree(projectId);
    return path;
  }

  /**
   * Les requêtes ouvertes suivent un renommage ou un déplacement, avec leurs onglets d'envoi et de
   * réponse ; le schéma des tests et les endpoints des contrats affichés aussi.
   */
  function moveEditors(projectId: string, from: string, to: string): void {
    windows.followMove(projectId, from, to);
    for (const [key, editor] of Object.entries(editors)) {
      const path = editor.projectId === projectId ? movedPath(editor.path, from, to) : null;
      if (path === null) continue;
      const next = requestKey(projectId, path);
      editor.path = path;
      forget(key);
      editors[next] = editor;
      useEditorViewStore().move(key, next);
    }
    useFlowsStore().follow(projectId, from, to);
    useContractsStore().follow(projectId, from, to);
  }

  /** Renomme ; rend le nouveau chemin (un dossier ou un nom de fichier dérivé change, R3). */
  async function rename(projectId: string, path: string, name: string): Promise<string> {
    await saveUnder(projectId, path);
    const next = await ipc.treeRename(projectId, path, name);
    moveEditors(projectId, path, next);
    await refreshTree(projectId);
    for (const editor of Object.values(editors)) {
      if (editor.projectId === projectId && editor.path === next) {
        await reload(requestKey(projectId, next));
      }
    }
    return next;
  }

  /** Duplique une requête et ouvre sa copie ; `open` faux : l'appelant la montre où elle est. */
  async function duplicate(projectId: string, path: string, open = true): Promise<string> {
    await saveUnder(projectId, path);
    const copy = await ipc.treeDuplicate(projectId, path);
    await refreshTree(projectId);
    if (open) await openRequest(projectId, copy);
    return copy;
  }

  /** Réordonne le contenu du dossier `folder` dans l'ordre `order` (4.1-a ter, AM38). */
  async function reorder(projectId: string, folder: string, order: string[]): Promise<void> {
    await ipc.treeReorder(projectId, folder, order);
    await refreshTree(projectId);
  }

  /** Duplique le dossier ou le test `path` à côté de lui (« (copie) », AM36). */
  async function duplicateFolder(projectId: string, path: string): Promise<void> {
    await ipc.treeBatch(projectId, [path], { kind: "duplicate" });
    await refreshTree(projectId);
  }

  async function move(projectId: string, path: string, targetFolder: string): Promise<void> {
    await saveUnder(projectId, path);
    const next = await ipc.treeMove(projectId, path, targetFolder);
    moveEditors(projectId, path, next);
    await refreshTree(projectId);
  }

  /**
   * Met la requête, le dossier ou le test `path` à la corbeille, avec « Annuler » dans la
   * notification (ER1) : le cœur le fait comme pour une sélection d'un élément (`tree_batch`).
   */
  async function remove(projectId: string, path: string, name: string): Promise<void> {
    const done = await ipc.treeBatch(projectId, [path], { kind: "delete", permanent: false });
    forgetUnder(projectId, path);
    await refreshTree(projectId);
    useToastStore().show(`« ${name} » mis à la corbeille.`, {
      action: {
        label: "Annuler",
        run: async () => {
          await ipc.treeBatchUndo(done.undoToken);
          await refreshTree(projectId);
        },
      },
    });
  }

  /** Enregistre les requêtes modifiées sous `path` avant de le déplacer. */
  async function saveUnder(projectId: string, path: string): Promise<void> {
    for (const [key, editor] of Object.entries(editors)) {
      if (
        editor.projectId === projectId &&
        (editor.path === path || editor.path.startsWith(`${path}/`))
      ) {
        await save(key);
      }
    }
  }

  // --- Environnements --------------------------------------------------------

  async function selectEnvironment(projectId: string, name: string): Promise<void> {
    environments.value[projectId] = await ipc.environmentSelect(projectId, name);
  }

  async function saveEnvironment(
    projectId: string,
    env: EnvironmentDoc,
    previous: string | null,
  ): Promise<void> {
    environments.value[projectId] = await ipc.environmentSave(projectId, env, previous);
  }

  /** Crée un environnement (3.3-b, AM34) : le cœur reprend les variables et le range. */
  async function createEnvironment(projectId: string, environment: NewEnvironment): Promise<void> {
    environments.value[projectId] = await ipc.environmentCreate(projectId, environment);
  }

  /** Supprime l'environnement `name`, avec « Annuler » dans la notification (ER1). */
  async function deleteEnvironment(projectId: string, name: string): Promise<void> {
    const done = await ipc.environmentDelete(projectId, name);
    environments.value[projectId] = done.view;
    useToastStore().show(`Environnement « ${name} » supprimé.`, {
      action: {
        label: "Annuler",
        run: async () => {
          environments.value[projectId] = await ipc.environmentDeleteUndo(done.undoToken);
        },
      },
    });
  }

  async function reorderEnvironments(projectId: string, names: string[]): Promise<void> {
    environments.value[projectId] = await ipc.environmentsReorder(projectId, names);
  }

  /**
   * Ouvre la page des environnements du projet (3.3-a, AM43, Q7), sur l'environnement `focus`
   * s'il est donné (sinon l'actif), curseur dans la valeur de la variable locale `secret` (S19).
   */
  async function openEnvironments(
    projectId: string,
    focus: string | null = null,
    secret: string | null = null,
  ): Promise<void> {
    environmentFocus.value = focus === null ? null : { projectId, name: focus, secret };
    await windows.openSelection({ kind: "environments", projectId });
  }

  /** Dernier run de chaque environnement du projet (« Utilisation », AM43, Q8). */
  function environmentUsage(projectId: string): Promise<EnvironmentUsage[]> {
    return ipc.environmentUsage(projectId);
  }

  /** « Copier depuis un autre projet… » (AM43) : les environnements choisis sont ajoutés. */
  async function copyEnvironments(
    projectId: string,
    fromProject: string,
    names: string[],
  ): Promise<void> {
    environments.value[projectId] = await ipc.environmentCopy(projectId, fromProject, names);
  }

  async function setLocal(
    projectId: string,
    environment: string,
    name: string,
    value: string,
    secret: boolean,
  ): Promise<void> {
    environments.value[projectId] = await ipc.localSet(projectId, environment, name, value, secret);
  }

  /** Portée proposée pour une variable nouvelle nommée `name` (S9) : locale pour un secret. */
  function variableScope(name: string): Promise<VariableScope> {
    return ipc.variableScope(name);
  }

  // --- Runs ------------------------------------------------------------------

  /**
   * Montre un run : démarré ici, diffusé par une autre fenêtre ou avancé par le cœur. Une
   * révision antérieure du run montré, ou un run plus ancien, est ignoré (R3) : l'avancement
   * peut arriver avant la réponse de la commande qui a lancé le run.
   */
  function follow(projectId: string, view: RunView): void {
    const current = runs.value[projectId];
    if (current && current.id === view.id && current.revision >= view.revision) return;
    if (current && current.id !== view.id && current.startedAt > view.startedAt) return;
    runs.value[projectId] = view;
  }

  /** Ignore l'échec d'une vérification dans une ligne du run montré (R7). */
  async function ignoreInRun(projectId: string, path: string, check: string): Promise<void> {
    const current = runs.value[projectId];
    if (!current) return;
    follow(projectId, await ipc.runIgnoreCheck(projectId, current.id, path, check));
  }

  // --- Vérifications en échec (VT1 à VT3) --------------------------------------

  /** Ignore l'échec d'une vérification dans la dernière réponse de la requête (R7). */
  async function ignoreCheck(key: string, check: string): Promise<void> {
    const editor = editors[key];
    if (!editor?.outcome) return;
    applyResult(await ipc.resultIgnoreCheck(editor.projectId, editor.path, check));
  }

  /**
   * Retire une vérification de la requête (enregistrée comme toute modification) et l'ignore
   * dans la réponse affichée (R8). Ajoutée depuis l'envoi, elle n'y a pas de résultat à ignorer.
   */
  async function removeCheck(key: string, check: string): Promise<void> {
    const editor = editors[key];
    if (!editor?.draft) return;
    editor.draft.assertions = editor.draft.assertions.filter((a) => a.id !== check);
    if (editor.outcome?.assertions.some((a) => a.id === check)) await ignoreCheck(key, check);
  }

  /**
   * « Copier la commande » (5.3-c, LC6) : `arnod run` du test ou du dossier, avec l'environnement
   * actif du projet (celui du run pour l'en-tête d'un run, E10), citée par le cœur pour le
   * terminal du poste.
   */
  async function copyCommand(projectId: string, path: string, env?: string): Promise<void> {
    const environment = env ?? activeEnvironment(projectId);
    const command = await ipc.cliCommand(projectId, path, environment);
    const toasts = useToastStore();
    try {
      await navigator.clipboard.writeText(command);
    } catch {
      toasts.show(`Copie impossible ; la commande : ${command}`, { tone: "error" });
      return;
    }
    toasts.show(
      environment === null
        ? "✓ Commande copiée"
        : `✓ Commande copiée · elle utilise l'environnement « ${environment} »`,
    );
  }

  /**
   * Exécute un dossier et ouvre l'onglet du run, là où suit la sélection. `stay` : lancé depuis
   * l'onglet d'un test, le run s'y affiche (marques et durées sur les étapes, lien vers le run)
   * sans ouvrir celui du run (T10, E9).
   */
  async function runFolder(
    projectId: string,
    folder: string,
    confirmed = false,
    stay = false,
  ): Promise<void> {
    const environment = activeEnvironment(projectId);
    if (environment === null) return;
    await saveAll();
    try {
      follow(projectId, await ipc.runStart(projectId, folder, environment, confirmed));
      if (!stay) await windows.openSelection({ kind: "run", projectId });
    } catch (caught) {
      if (caught instanceof IpcError && caught.kind === "protectedEnvironment") {
        pending.value = { kind: "run", projectId, folder, stay };
      } else throw caught;
    }
  }

  /**
   * Exécute les requêtes liées au contrat `path` (C10) et ouvre l'onglet du run. `stay` : lancé
   * depuis la page du contrat, le run s'y affiche, sur ses endpoints (docs/plan-contrat-une-page.md,
   * CO5).
   */
  async function runContract(
    projectId: string,
    path: string,
    confirmed = false,
    stay = false,
  ): Promise<void> {
    const environment = activeEnvironment(projectId);
    if (environment === null) return;
    await saveAll();
    try {
      follow(projectId, await ipc.contractRun(projectId, path, environment, confirmed));
      if (!stay) await windows.openSelection({ kind: "run", projectId });
    } catch (caught) {
      if (caught instanceof IpcError && caught.kind === "protectedEnvironment") {
        pending.value = { kind: "contractRun", projectId, path, stay };
      } else throw caught;
    }
  }

  /**
   * Sélection multiple (4.1-a quater) : exécute les éléments choisis et ouvre l'onglet du run.
   * `stay` : relancés depuis l'accueil du projet, le run s'y affiche, sur leurs lignes
   * (docs/plan-accueil-du-projet.md, PA6).
   */
  async function runSelection(
    projectId: string,
    paths: string[],
    confirmed = false,
    stay = false,
  ): Promise<void> {
    const environment = activeEnvironment(projectId);
    if (environment === null) return;
    await saveAll();
    try {
      follow(projectId, await ipc.runSelection(projectId, paths, environment, confirmed));
      if (!stay) await windows.openSelection({ kind: "run", projectId });
    } catch (caught) {
      if (caught instanceof IpcError && caught.kind === "protectedEnvironment") {
        pending.value = { kind: "selection", projectId, paths, stay };
      } else throw caught;
    }
  }

  async function cancelRun(projectId: string): Promise<void> {
    const current = runs.value[projectId];
    if (current && !current.finished) await ipc.runCancel(current.id);
  }

  async function retryFailures(projectId: string, confirmed = false): Promise<void> {
    const current = runs.value[projectId];
    if (!current) return;
    try {
      follow(projectId, await ipc.runRetryFailures(projectId, current.id, confirmed));
    } catch (caught) {
      if (caught instanceof IpcError && caught.kind === "protectedEnvironment") {
        pending.value = { kind: "retry", projectId };
      } else throw caught;
    }
  }

  /** Poursuit l'action mise en attente, après confirmation (R8). */
  async function confirmPending(): Promise<void> {
    const action = pending.value;
    pending.value = null;
    if (action === null) return;
    if (action.kind === "send") await send(action.key, true);
    else if (action.kind === "run")
      await runFolder(action.projectId, action.folder, true, action.stay ?? false);
    else if (action.kind === "contractRun")
      await runContract(action.projectId, action.path, true, action.stay ?? false);
    else if (action.kind === "selection")
      await runSelection(action.projectId, action.paths, true, action.stay ?? false);
    else await retryFailures(action.projectId, true);
  }

  function dismissPending(): void {
    pending.value = null;
  }

  /** Environnement concerné par la confirmation en attente. */
  function pendingEnvironment(): string {
    const action = pending.value;
    if (action === null) return "";
    const projectId = action.kind === "send" ? editors[action.key]?.projectId : action.projectId;
    return projectId ? (activeEnvironment(projectId) ?? "") : "";
  }

  /**
   * Ce que la confirmation d'un environnement protégé cite (3.3-c, AM31) : la méthode et le
   * chemin d'un envoi, et l'hôte visé, lus dans l'adresse avec les variables de l'environnement.
   */
  function pendingTarget(): { method: string | null; path: string | null; host: string | null } {
    const action = pending.value;
    const none = { method: null, path: null, host: null };
    if (action === null) return none;
    const projectId = action.kind === "send" ? editors[action.key]?.projectId : action.projectId;
    if (!projectId) return none;
    const view = environments.value[projectId];
    const env = view?.environments.find((e) => e.name === view.active);
    const values = Object.fromEntries((env?.variables ?? []).map((v) => [v.name, v.value]));
    if (action.kind === "send") {
      const draft = editors[action.key]?.draft;
      if (!draft) return none;
      return { method: draft.method, ...targetOf(draft.url, values) };
    }
    return { method: null, path: null, host: targetOf("{{baseUrl}}", values).host };
  }

  // --- Interconnexion (F11) --------------------------------------------------

  /** Modification faite dans une autre fenêtre. */
  async function onProjectChange(change: ProjectChange): Promise<void> {
    // Les contrats ont leur store ; leurs requêtes créées arrivent en portée `tree`.
    if (change.origin === windows.label || change.scope === "contracts") return;
    const { projectId } = change;
    if (change.scope === "environments") {
      await whenLoaded(projectId);
      if (environments.value[projectId]) await refreshEnvironments(projectId);
      return;
    }
    // Renommée, déplacée ou retirée dans une autre fenêtre : l'éditeur suit ou est oublié, pour
    // que l'enregistrement automatique ne réécrive jamais l'ancien chemin (IN5).
    for (const renamed of change.renamed) moveEditors(projectId, renamed.from, renamed.to);
    forgetRemoved(projectId, change.removed);
    await whenLoaded(projectId);
    if (trees.value[projectId]) await refreshTree(projectId);
    if (change.scope === "request" && change.path !== null) {
      const key = requestKey(projectId, change.path);
      const editor = editors[key];
      if (!editor) return;
      // Lot I : avec un brouillon, le conflit se règle élément par élément (R9) ; sans, la
      // requête est relue et l'onglet le dit quelques secondes (R3).
      if (isDirty(key) || editor.conflict) await detectConflict(key);
      else {
        await reload(key);
        if (change.origin === "") flashReloaded(key);
      }
    }
  }

  /**
   * Requêtes retirées dans une autre fenêtre (corbeille, autre projet) : le cœur a fermé leurs
   * onglets, leurs éditeurs sont oubliés. Un brouillon perdu ainsi est signalé (R11).
   */
  function forgetRemoved(projectId: string, removed: string[]): void {
    const lost: string[] = [];
    for (const [key, editor] of Object.entries(editors)) {
      if (editor.projectId !== projectId) continue;
      if (!removed.some((path) => editor.path === path || editor.path.startsWith(`${path}/`))) {
        continue;
      }
      if (isDirty(key)) lost.push(editor.draft?.name ?? editor.path);
      forget(key);
    }
    if (lost.length > 0) {
      useToastStore().show(
        lost.length === 1
          ? `« ${lost[0] ?? ""} » a été retirée dans une autre fenêtre : sa modification non enregistrée n'a pas été gardée.`
          : `${String(lost.length)} requêtes retirées dans une autre fenêtre : leurs modifications non enregistrées n'ont pas été gardées.`,
        { tone: "error" },
      );
    }
  }

  /**
   * Oublie les requêtes ouvertes qu'aucun onglet de la fenêtre ne montre plus : onglet fermé ou
   * remplacé par le cœur, aperçu remplacé (IN6). Un brouillon non enregistré est gardé ; la
   * requête active, que montre l'onglet de résultat, aussi. L'onglet d'un test garde les étapes
   * qu'il a montrées, celui d'un contrat ses endpoints : revenir à l'un d'eux ne le relit pas
   * (docs/plan-test-une-page.md, PT16 ; docs/plan-contrat-une-page.md, CO12).
   */
  function pruneEditors(): void {
    const requests = new Set<string>();
    /** Dossier des étapes de chaque test affiché, contrat des endpoints de chaque contrat affiché. */
    const pages = new Set<string>();
    for (const { content, step } of windows.zones.flatMap((zone) => zone.tabs)) {
      if (content.kind === "request") requests.add(requestKey(content.projectId, content.path));
      if (content.kind !== "test" && content.kind !== "contract") continue;
      pages.add(requestKey(content.projectId, content.path));
      if (step?.kind === "request") requests.add(requestKey(content.projectId, step.path));
    }
    const active = windows.activeRequest;
    if (active) requests.add(requestKey(active.projectId, active.path));
    for (const [key, { projectId, path, draft }] of Object.entries(editors)) {
      const shown = [parentPath(path), draft?.contract?.file ?? ""].some((page) =>
        pages.has(requestKey(projectId, page)),
      );
      if (!shown && !requests.has(key)) release(key);
    }
  }

  /** Requêtes ouvertes qui sont des étapes du test `test`, ou l'étaient (supprimées sur le disque). */
  function stepEditors(projectId: string, test: string): Editor[] {
    return Object.values(editors).filter(
      (editor) => editor.projectId === projectId && parentPath(editor.path) === test,
    );
  }

  /**
   * Requêtes ouvertes par la page du contrat `contract` : liées à lui, sans onglet à elles dans la
   * fenêtre (docs/plan-contrat-une-page.md, CO12).
   */
  function contractEditors(projectId: string, contract: string): Editor[] {
    return Object.values(editors).filter(
      ({ projectId: project, path, draft }) =>
        project === projectId &&
        draft?.contract?.file === contract &&
        windows.tabFor({ kind: "request", projectId, path }) === null,
    );
  }

  // --- Fichiers modifiés hors d'Arnod (lot I, docs/plan-mvp-i-fichiers-externes.md) ---

  /** Durée de « Rechargé depuis le disque » dans l'onglet. */
  const RELOADED_MS = 4000;

  function flashReloaded(key: string): void {
    const editor = editors[key];
    if (!editor) return;
    editor.reloaded = true;
    setTimeout(() => {
      const current = editors[key];
      if (current) current.reloaded = false;
    }, RELOADED_MS);
  }

  /**
   * Compare le brouillon au fichier (le cœur le fait, élément par élément) : un conflit à
   * régler, ou rien si le disque a rejoint le brouillon. Fichier supprimé : `removedOnDisk` ;
   * illisible : l'erreur est montrée et rien n'est écrit.
   */
  async function detectConflict(key: string): Promise<void> {
    const editor = editors[key];
    if (!editor?.draft) return;
    clearSaveTimer(key);
    try {
      const base = JSON.parse(editor.saved) as RequestDoc;
      const found = await ipc.requestConflict(editor.projectId, editor.path, base, editor.draft);
      if (found.items.every((item) => item.identical)) {
        await reload(key);
        return;
      }
      const choices: Record<string, ConflictSide> = {};
      for (const item of found.items) {
        if (item.identical) continue;
        const choice = editor.choices[item.key] ?? item.suggested;
        if (choice) choices[item.key] = choice;
      }
      editor.conflict = found;
      editor.choices = choices;
      editor.saveState = "pending";
    } catch (caught) {
      if (caught instanceof IpcError && caught.kind === "notFound") {
        editor.removedOnDisk = true;
        editor.saveState = "pending";
      } else {
        editor.saveState = "error";
        editor.saveError = caught instanceof Error ? caught.message : String(caught);
      }
    }
  }

  /** Choisit la version d'un élément en conflit, ou de tous (« Tout prendre du disque »). */
  function chooseConflict(key: string, item: string | null, side: ConflictSide): void {
    const editor = editors[key];
    if (!editor?.conflict) return;
    if (item !== null) {
      editor.choices = { ...editor.choices, [item]: side };
      return;
    }
    editor.choices = Object.fromEntries(
      editor.conflict.items.filter((i) => !i.identical).map((i) => [i.key, side]),
    );
  }

  /** Chaque élément qui diffère a une version choisie. */
  function conflictReady(key: string): boolean {
    const editor = editors[key];
    if (!editor?.conflict) return false;
    return editor.conflict.items.every((item) => item.identical || item.key in editor.choices);
  }

  /** « Appliquer et enregistrer » : le cœur fusionne et écrit le fichier une seule fois (R11). */
  async function resolveConflict(key: string): Promise<void> {
    const editor = editors[key];
    if (!editor?.draft || !editor.conflict || !conflictReady(key)) return;
    try {
      const merged = await ipc.requestConflictResolve(
        editor.projectId,
        editor.path,
        JSON.parse(JSON.stringify(editor.draft)) as RequestDoc,
        { ...editor.choices },
      );
      editor.draft = merged;
      editor.saved = JSON.stringify(merged);
      editor.conflict = null;
      editor.choices = {};
      editor.draftSince = null;
      editor.saveError = null;
      editor.saveState = "saved";
      if (trees.value[editor.projectId]) await refreshTree(editor.projectId);
    } catch (caught) {
      // Le fichier a encore changé : les différences sont recalculées.
      if (caught instanceof IpcError && caught.kind === "changedOnDisk") await detectConflict(key);
      else throw caught;
    }
  }

  /** Fichier supprimé hors d'Arnod, brouillon gardé : « Restaurer » le réécrit (R4). */
  async function restoreRemoved(key: string): Promise<void> {
    const editor = editors[key];
    if (!editor?.removedOnDisk) return;
    editor.removedOnDisk = false;
    editor.saved = "";
    await save(key);
  }

  /** « Fermer l'onglet » d'une requête supprimée hors d'Arnod : le brouillon est abandonné. */
  function discardRemoved(key: string): void {
    if (editors[key]?.removedOnDisk) forget(key);
  }

  /**
   * Changements faits hors d'Arnod (R4 à R6) : les brouillons suivent les renommages ; l'onglet
   * d'une requête supprimée se ferme, sauf s'il a un brouillon (« Restaurer » ou « Fermer ») ;
   * la fenêtre principale résume le lot dans une notification.
   */
  async function onFiles(change: FilesChange): Promise<void> {
    const { projectId } = change;
    for (const renamed of change.renamed) moveEditors(projectId, renamed.from, renamed.to);
    const closed: string[] = [];
    for (const path of change.removed) {
      const key = requestKey(projectId, path);
      const editor = editors[key];
      if (!editor) continue;
      if (isDirty(key)) {
        editor.removedOnDisk = true;
        clearSaveTimer(key);
        editor.saveState = "pending";
        continue;
      }
      const tab = windows.tabFor({ kind: "request", projectId, path });
      if (tab && (await windows.close(tab.id))) closed.push(editor.draft?.name ?? path);
      forget(key);
    }
    const toasts = useToastStore();
    if (closed.length > 0) {
      toasts.show(
        closed.length === 1
          ? `« ${closed[0] ?? ""} » a été supprimée hors d'Arnod : son onglet est fermé.`
          : `${String(closed.length)} requêtes supprimées hors d'Arnod : leurs onglets sont fermés.`,
      );
    } else if (windows.label === MAIN_WINDOW) {
      const summary = filesSummary(change);
      if (summary) toasts.show(`Rechargé depuis le disque : ${summary}`);
    }
  }

  async function subscribe(): Promise<void> {
    if (subscribed) return;
    subscribed = true;
    await events.onProject((change) => {
      void onProjectChange(change);
    });
    // Envoi fait dans une autre fenêtre : la réponse s'affiche ici aussi (R5).
    await events.onResult((change) => {
      if (change.origin !== windows.label) applyResult(change.result);
    });
    // Run démarré dans une autre fenêtre ou avancé par le cœur : suivi ici aussi (R7, R3).
    await events.onRun((change) => {
      follow(change.projectId, change.run);
    });
    // Statuts des requêtes, pour la barre latérale (R4).
    await events.onStatuses((change) => {
      statuses.value[change.projectId] = change.statuses;
    });
    // Lot I : fichiers modifiés hors d'Arnod.
    await events.onFiles((change) => {
      void onFiles(change);
    });
    // Un onglet renommé ou déplacé garde son éditeur, sans le relire.
    windows.onTabMoved(moveEditors);
    // Onglets de la fenêtre changés (fermés, remplacés, déplacés) : les éditeurs qu'ils ne
    // montrent plus sont libérés (IN6).
    watch(
      () =>
        [
          ...windows.zones.flatMap((zone) => zone.tabs.map((tab) => tab.id)),
          windows.activeRequest?.path ?? "",
        ].join("\n"),
      pruneEditors,
    );
  }

  // --- Essais : chemins généralisés et transfert (2.2-b, 2.2-c) -------------------

  /** Chemin généralisé proposé pour chaque requête ouverte (`null` : rien à proposer). */
  const generalizations = reactive<Record<string, PathGeneralization | null>>({});

  /** Relit la proposition de chemin généralisé d'une requête ouverte liée à un contrat. */
  async function inspectTrial(key: string): Promise<void> {
    const editor = editors[key];
    if (!editor?.draft?.contract) {
      generalizations[key] = null;
      return;
    }
    generalizations[key] = await ipc
      .trialGeneralization(editor.projectId, editor.path)
      .catch(() => null);
  }

  /** Relit les requêtes ouvertes `paths` du projet après une modification par le cœur. */
  async function reloadOpened(projectId: string, paths: string[]): Promise<void> {
    for (const path of paths) {
      const key = requestKey(projectId, path);
      if (editors[key]) await reload(key);
    }
  }

  /** « Généraliser » le chemin de l'essai ouvert `key` ; ses voisines liées suivent. */
  async function generalizeTrial(key: string): Promise<void> {
    const editor = editors[key];
    if (!editor) return;
    await save(key);
    const changed = await ipc.trialGeneralize(editor.projectId, editor.path);
    generalizations[key] = null;
    await reloadOpened(editor.projectId, changed);
  }

  /** « Garder tel quel » le chemin de l'essai ouvert `key`. */
  async function keepTrialPath(key: string): Promise<void> {
    const editor = editors[key];
    if (!editor) return;
    await ipc.trialKeepPath(editor.projectId, editor.path);
    generalizations[key] = null;
  }

  /** « Transférer au référentiel de tests » : l'essai devient l'étape 1 du test `name`. */
  async function transferTrial(
    projectId: string,
    path: string,
    name: string,
    parent: string,
  ): Promise<TransferredTrial> {
    await saveUnder(projectId, path);
    const moved = await ipc.trialTransfer(projectId, path, name, parent);
    moveEditors(projectId, path, moved.step);
    await reloadOpened(projectId, [moved.step]);
    await refreshTree(projectId);
    return moved;
  }

  // --- Lot K : secret saisi en clair (4.2-c) -----------------------------------------

  /** Suspend ou reprend l'enregistrement de la requête `key` ; repris, il part aussitôt. */
  function holdSecret(key: string, hold: boolean): void {
    const editor = editors[key];
    if (!editor || Boolean(editor.secretHold) === hold) return;
    editor.secretHold = hold;
    if (hold) {
      clearSaveTimer(key);
      if (isDirty(key)) editor.saveState = "pending";
    } else if (isDirty(key)) scheduleSave(key);
  }

  // --- Lot J : copier et déplacer -------------------------------------------------

  /** Une requête déplacée : ses éditeurs suivent (`to`) ou sont oubliés (autre projet). */
  function followTransfer(projectId: string, from: string, to: string | null): void {
    if (to !== null) {
      moveEditors(projectId, from, to);
      return;
    }
    // Un dossier ou un test parti emporte les requêtes ouvertes qu'il range.
    forgetUnder(projectId, from);
  }

  /** Relit les requêtes ouvertes du dossier `folder` (rangs d'étapes renumérotés). */
  async function reloadIn(projectId: string, folder: string): Promise<void> {
    for (const { path } of stepEditors(projectId, folder))
      await reload(requestKey(projectId, path));
  }

  return {
    trees,
    environments,
    runs,
    follow,
    statuses,
    ignoreInRun,
    ignoreCheck,
    removeCheck,
    editors,
    stepEditors,
    contractEditors,
    pruneEditors,
    expanded,
    pending,
    loadProject,
    refreshTree,
    setFolderTags,
    refreshEnvironments,
    whenLoaded,
    peekEnvironments,
    isExpanded,
    expand,
    collapse,
    toggleFolder,
    activeEnvironment,
    copyCommand,
    openEditor,
    applyResult,
    loadResult,
    reload,
    isDirty,
    save,
    saveAll,
    unsavedReason,
    release,
    forgetUnder,
    send,
    cancelSend,
    proposeAssertions,
    addExampleFromResponse,
    openRequest,
    showRequest,
    createRequest,
    createFolder,
    rename,
    duplicate,
    duplicateFolder,
    reorder,
    move,
    remove,
    selectEnvironment,
    saveEnvironment,
    deleteEnvironment,
    createEnvironment,
    reorderEnvironments,
    openEnvironments,
    copyEnvironments,
    environmentUsage,
    environmentFocus,
    setLocal,
    variableScope,
    runFolder,
    runContract,
    cancelRun,
    retryFailures,
    confirmPending,
    dismissPending,
    pendingEnvironment,
    pendingTarget,
    onProjectChange,
    subscribe,
    // Lot E : tests et étapes.
    tests,
    focusUrl,
    loadTest,
    openTest,
    openFolder,
    openAtUrl,
    createTest,
    createFromText,
    addStep,
    keepDrawn,
    addExtraction,
    extractionName,
    variableUsers,
    isChangedSinceSent,
    sentRequest,
    revertToSent,
    // Essais (2.2-b, 2.2-c).
    generalizations,
    inspectTrial,
    generalizeTrial,
    keepTrialPath,
    transferTrial,
    // Lot I : fichiers modifiés hors d'Arnod.
    detectConflict,
    chooseConflict,
    conflictReady,
    resolveConflict,
    restoreRemoved,
    discardRemoved,
    onFiles,
    // Lot J : copier et déplacer.
    followTransfer,
    reloadIn,
    reloadOpened,
    // Lot K : secret en clair.
    holdSecret,
    // Sélection multiple.
    runSelection,
  };
});
