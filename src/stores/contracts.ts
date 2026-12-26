import { defineStore } from "pinia";
import { reactive, ref, watch } from "vue";

import { events, ipc } from "@/lib/ipc";
import { movedPath } from "@/lib/tree";
import { contentKey, useWindowsStore } from "@/stores/windows";
import { useToastStore } from "@/stores/toasts";
import { requestKey, useWorkbenchStore } from "@/stores/workbench";
import type {
  ContractSource,
  ContractSummary,
  ContractView,
  FiledTrials,
  GenerateReport,
  ProjectChange,
  RunView,
  ShownStep,
} from "@/types/ipc";

/**
 * Façon d'ajouter un contrat dans la fenêtre (C2 à C4, S1) : coller un contrat ou son adresse, ou
 * créer un contrat vide.
 */
export type ContractDialogMode = "text" | "template";

/** Contrat ouvert dans un onglet : vue du cœur et source en cours de modification. */
export interface OpenContract {
  projectId: string;
  path: string;
  view: ContractView | null;
  /** Lecture impossible (contrat supprimé). */
  loadError: string | null;
  /** Source modifiée dans la page « Source » (C9). */
  draft: string;
  saveError: string | null;
  /** Des requêtes sont en cours de création. */
  busy: boolean;
  /** Ses endpoints, ou sa source (docs/plan-contrat-une-page.md, CO8). */
  page: "endpoints" | "source";
  /** Endpoint choisi (R5) ; sans choix, `defaultEndpoint` dit lequel voir. */
  chosen: ShownStep | null;
}

/** Clé d'un contrat ouvert. */
export function contractKey(projectId: string, path: string): string {
  return contentKey({ kind: "contract", projectId, path });
}

/**
 * Nœud dépliable d'un contrat dans la barre latérale (docs/plan-requetes-dans-contrats.md, RC1) :
 * le contrat, une ressource, une opération ou le groupe « Hors contrat ».
 */
export type ContractNode =
  | { kind: "contract"; path: string }
  | { kind: "resource"; path: string; resource: string }
  | { kind: "operation"; path: string; operation: string }
  | { kind: "unplaced"; path: string };

/** Clé d'un nœud déplié, par projet. */
export function nodeKey(projectId: string, node: ContractNode): string {
  const part =
    node.kind === "resource" ? node.resource : node.kind === "operation" ? node.operation : "";
  return [projectId, node.kind, node.path, part].join("\u0000");
}

/** Requêtes liées à un contrat, celles qui n'ont plus d'opération comprises. */
function linkedRequests(view: ContractView): { path: string }[] {
  return [...view.operations.flatMap((operation) => operation.requests), ...view.orphans];
}

/** Message d'une erreur, prêt à afficher. */
function messageOf(caught: unknown): string {
  return caught instanceof Error ? caught.message : String(caught);
}

/**
 * Contrats de services (docs/plan-contrats-services.md) : contrats de chaque
 * projet et contrats ouverts dans les onglets de cette fenêtre. Le cœur lit
 * les contrats, crée les requêtes et vérifie la conformité ; le store affiche.
 */
