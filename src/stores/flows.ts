/**
 * Tests en schéma (docs/plan-v4.md, lots A et B) : brouillon du schéma de chaque onglet de test,
 * étape choisie, page (étapes, propriétés, qualité) et vue (liste ou schéma), ajout et retrait
 * d'étapes. Le cœur réconcilie, vérifie et enregistre (`flow_save`, R1 à R3) ; ce store ne garde que
 * l'état d'affichage et le brouillon.
 */
import { defineStore } from "pinia";
import { ref } from "vue";

import {
  entryKind,
  entryNature,
  entryProtocol,
  stepFile,
  stepName,
  type PaletteEntry,
} from "@/lib/flow";
import { IpcError, ipc } from "@/lib/ipc";
import type { DraggedFolder } from "@/lib/requestDrag";
import { movedPath, parentPath } from "@/lib/tree";
import { useToastStore } from "@/stores/toasts";
import { contentKey, useWindowsStore } from "@/stores/windows";
import { requestKey, useWorkbenchStore } from "@/stores/workbench";
import type {
  Flow,
  FlowStep,
  FolderHooks,
  FolderProperty,
  HookPhase,
  HooksView,
  StepKind,
  StepPlacement,
  TestView,
} from "@/types/ipc";

export type FlowMode = "list" | "diagram";

/** Ce que montre la page d'un test (docs/plan-test-une-page.md, PT14). */
export type TestPage = "steps" | "properties" | "quality";

/** Onglet du panneau d'une étape exécutée. */
export type StepPanelTab =
  "result" | "sent" | "response" | "actions" | "console" | "network" | "definition";

/** Copie profonde (le brouillon ne partage rien avec la vue du cœur). */
function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