export const useContractsStore = defineStore("contracts", () => {
  const windows = useWindowsStore();
  const workbench = useWorkbenchStore();
  const toasts = useToastStore();
  const lists = ref<Record<string, ContractSummary[]>>({});
  const open = reactive<Record<string, OpenContract>>({});
  /** Contrats à ouvrir sur leur source : créés vides (C4). */
  const sourceFirst = new Set<string>();
  /** Nœuds dépliés dans la barre latérale de cette fenêtre ; repliés par défaut (RC1). */
  const expanded = ref<string[]>([]);
  /** Projets dont l'arborescence est relue avec leurs contrats : l'observateur n'y revient pas. */
  const syncing = new Set<string>();
  let subscribed = false;

  async function loadList(projectId: string): Promise<void> {
    lists.value[projectId] = await ipc.contractList(projectId);
  }

  /**
   * Relit les contrats et l'arborescence d'un projet chargé : le référentiel de tests ne garde que
   * les requêtes sans contrat (R5, R6), les contrats montrent leurs requêtes (R1).
   */
  async function sync(projectId: string): Promise<void> {
    await Promise.all([
      lists.value[projectId] ? loadList(projectId) : Promise.resolve(),
      refreshTree(projectId),
    ]);
  }

  /** Relit l'arborescence d'un projet chargé, sans que l'observateur relise ses contrats. */
  async function refreshTree(projectId: string): Promise<void> {
    if (!workbench.trees[projectId]) return;
    syncing.add(projectId);
    try {
      await workbench.refreshTree(projectId);
    } catch (caught) {
      syncing.delete(projectId);
      throw caught;
    }
  }

  /** Contrats ouverts d'un projet, par clé. */
  function openOf(projectId: string): [string, OpenContract][] {
    return Object.entries(open).filter(([, entry]) => entry.projectId === projectId);
  }

  /** Relit les contrats ouverts d'un projet. */
  async function reloadOpen(projectId: string): Promise<void> {
    await Promise.all(openOf(projectId).map(([key]) => reload(key)));
  }

  /**
   * Relit les requêtes rangées sous les contrats d'un projet, et les contrats ouverts dont elles ont
   * changé : enregistrer une requête relit l'arborescence, sans rien changer à ses contrats.
   */
  async function refreshLinks(projectId: string): Promise<void> {
    const before = lists.value[projectId];
    if (before) await loadList(projectId);
    const summary = (list: ContractSummary[] | undefined, path: string): string =>
      JSON.stringify(list?.find((contract) => contract.path === path) ?? null);
    const changed = openOf(projectId).filter(
      ([, { path }]) => !before || summary(before, path) !== summary(lists.value[projectId], path),
    );
    await Promise.all(changed.map(([key]) => reload(key)));
  }

  // Arborescence relue (requête créée, renommée, déplacée, supprimée, ici ou ailleurs) : les
  // requêtes rangées sous les contrats aussi (RC9).
  watch(
    () => ({ ...workbench.trees }),
    (now, before) => {
      for (const [projectId, tree] of Object.entries(now)) {
        const previous = before[projectId];
        if (previous === undefined || previous === tree) continue;
        if (syncing.delete(projectId)) continue;
        refreshLinks(projectId).catch((caught: unknown) => {
          toasts.showError(caught);
        });
      }
    },
  );

  function isExpanded(projectId: string, node: ContractNode): boolean {
    return expanded.value.includes(nodeKey(projectId, node));
  }

  function setExpanded(projectId: string, node: ContractNode, open: boolean): void {
    const key = nodeKey(projectId, node);
    const present = expanded.value.includes(key);
    if (open && !present) expanded.value = [...expanded.value, key];
    else if (!open && present) expanded.value = expanded.value.filter((k) => k !== key);
  }

  function toggleExpanded(projectId: string, node: ContractNode): void {
    setExpanded(projectId, node, !isExpanded(projectId, node));
  }

  /**
   * Déplie le chemin d'une requête liée (RC4) : son contrat, sa ressource et, si elle n'y est pas
   * seule, son opération. `false` si elle n'est sous aucun contrat de la liste.
   */
  function reveal(projectId: string, request: string): boolean {
    for (const contract of lists.value[projectId] ?? []) {
      const path = contract.path;
      if (contract.unplaced.some((r) => r.path === request)) {
        setExpanded(projectId, { kind: "contract", path }, true);
        setExpanded(projectId, { kind: "unplaced", path }, true);
        return true;
      }
      for (const resource of contract.resources) {
        const operation = resource.operations.find((o) =>
          o.requests.some((r) => r.path === request),
        );
        if (!operation) continue;
        setExpanded(projectId, { kind: "contract", path }, true);
        setExpanded(projectId, { kind: "resource", path, resource: resource.path }, true);
        if (operation.requests.length > 1) {
          setExpanded(projectId, { kind: "operation", path, operation: operation.key }, true);
        }
        return true;
      }
    }
    return false;
  }

  /**
   * Ouvre un contrat en onglet, dans la fenêtre qui suit la sélection (Z5) ; en aperçu si `preview`.
   * `shown` : l'endpoint que sa page montre (docs/plan-contrat-une-page.md, CO7).
   */
  function show(
    projectId: string,
    path: string,
    preview = false,
    shown?: ShownStep,
  ): Promise<boolean> {
    return windows.openSelection({ kind: "contract", projectId, path }, preview, shown);
  }

  /** Sa source a changé sans être enregistrée. */
  function isDirty(key: string): boolean {
    const entry = open[key];
    return !!entry?.view && entry.draft !== entry.view.source;
  }

  /** Nouvelle vue du cœur ; une source modifiée ici est gardée, l'endpoint choisi aussi. */
  function apply(key: string, view: ContractView): void {
    const entry = open[key];
    if (!entry) return;
    const keepDraft = isDirty(key);
    entry.chosen = keptChoice(entry, view);
    entry.view = view;
    entry.loadError = null;
    if (!keepDraft) entry.draft = view.source;
  }

  /**
   * L'endpoint choisi, le contrat relu. Sa requête l'a quitté (corbeille, lien retiré, déplacée) : son
   * opération reste montrée, et la retrouve si on annule (R5). Supprimée hors d'Arnod avec un
   * brouillon, la requête attend une décision (CO12).
   */
  function keptChoice(entry: OpenContract, view: ContractView): ShownStep | null {
    const { projectId, chosen } = entry;
    if (chosen?.kind !== "request" || linkedRequests(view).some((r) => r.path === chosen.path))
      return chosen;
    if (workbench.editors[requestKey(projectId, chosen.path)]?.removedOnDisk) return chosen;
    const left = entry.view?.operations.find((o) => o.requests.some((r) => r.path === chosen.path));
    return left && view.operations.some((o) => o.key === left.key)
      ? { kind: "other", id: left.key }
      : chosen;
  }

  /** Choisit l'endpoint montré par la page d'un contrat (R5). */
  function choose(key: string, shown: ShownStep): void {
    const entry = open[key];
    if (entry) entry.chosen = shown;
  }

  /** Montre les endpoints d'un contrat, ou sa source (CO8). */
  function setPage(key: string, page: OpenContract["page"]): void {
    const entry = open[key];
    if (entry) entry.page = page;
  }

  /**
   * Une requête renommée ou déplacée garde sa place dans les contrats affichés, et reste choisie,
   * avant qu'ils ne soient relus.
   */
  function follow(projectId: string, from: string, to: string): void {
    for (const [, { view, chosen }] of openOf(projectId)) {
      const paths = view ? linkedRequests(view) : [];
      if (chosen?.kind === "request") paths.push(chosen);
      for (const item of paths) item.path = movedPath(item.path, from, to) ?? item.path;
    }
  }

  /** Requêtes liées à un contrat, d'après son onglet, sinon d'après la barre latérale. */
  function requestsOf(projectId: string, path: string): ReadonlySet<string> {
    const view = open[contractKey(projectId, path)]?.view;
    if (view) return new Set(linkedRequests(view).map((request) => request.path));
    const summary = lists.value[projectId]?.find((contract) => contract.path === path);
    const linked = [
      ...(summary?.resources ?? []).flatMap((r) => r.operations).flatMap((o) => o.requests),
      ...(summary?.unplaced ?? []),
    ];
    return new Set(linked.map((request) => request.path));
  }

  /** Dernier run du projet, si c'est celui de ce contrat ; sinon `null`. */
  function runOf(projectId: string, path: string): RunView | null {
    const run = workbench.runs[projectId];
    if (!run || run.contract === null) return null;
    const linked = requestsOf(projectId, path);
    return run.items.some((item) => linked.has(item.path)) ? run : null;
  }

  /** Contrat d'un onglet, lu une fois. */
  async function openTab(projectId: string, path: string): Promise<OpenContract> {
    const key = contractKey(projectId, path);
    const existing = open[key];
    if (existing) return existing;
    open[key] = {
      projectId,
      path,
      view: null,
      loadError: null,
      draft: "",
      saveError: null,
      busy: false,
      page: sourceFirst.delete(key) ? "source" : "endpoints",
      chosen: null,
    };
    await reload(key);
    const entry = open[key];
    if (entry.view?.error) entry.page = "source";
    return entry;
  }

  async function reload(key: string): Promise<void> {
    const entry = open[key];
    if (!entry) return;
    try {
      apply(key, await ipc.contractRead(entry.projectId, entry.path));
    } catch (caught) {
      entry.loadError = messageOf(caught);
    }
  }

  /** Oublie un contrat qui n'est plus ouvert dans cette fenêtre. */
  function release(key: string): void {
    if (!isDirty(key)) Reflect.deleteProperty(open, key);
  }

  /** Ajoute un contrat collé, lu à une adresse ou vide (C2 à C4), puis l'ouvre. */
  async function add(projectId: string, source: ContractSource): Promise<ContractView> {
    const view = await ipc.contractAdd(projectId, source);
    if (source.kind === "template") sourceFirst.add(contractKey(projectId, view.path));
    await sync(projectId);
    await show(projectId, view.path);
    return view;
  }

  /**
   * Contrats déposés sur la fenêtre (docs/plan-glisser-partout.md, GP1) : chacun rejoint le projet, le
   * dernier s'ouvre. Rend ceux qui l'ont rejoint, et pourquoi les autres sont refusés.
   */
  async function addFiles(
    projectId: string,
    files: { name: string; text: string }[],
  ): Promise<{ added: ContractView[]; refusals: string[] }> {
    const added: ContractView[] = [];
    const refusals: string[] = [];
    for (const file of files) {
      try {
        added.push(await ipc.contractAdd(projectId, { kind: "file", ...file }));
      } catch (caught) {
        refusals.push(messageOf(caught));
      }
    }
    const last = added.at(-1);
    if (last) {
      await sync(projectId);
      await show(projectId, last.path);
    }
    return { added, refusals };
  }

  /** Importe un fichier choisi dans le sélecteur natif (C1) ; `true` si un contrat est ajouté. */
  async function importFile(projectId: string): Promise<boolean> {
    try {
      const view = await ipc.contractImportFile(projectId, null);
      if (view === null) return false;
      await sync(projectId);
      await show(projectId, view.path);
      toasts.show(`Contrat « ${view.name} » ajouté.`);
      return true;
    } catch (caught) {
      toasts.showError(caught);
      return false;
    }
  }

  /** Remplace la source par un fichier (C9). */
  async function replaceFromFile(key: string): Promise<void> {
    const entry = open[key];
    if (!entry) return;
    try {
      const view = await ipc.contractImportFile(entry.projectId, entry.path);
      if (view === null) return;
      entry.draft = view.source;
      apply(key, view);
      await sync(entry.projectId);
      toasts.show(`Contrat « ${view.name} » mis à jour.`);
    } catch (caught) {
      toasts.showError(caught);
    }
  }

  /** Enregistre la source modifiée ; refusée si illisible (R10). */
  async function save(key: string): Promise<boolean> {
    const entry = open[key];
    if (!entry || !isDirty(key)) return true;
    entry.saveError = null;
    try {
      const view = await ipc.contractSave(entry.projectId, entry.path, entry.draft);
      entry.draft = view.source;
      apply(key, view);
      await sync(entry.projectId);
      return true;
    } catch (caught) {
      entry.saveError = messageOf(caught);
      return false;
    }
  }

  /**
   * Met un contrat à la corbeille (C11), avec « Annuler » dans la notification (ER1) ; ses onglets se
   * ferment partout et ses requêtes reviennent dans le référentiel de tests (R6).
   */
  async function remove(projectId: string, path: string, name: string): Promise<void> {
    const undoToken = await discard(projectId, path);
    await sync(projectId);
    toasts.show(`Contrat « ${name} » mis à la corbeille.`, {
      action: {
        label: "Annuler",
        run: async () => {
          await ipc.contractDeleteUndo(undoToken);
          await sync(projectId);
        },
      },
    });
  }

  /** « Annuler » un dépôt : les contrats ajoutés quittent le projet et ses onglets. */
  async function withdraw(projectId: string, paths: string[]): Promise<void> {
    for (const path of paths) await discard(projectId, path);
    await sync(projectId);
  }

  /** Met un contrat à la corbeille et ferme ses onglets ; rend de quoi le remettre. */
  async function discard(projectId: string, path: string): Promise<string> {
    const undoToken = await ipc.contractDelete(projectId, path, false);
    await windows.load();
    Reflect.deleteProperty(open, contractKey(projectId, path));
    return undoToken;
  }

  /**
   * Crée les requêtes d'opérations du contrat, relit le projet et montre les requêtes créées sous
   * le contrat, qui se déplie (RC7) : le bilan, ou `null` si le cœur refuse.
   */
  async function createRequests(
    projectId: string,
    path: string,
    operations: string[],
  ): Promise<GenerateReport> {
    const report = await ipc.contractGenerate(
      projectId,
      path,
      operations,
      workbench.activeEnvironment(projectId),
    );
    const key = contractKey(projectId, path);
    await Promise.all([
      open[key] ? reload(key) : Promise.resolve(),
      refreshTree(projectId),
      loadList(projectId),
      report.baseUrl && workbench.environments[projectId]
        ? workbench.refreshEnvironments(projectId)
        : Promise.resolve(),
    ]);
    await workbench.expand(projectId);
    setExpanded(projectId, { kind: "contract", path }, true);
    const contract = lists.value[projectId]?.find((c) => c.path === path);
    for (const resource of contract?.resources ?? []) {
      const created = resource.operations.some((o) =>
        o.requests.some((r) => report.created.includes(r.path)),
      );
      if (created)
        setExpanded(projectId, { kind: "resource", path, resource: resource.path }, true);
    }
    return report;
  }

  /** Crée les requêtes de ces opérations du contrat `key` (C6, CO4) et en fait le bilan. */
  async function generate(key: string, operations: string[]): Promise<GenerateReport | null> {
    const entry = open[key];
    if (!entry?.view || entry.busy || operations.length === 0) return null;
    entry.busy = true;
    try {
      const report = await createRequests(entry.projectId, entry.path, operations);
      const count = report.created.length;
      let message =
        count === 0
          ? "Aucune requête créée."
          : `${String(count)} requête${count > 1 ? "s" : ""} créée${count > 1 ? "s" : ""} sous le contrat « ${entry.view.name} ».`;
      if (report.baseUrl) {
        message += ` baseUrl de « ${report.baseUrl.environment} » : ${report.baseUrl.value}.`;
      }
      toasts.show(message);
      return report;
    } catch (caught) {
      toasts.showError(caught);
      return null;
    } finally {
      entry.busy = false;
    }
  }

  /** Crée sous le contrat la requête d'une opération qui n'en a pas ; un refus est levé. */
  async function createRequest(
    projectId: string,
    path: string,
    operation: string,
  ): Promise<string> {
    const report = await createRequests(projectId, path, [operation]);
    const created = report.created[0];
    if (created === undefined)
      throw new Error(report.skipped[0]?.reason ?? "Aucune requête créée.");
    return created;
  }

  /** « Créer » dans la page du contrat `key` (CO4) : l'endpoint est créé, puis montré sur place. */
  async function createShown(key: string, operation: string): Promise<void> {
    const entry = open[key];
    if (!entry || entry.busy) return;
    entry.busy = true;
    try {
      const path = await createRequest(entry.projectId, entry.path, operation);
      choose(key, { kind: "request", path });
    } finally {
      entry.busy = false;
    }
  }

  /** « Dupliquer » dans la page du contrat `key` : la copie y prend la place de l'original. */
  async function duplicateShown(key: string, request: string): Promise<void> {
    const entry = open[key];
    if (!entry) return;
    const copy = await workbench.duplicate(entry.projectId, request, false);
    await reload(key);
    choose(key, { kind: "request", path: copy });
  }

  /** Opération sans requête cliquée dans la barre latérale : crée sa requête et l'ouvre (RC3). */
  async function createForOperation(
    projectId: string,
    path: string,
    operation: string,
  ): Promise<void> {
    try {
      const created = await createRequest(projectId, path, operation);
      reveal(projectId, created);
      await workbench.openRequest(projectId, created);
    } catch (caught) {
      toasts.showError(caught);
    }
  }

  /**
   * Exécute les requêtes liées au contrat `path` (C10) : depuis sa page, où le run s'affiche
   * (`stay`), ou par la ▶ de sa ligne (étude des parcours, S4, X7). Sans environnement actif, le run
   * ne part pas et la notification le dit, avec la page des environnements pour en choisir un.
   */
  async function runContract(projectId: string, path: string, stay = false): Promise<void> {
    try {
      await workbench.peekEnvironments(projectId);
      if (!workbench.activeEnvironment(projectId)) {
        toasts.show("Aucun environnement actif : choisissez-en un pour exécuter le contrat.", {
          tone: "error",
          action: { label: "Environnements", run: () => workbench.openEnvironments(projectId) },
        });
        return;
      }
      await workbench.runContract(projectId, path, false, stay);
    } catch (caught) {
      toasts.showError(caught);
    }
  }

  /**
   * « Voir l'opération » d'une ligne du run d'un contrat (3.1-g, S4) : ouvre la page du contrat de la
   * requête `request` sur cet endpoint. Une requête hors de toute opération est signalée.
   */
  async function showOperation(projectId: string, request: string): Promise<void> {
    if (!lists.value[projectId]) await loadList(projectId);
    for (const contract of lists.value[projectId] ?? []) {
      const operations = contract.resources.flatMap((resource) => resource.operations);
      if (!operations.some((o) => o.requests.some((r) => r.path === request))) continue;
      await show(projectId, contract.path, false, { kind: "request", path: request });
      return;
    }
    toasts.show("Cette requête n'est liée à aucune opération d'un contrat.", { tone: "error" });
  }

  /**
   * Modification faite dans une autre fenêtre (F11). Une arborescence relue relit les contrats
   * (observateur ci-dessus) ; un contrat ajouté, modifié ou supprimé relit aussi l'arborescence (RC9).
   */
  async function onProjectChange(change: ProjectChange): Promise<void> {
    if (change.origin === windows.label) return;
    const { projectId, scope } = change;
    await workbench.whenLoaded(projectId);
    if (scope === "contracts") await sync(projectId);
    // Sans arborescence chargée ici, l'observateur n'a rien vu : les liens ont pu changer.
    if (scope === "contracts" || (scope === "tree" && !workbench.trees[projectId]))
      await reloadOpen(projectId);
  }

  async function subscribe(): Promise<void> {
    if (subscribed) return;
    subscribed = true;
    await events.onProject((change) => {
      void onProjectChange(change);
    });
  }

  // --- Essais rangés dans un projet (2.2-d) ------------------------------------

  /** Range les essais du contrat déduit `contract` de « Non classés » dans le projet `target`. */
  async function fileTrials(
    inbox: string,
    contract: string,
    target: string,
    into: string | null,
  ): Promise<FiledTrials> {
    const filed = await ipc.trialFile(inbox, contract, target, into);
    await syncFiling(inbox, target);
    return filed;
  }

  /** Relit les deux projets d'un rangement, leurs contrats ouverts compris. */
  async function syncFiling(inbox: string, target: string): Promise<void> {
    await Promise.all([sync(inbox), workbench.trees[target] ? sync(target) : Promise.resolve()]);
    await Promise.all([reloadOpen(inbox), reloadOpen(target)]);
  }

  /** « Annuler » un rangement : les essais reviennent dans « Non classés ». */
  async function undoFiling(inbox: string, target: string, token: string): Promise<void> {
    await ipc.trialFileUndo(token);
    await syncFiling(inbox, target);
  }

  return {
    lists,
    open,
    expanded,
    loadList,
    sync,
    isExpanded,
    setExpanded,
    toggleExpanded,
    reveal,
    show,
    isDirty,
    openTab,
    reload,
    release,
    choose,
    setPage,
    follow,
    requestsOf,
    runOf,
    add,
    addFiles,
    importFile,
    replaceFromFile,
    save,
    remove,
    withdraw,
    generate,
    createRequest,
    createShown,
    duplicateShown,
    createForOperation,
    runContract,
    showOperation,
    onProjectChange,
    subscribe,
    // Essais rangés dans un projet (2.2-d).
    fileTrials,
    undoFiling,
  };
});