export const useFlowsStore = defineStore("flows", () => {
  const workbench = useWorkbenchStore();
  /** Brouillon du schéma de chaque test ouvert, par clé de contenu. */
  const drafts = ref<Record<string, Flow>>({});
  /** Étape choisie (docs/plan-test-une-page.md, R5) ; sans choix, `useShownStep` dit laquelle voir. */
  const selected = ref<Record<string, string | null>>({});
  /** Page de chaque test ouvert : ses étapes, sauf choix contraire. */
  const pages = ref<Record<string, TestPage>>({});
  /** Vue de chaque onglet : liste (4.3-a) ou schéma (4.3-b). */
  const modes = ref<Record<string, FlowMode>>({});
  /** Dernière étape insérée, pour « Annuler l'insertion » (4.3-b quater). */
  const inserted = ref<Record<string, string | null>>({});
  /**
   * Onglet du panneau d'une étape exécutée (Résultat, Envoyé, Réponse, Définition), gardé d'une
   * étape à l'autre pour comparer les étapes sur le même onglet.
   */
  const panelTab = ref<StepPanelTab>("result");

  function key(projectId: string, path: string): string {
    return contentKey({ kind: "test", projectId, path });
  }

  /** Projet et chemin du test de chaque brouillon (la clé de contenu ne se relit pas). */
  const owners = new Map<string, { projectId: string; path: string }>();
  /**
   * Schéma du cœur dont chaque brouillon est tiré, sérialisé : ce qui en diffère est à enregistrer.
   * `workbench.tests` ne le dit pas : la barre d'une étape ouverte peut l'avoir relu depuis.
   */
  const bases = new Map<string, string>();

  /**
   * Le brouillon part du schéma `flow` du cœur. L'étape choisie et la dernière insérée y sont
   * retrouvées par leur requête si leur identifiant a changé : une étape requête prend le sien de
   * son fichier tant que le schéma n'est pas écrit.
   */
  function start(projectId: string, path: string, flow: Flow): void {
    const k = key(projectId, path);
    for (const map of [selected.value, inserted.value]) {
      const id = map[k];
      if (id === null || id === undefined || flow.steps.some((s) => s.id === id)) continue;
      const before = drafts.value[k]?.steps.find((s) => s.id === id);
      const file = before ? stepFile(before) : null;
      map[k] = file === null ? null : (flow.steps.find((s) => stepFile(s) === file)?.id ?? null);
    }
    owners.set(k, { projectId, path });
    bases.set(k, JSON.stringify(flow));
    drafts.value[k] = clone(flow);
  }

  /** Oublie le brouillon d'un test qui n'existe plus. */
  function forget(k: string): void {
    owners.delete(k);
    bases.delete(k);
    Reflect.deleteProperty(drafts.value, k);
  }

  /** Le brouillon a une modification que le cœur n'a pas. */
  function isModified(k: string): boolean {
    const flow = drafts.value[k];
    return flow !== undefined && JSON.stringify(flow) !== bases.get(k);
  }

  /** Le test vient de changer : son onglet en aperçu devient permanent, rien ne le remplacera. */
  function keepTab(projectId: string, path: string): void {
    const windows = useWindowsStore();
    const test = key(projectId, path);
    for (const tab of windows.zones.flatMap((zone) => zone.tabs))
      if (tab.preview && contentKey(tab.content) === test) void windows.pin(tab.id);
  }

  /** Reprend le schéma que le cœur rend après une modification (enregistrement, ajout, retrait). */
  function adopt(projectId: string, path: string, view: TestView): void {
    workbench.tests[key(projectId, path)] = view;
    start(projectId, path, view.flow);
    keepTab(projectId, path);
  }

  /**
   * Lit le test et son schéma. Une modification faite pendant la lecture (frappe dans le panneau
   * de l'étape pendant que l'arborescence est relue) est gardée : `false`, le brouillon n'a pas
   * été remplacé et reste à enregistrer.
   */
  async function load(projectId: string, path: string): Promise<boolean> {
    const k = key(projectId, path);
    const before = JSON.stringify(drafts.value[k] ?? null);
    const view = await workbench.loadTest(projectId, path);
    if (JSON.stringify(drafts.value[k] ?? null) !== before) return false;
    start(projectId, path, view.flow);
    return true;
  }

  function draft(projectId: string, path: string): Flow | null {
    return drafts.value[key(projectId, path)] ?? null;
  }

  /** Le schéma du test a une modification qui n'est pas encore enregistrée. */
  function isDirty(projectId: string, path: string): boolean {
    return isModified(key(projectId, path));
  }

  /** Modifie le brouillon ; l'onglet l'enregistre seul (`useAutosave`). */
  function edit(projectId: string, path: string, change: (flow: Flow) => void): void {
    const flow = drafts.value[key(projectId, path)];
    if (flow) change(flow);
  }

  /** Remplace une étape du brouillon. */
  function setStep(projectId: string, path: string, step: FlowStep): void {
    edit(projectId, path, (flow) => {
      const at = flow.steps.findIndex((s) => s.id === step.id);
      if (at >= 0) flow.steps[at] = step;
    });
  }

  /** Déplace l'étape `id` à la place `to` (⋮⋮, 4.3-a) : les renvois suivent l'étape (R3). */
  function move(projectId: string, path: string, id: string, to: number): void {
    edit(projectId, path, (flow) => {
      const from = flow.steps.findIndex((s) => s.id === id);
      if (from < 0 || to < 0 || to >= flow.steps.length || from === to) return;
      const [step] = flow.steps.splice(from, 1);
      if (step) flow.steps.splice(to, 0, step);
    });
  }

  /**
   * Enregistre le brouillon (R1) ; le cœur rend le schéma vérifié. Un brouillon sans modification
   * n'est pas réécrit : il pourrait être plus ancien que le schéma du projet.
   */
  async function save(projectId: string, path: string): Promise<void> {
    const flow = drafts.value[key(projectId, path)];
    if (!flow || !isModified(key(projectId, path))) return;
    const view = await ipc.flowSave(projectId, path, clone(flow));
    adopt(projectId, path, view);
    // La barre latérale de cette fenêtre suit (4.2-a) : l'événement du cœur n'y revient pas.
    await workbench.refreshTree(projectId);
  }

  /**
   * Avant une action sur l'arborescence (transférer, glisser) : enregistre le schéma modifié de
   * chaque test que l'action touche (`places` : projet, puis le test ou un dossier qui le
   * contient ; `""` : tout le projet). Rend le chemin des tests restés non enregistrés ; un test
   * supprimé depuis n'a plus rien à enregistrer.
   */
  async function saveTouching(places: { projectId: string; paths: string[] }[]): Promise<string[]> {
    const failed: string[] = [];
    for (const [k, owner] of owners) {
      const touched = places.some(
        (place) =>
          place.projectId === owner.projectId &&
          place.paths.some(
            (path) => path === "" || owner.path === path || owner.path.startsWith(`${path}/`),
          ),
      );
      if (!touched || !isModified(k)) continue;
      try {
        await save(owner.projectId, owner.path);
      } catch (caught) {
        if (caught instanceof IpcError && caught.kind === "notFound") forget(k);
        else failed.push(owner.path);
      }
    }
    return failed;
  }

  /** Enregistre chaque schéma modifié de la fenêtre ; rend le chemin des tests qui ne le sont pas. */
  function saveAll(): Promise<string[]> {
    return saveTouching(
      Array.from(owners.values(), ({ projectId, path }) => ({ projectId, paths: [path] })),
    );
  }

  /**
   * Ajoute une étape de nature `kind` sur un lien ou en fin de liste (4.3-e, 4.3-b bis) : le
   * brouillon est d'abord enregistré, puis l'étape est choisie, prête à configurer.
   */
  async function add(
    projectId: string,
    path: string,
    kind: PaletteEntry,
    placement: StepPlacement,
    name: string | null = null,
  ): Promise<string> {
    await save(projectId, path);
    const added = await ipc.flowAddStep(
      projectId,
      path,
      entryKind(kind),
      placement,
      name,
      entryProtocol(kind),
      entryNature(kind),
    );
    await showInserted(projectId, path, added.step);
    return added.step;
  }

  /** Le cœur vient d'insérer l'étape `id` : elle est choisie, et Ctrl+Z la retire. */
  async function showInserted(projectId: string, path: string, id: string): Promise<void> {
    adopt(projectId, path, await workbench.loadTest(projectId, path));
    await workbench.refreshTree(projectId);
    select(projectId, path, id);
    inserted.value[key(projectId, path)] = id;
  }

  /**
   * Un test ou un template déposé dans la page du test (docs/plan-glisser-partout.md, GP5) : l'étape
   * qui le joue est insérée à cette place et choisie ; il reste où il est. Ctrl+Z et « Annuler » la
   * retirent.
   */
  async function addCall(
    projectId: string,
    path: string,
    call: DraggedFolder,
    placement: StepPlacement,
  ): Promise<void> {
    if (call.projectId !== projectId)
      throw new Error("Une étape ne joue que les tests et les templates de son projet.");
    await save(projectId, path);
    const { step: id } = await ipc.flowAddCall(projectId, path, call.path, placement);
    await showInserted(projectId, path, id);
    const test = workbench.tests[key(projectId, path)]?.name ?? "";
    useToastStore().show(`« ${call.name} » ajouté à « ${test} ».`, {
      action: {
        label: "Annuler",
        run: async () => {
          // Déjà retirée par Ctrl+Z ou « Supprimer », il n'y a plus rien à annuler.
          if (draft(projectId, path)?.steps.some((step) => step.id === id))
            await remove(projectId, path, id, false);
        },
      },
    });
  }

  /**
   * « Supprimer l'étape » ou « Annuler l'insertion » : le cœur reconnecte ses liens (R3), sa voisine
   * devient l'étape choisie si elle l'était. `offer` : une notification propose « Annuler » (ER1).
   */
  async function remove(projectId: string, path: string, id: string, offer = true): Promise<void> {
    await save(projectId, path);
    const k = key(projectId, path);
    const steps = drafts.value[k]?.steps ?? [];
    const at = steps.findIndex((s) => s.id === id);
    const step = steps[at];
    const name = step ? stepName(step, workbench.tests[k]?.steps ?? []) : "";
    // La requête d'une étape s'enregistre avant de partir : « Annuler » la rend telle quelle.
    const file = step ? stepFile(step) : null;
    if (file !== null) await workbench.save(requestKey(projectId, `${path}/${file}`));
    const removed = await ipc.flowRemoveStep(projectId, path, id);
    if (file !== null) workbench.forgetUnder(projectId, `${path}/${file}`);
    if (selected.value[k] === id) selected.value[k] = (steps[at + 1] ?? steps[at - 1])?.id ?? null;
    if (inserted.value[k] === id) inserted.value[k] = null;
    adopt(projectId, path, removed.view);
    await workbench.refreshTree(projectId);
    if (!offer) return;
    useToastStore().show(`« ${name} » supprimée.`, {
      action: {
        label: "Annuler",
        run: async () => {
          await ipc.treeBatchUndo(removed.undoToken);
          await workbench.refreshTree(projectId);
          await load(projectId, path);
          if (drafts.value[k]?.steps.some((s) => s.id === id)) selected.value[k] = id;
        },
      },
    });
  }

  /**
   * « Service » puis « Opération » d'une étape requête insérée (4.3-b quater) : le cœur lui donne
   * la requête de l'opération, sans lien au contrat ; une requête ouverte du test est relue.
   */
  async function fromOperation(
    projectId: string,
    path: string,
    id: string,
    contract: string,
    operation: string,
  ): Promise<void> {
    await save(projectId, path);
    // Ce qui est déjà écrit dans la requête (son nom) part d'abord : le cœur la relit.
    const step = draft(projectId, path)?.steps.find((s) => s.id === id);
    const file = step ? stepFile(step) : null;
    if (file !== null) await workbench.save(requestKey(projectId, `${path}/${file}`));
    const view = await ipc.flowStepOperation(
      projectId,
      path,
      id,
      contract,
      operation,
      workbench.activeEnvironment(projectId),
    );
    adopt(projectId, path, view);
    await workbench.refreshTree(projectId);
    await workbench.reloadIn(projectId, path);
  }

  /** « Utiliser » une donnée disponible (4.3-b quater) : `{{nom}}`, à coller dans la requête. */
  async function copyVariable(name: string): Promise<void> {
    await navigator.clipboard.writeText(`{{${name}}}`);
    useToastStore().show(`{{${name}}} copiée : collez-la dans la requête.`);
  }

  /**
   * La requête `file` vient d'entrer dans le test (dépôt, « Ajouter à un test ») : le test est relu
   * et son étape choisie. Ctrl+Z annule désormais ce dépôt, et non la dernière insertion.
   */
  async function receive(projectId: string, path: string, file: string): Promise<void> {
    await load(projectId, path);
    const k = key(projectId, path);
    const step = drafts.value[k]?.steps.find((s) => s.kind === "request" && s.file === file);
    select(projectId, path, step?.id ?? null);
    inserted.value[k] = null;
    keepTab(projectId, path);
  }

  /** Annule la dernière insertion (Ctrl+Z dans l'onglet du test). */
  async function undoInsert(projectId: string, path: string): Promise<boolean> {
    const id = inserted.value[key(projectId, path)];
    if (id === null || id === undefined) return false;
    await remove(projectId, path, id, false);
    return true;
  }

  /** Étape choisie du test ; `null` tant qu'aucune ne l'est (R5). */
  function chosen(projectId: string, path: string): FlowStep | null {
    const id = selected.value[key(projectId, path)] ?? null;
    return draft(projectId, path)?.steps.find((step) => step.id === id) ?? null;
  }

  /** Choisit une étape : elle le reste (R5), et la page la montre. */
  function select(projectId: string, path: string, id: string | null): void {
    selected.value[key(projectId, path)] = id;
    setPage(projectId, path, "steps");
  }

  /** Choisit l'étape qui joue la requête `file`, si le schéma du test est déjà lu. */
  function selectFile(projectId: string, path: string, file: string): void {
    const step = draft(projectId, path)?.steps.find((s) => s.kind === "request" && s.file === file);
    if (step) select(projectId, path, step.id);
  }

  function page(projectId: string, path: string): TestPage {
    return pages.value[key(projectId, path)] ?? "steps";
  }

  function setPage(projectId: string, path: string, value: TestPage): void {
    pages.value[key(projectId, path)] = value;
  }

  /**
   * Une requête, un test ou un dossier a changé de chemin : ce qui est affiché du test le suit, étape
   * choisie, page, vue et modification non enregistrée comprises.
   */
  function follow(projectId: string, from: string, to: string): void {
    for (const [k, owner] of [...owners]) {
      if (owner.projectId !== projectId) continue;
      const path = movedPath(owner.path, from, to);
      if (path === null) renameFile(k, owner.path, from, to);
      else moveTest(k, projectId, path);
    }
  }

  function moveTest(k: string, projectId: string, path: string): void {
    const next = key(projectId, path);
    if (next === k) return;
    for (const map of [
      drafts.value,
      selected.value,
      pages.value,
      modes.value,
      inserted.value,
      workbench.tests,
    ] as Record<string, unknown>[]) {
      if (!(k in map)) continue;
      map[next] = map[k];
      Reflect.deleteProperty(map, k);
    }
    const base = bases.get(k);
    if (base !== undefined) bases.set(next, base);
    bases.delete(k);
    owners.delete(k);
    owners.set(next, { projectId, path });
  }

  /** La requête d'une étape a changé de nom dans le test : l'étape la joue toujours. */
  function renameFile(k: string, test: string, from: string, to: string): void {
    if (parentPath(from) !== test || parentPath(to) !== test) return;
    const before = from.slice(test.length + 1);
    const after = to.slice(test.length + 1);
    const base = bases.get(k);
    const stored = base === undefined ? null : (JSON.parse(base) as Flow);
    for (const flow of [drafts.value[k], stored]) {
      for (const step of flow?.steps ?? []) {
        if ("file" in step && step.file === before) step.file = after;
      }
    }
    for (const request of workbench.tests[k]?.steps ?? []) {
      if (request.file === before) Object.assign(request, { file: after, path: to });
    }
    if (stored) bases.set(k, JSON.stringify(stored));
  }

  function mode(projectId: string, path: string): FlowMode {
    return modes.value[key(projectId, path)] ?? "list";
  }

  function setMode(projectId: string, path: string, value: FlowMode): void {
    modes.value[key(projectId, path)] = value;
  }

  // --- Avant / Après et propriétés d'un dossier (4.7-c, 4.8-a) ---------------------------

  /** Avant / Après de chaque dossier ouvert, par projet puis chemin. */
  const hooks = ref<Record<string, HooksView>>({});
  /** Propriétés de chaque dossier ouvert (4.8-a). */
  const properties = ref<Record<string, FolderProperty[]>>({});
  const folderKey = (projectId: string, path: string): string => `${projectId}:${path}`;

  type HookChange = (hooks: FolderHooks) => void;
  /**
   * Modifications que le cœur n'a pas encore confirmées, par dossier : montrées aussitôt, puis
   * remises sur toute réponse qui ne les connaît pas. Sans elles, la valeur saisie pendant que le
   * nom s'enregistre partirait avec l'ancien nom et l'effacerait.
   */
  const hookChanges = new Map<string, HookChange[]>();
  /** Dernier appel de chaque dossier : le suivant l'attend, réussi ou non. */
  const hookTurns = new Map<string, Promise<unknown>>();

  function showHooks(k: string, view: HooksView): void {
    const shown = clone(view);
    for (const change of hookChanges.get(k) ?? []) change(shown.hooks);
    hooks.value[k] = shown;
  }

  /** Appelle le cœur au tour de ce dossier, puis montre sa réponse. */
  async function callHooks(
    projectId: string,
    path: string,
    call: () => Promise<HooksView>,
  ): Promise<void> {
    const k = folderKey(projectId, path);
    const turn = (hookTurns.get(k) ?? Promise.resolve()).then(call, call);
    hookTurns.set(k, turn);
    showHooks(k, await turn);
  }

  function loadHooks(projectId: string, path: string): Promise<void> {
    return callHooks(projectId, path, () => ipc.hooksRead(projectId, path));
  }

  /** Modifie une étape d'Avant / Après : montrée aussitôt, enregistrée à son tour. */
  async function editHook(
    projectId: string,
    path: string,
    phase: HookPhase,
    id: string,
    change: (step: FlowStep) => void,
  ): Promise<void> {
    const k = folderKey(projectId, path);
    const view = hooks.value[k];
    if (!view) return;
    const mine: HookChange = (all) => {
      const step = all[phase].find((s) => s.id === id);
      if (step) change(step);
    };
    const settled = (): void => {
      hookChanges.set(
        k,
        (hookChanges.get(k) ?? []).filter((c) => c !== mine),
      );
    };
    hookChanges.set(k, [...(hookChanges.get(k) ?? []), mine]);
    showHooks(k, view);
    try {
      await callHooks(projectId, path, async () => {
        const saved = await ipc.hooksSave(projectId, path, clone((hooks.value[k] ?? view).hooks));
        settled();
        return saved;
      });
    } catch (error) {
      // Refusée : l'écran revient à ce qui est écrit.
      settled();
      await loadHooks(projectId, path).catch(() => undefined);
      throw error;
    }
    await workbench.refreshTree(projectId);
  }

  async function addHook(
    projectId: string,
    path: string,
    phase: HookPhase,
    kind: StepKind,
  ): Promise<void> {
    await callHooks(projectId, path, () => ipc.hooksAddStep(projectId, path, phase, kind));
    await workbench.refreshTree(projectId);
  }

  async function removeHook(
    projectId: string,
    path: string,
    phase: HookPhase,
    id: string,
  ): Promise<void> {
    await callHooks(projectId, path, () => ipc.hooksRemoveStep(projectId, path, phase, id));
    await workbench.refreshTree(projectId);
  }

  async function loadProperties(projectId: string, path: string): Promise<FolderProperty[]> {
    const environment = workbench.activeEnvironment(projectId) ?? "";
    const found = await ipc.folderProperties(projectId, path, environment);
    properties.value[folderKey(projectId, path)] = found;
    return found;
  }

  /** Enregistre les propriétés définies dans le dossier (`request.variables` de `folder.yml`). */
  async function saveProperties(
    projectId: string,
    path: string,
    list: { name: string; value: string }[],
  ): Promise<void> {
    const environment = workbench.activeEnvironment(projectId) ?? "";
    properties.value[folderKey(projectId, path)] = await ipc.folderSetProperties(
      projectId,
      path,
      list,
      environment,
    );
  }

  return {
    hooks,
    properties,
    folderKey,
    loadHooks,
    editHook,
    addHook,
    removeHook,
    loadProperties,
    saveProperties,
    drafts,
    selected,
    inserted,
    panelTab,
    key,
    load,
    draft,
    isDirty,
    edit,
    setStep,
    move,
    save,
    saveTouching,
    saveAll,
    add,
    addCall,
    remove,
    receive,
    undoInsert,
    fromOperation,
    copyVariable,
    chosen,
    select,
    selectFile,
    page,
    setPage,
    follow,
    mode,
    setMode,
  };
});
