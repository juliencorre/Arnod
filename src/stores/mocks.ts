/**
 * Mocks (docs/plan-v5.md, lot D, MK1 à MK3) : mocks déclarés de chaque projet, mocks en cours
 * (barre d'état), journaux en direct et fenêtre « Nouveau mock ». Le cœur simule et décide
 * (port, règles, réponse) ; ce store garde ce qui est affiché et suit `arnod://mocks` et
 * `arnod://mock-appel`.
 */
import { defineStore } from "pinia";
import { computed, ref } from "vue";

import { events, ipc } from "@/lib/ipc";
import { useToastStore } from "@/stores/toasts";
import { useWindowsStore } from "@/stores/windows";
import type {
  MockCall,
  MockCallChange,
  MockCreate,
  MockProposal,
  MockSpec,
  MockView,
  ProjectChange,
  RunningMock,
} from "@/types/ipc";

/** Appels gardés par journal, comme le cœur (`MAX_CALLS`). */
export const MAX_CALLS = 500;

/** Filtres du journal (3.5-c bis). */
export type JournalFilter = "all" | "noRule" | "noEndpoint" | "errors";

/** L'appel passe le filtre. */
export function matchesFilter(call: MockCall, filter: JournalFilter): boolean {
  switch (filter) {
    case "all":
      return true;
    case "noRule":
      return call.endpoint !== undefined && call.hasRules && call.rule === undefined;
    case "noEndpoint":
      return call.endpoint === undefined;
    case "errors":
      return call.status >= 400;
  }
}

/** Ce que dit la ligne d'un appel après la flèche : origine, règle appliquée ou manque. */
export function callNote(call: MockCall): string {
  const parts: string[] = [];
  if (call.origin) parts.push(call.origin);
  if (call.endpoint === undefined) parts.push("aucun endpoint");
  else if (call.rule !== undefined) parts.push(`règle ${String(call.rule)}`);
  else if (call.hasRules) parts.push("aucune règle");
  return parts.join(" · ");
}

/** Heure d'un appel, `10:58:04`. */
export function callTime(at: number): string {
  return new Date(at).toLocaleTimeString("fr-FR", { hour12: false });
}

/** Ouverture de la fenêtre « Nouveau mock ». */
export interface NewMockRequest {
  projectId: string;
  /** Contrat proposé ; `null` : le premier du projet. */
  contract: string | null;
}

const key = (projectId: string, name: string): string => `${projectId}::${name}`;

export const useMocksStore = defineStore("mocks", () => {
  const toasts = useToastStore();
  const windows = useWindowsStore();
  /** Mocks déclarés, par projet. */
  const lists = ref<Record<string, MockView[]>>({});
  /** Mocks en cours, tous projets. */
  const running = ref<RunningMock[]>([]);
  /** Journaux lus, par projet et nom. */
  const journals = ref<Record<string, MockCall[]>>({});
  /** Fenêtre « Nouveau mock » ouverte. */
  const dialog = ref<NewMockRequest | null>(null);
  let subscribed = false;

  const activeCount = computed(() => running.value.length);

  function list(projectId: string): MockView[] {
    return lists.value[projectId] ?? [];
  }

  function find(projectId: string, name: string): MockView | null {
    return list(projectId).find((m) => m.name === name) ?? null;
  }

  function put(projectId: string, view: MockView): MockView {
    const current = list(projectId);
    const index = current.findIndex((m) => m.name === view.name);
    lists.value[projectId] =
      index < 0 ? [...current, view] : current.map((m, i) => (i === index ? view : m));
    return view;
  }

  async function load(projectId: string): Promise<MockView[]> {
    const views = await ipc.mockList(projectId);
    lists.value[projectId] = views;
    return views;
  }

  async function loadRunning(): Promise<void> {
    running.value = await ipc.mockRunning();
  }

  async function open(projectId: string, name: string, preview = false): Promise<void> {
    await windows.openSelection({ kind: "mock", projectId, name }, preview);
  }

  function openDialog(projectId: string, contract: string | null = null): void {
    dialog.value = { projectId, contract };
  }

  function proposal(projectId: string, contract: string): Promise<MockProposal> {
    return ipc.mockProposal(projectId, contract);
  }

  /** « Créer » ou « Créer et démarrer » : le mock s'ouvre dans un onglet. */
  async function create(projectId: string, create: MockCreate, start: boolean): Promise<MockView> {
    const view = put(projectId, await ipc.mockCreate(projectId, create, start));
    dialog.value = null;
    if (start) await loadRunning();
    await open(projectId, view.name);
    return view;
  }

  async function start(projectId: string, name: string): Promise<MockView> {
    const view = put(projectId, await ipc.mockStart(projectId, name));
    journals.value[key(projectId, name)] = [];
    await loadRunning();
    return view;
  }

  async function stop(projectId: string, name: string): Promise<MockView> {
    const view = put(projectId, await ipc.mockStop(projectId, name));
    await loadRunning();
    return view;
  }

  async function restart(projectId: string, name: string): Promise<MockView> {
    const view = put(projectId, await ipc.mockRestart(projectId, name));
    journals.value[key(projectId, name)] = [];
    await loadRunning();
    return view;
  }

  /** « Ouvrir ↗ » : l'adresse du mock dans le navigateur du système. */
  function openInBrowser(projectId: string, name: string): Promise<void> {
    return ipc.mockOpen(projectId, name);
  }

  async function stopAll(): Promise<void> {
    await ipc.mockStopAll();
    await loadRunning();
    await Promise.all(Object.keys(lists.value).map((id) => load(id)));
  }

  /** Enregistre les réglages (règles, délais, port) ; le mock en cours suit aussitôt. */
  async function save(projectId: string, name: string, spec: MockSpec): Promise<MockView> {
    return put(projectId, await ipc.mockSave(projectId, name, spec));
  }

  /** Supprime un mock, avec « Annuler » (ER1). */
  async function remove(projectId: string, name: string): Promise<void> {
    const spec = await ipc.mockDelete(projectId, name);
    lists.value[projectId] = list(projectId).filter((m) => m.name !== name);
    const tab = windows.tabFor({ kind: "mock", projectId, name });
    if (tab) await windows.close(tab.id);
    await loadRunning();
    toasts.show(`Mock « ${name} » supprimé.`, {
      action: {
        label: "Annuler",
        run: async () => {
          put(projectId, await ipc.mockSave(projectId, name, spec));
        },
      },
    });
  }

  function journal(projectId: string, name: string): MockCall[] {
    return journals.value[key(projectId, name)] ?? [];
  }

  async function loadJournal(projectId: string, name: string): Promise<MockCall[]> {
    const calls = await ipc.mockJournal(projectId, name);
    journals.value[key(projectId, name)] = calls;
    return calls;
  }

  async function clearJournal(projectId: string, name: string): Promise<void> {
    await ipc.mockJournalClear(projectId, name);
    journals.value[key(projectId, name)] = [];
    await load(projectId);
    await loadRunning();
  }

  async function ruleFromCall(projectId: string, name: string, call: number): Promise<MockView> {
    const view = put(projectId, await ipc.mockRuleFromCall(projectId, name, call));
    toasts.show(
      "Règle ajoutée à la fin de la liste : elle s'applique quand les précédentes ne tiennent pas.",
    );
    return view;
  }

  async function copyCurl(projectId: string, name: string, call: number): Promise<void> {
    const command = await ipc.mockCurl(projectId, name, call);
    await navigator.clipboard.writeText(command);
    toasts.show("Commande cURL copiée.");
  }

  function endpointPath(projectId: string, name: string, call: number): Promise<string> {
    return ipc.mockEndpointPath(projectId, name, call);
  }

  async function addEndpoint(
    projectId: string,
    name: string,
    method: string,
    path: string,
    summary: string,
  ): Promise<MockView> {
    const view = put(projectId, await ipc.mockAddEndpoint(projectId, name, method, path, summary));
    toasts.show(`${method} ${path} ajouté au contrat : le mock le simule.`);
    return view;
  }

  function onCall(change: MockCallChange): void {
    const k = key(change.projectId, change.name);
    const calls = journals.value[k];
    if (calls) {
      const next = [...calls, change.call];
      journals.value[k] = next.length > MAX_CALLS ? next.slice(-MAX_CALLS) : next;
    }
    const view = find(change.projectId, change.name);
    if (view) {
      const endpoint = change.call.endpoint;
      put(change.projectId, {
        ...view,
        calls: view.calls + 1,
        endpoints: view.endpoints.map((e) =>
          e.key === endpoint ? { ...e, calls: e.calls + 1 } : e,
        ),
      });
    }
    running.value = running.value.map((r) =>
      r.project === change.projectId && r.name === change.name ? { ...r, calls: r.calls + 1 } : r,
    );
  }

  async function onRunning(list: RunningMock[]): Promise<void> {
    running.value = list;
    // État « En cours » des onglets et de la barre latérale.
    await Promise.all(Object.keys(lists.value).map((id) => load(id)));
  }

  async function onProjectChange(change: ProjectChange): Promise<void> {
    if (change.scope !== "mocks" && change.scope !== "contracts") return;
    if (lists.value[change.projectId]) await load(change.projectId);
  }

  async function subscribe(): Promise<void> {
    if (subscribed) return;
    subscribed = true;
    await Promise.all([
      events.onMocks((list) => {
        void onRunning(list);
      }),
      events.onMockCall(onCall),
      events.onProject((change) => {
        void onProjectChange(change);
      }),
    ]);
    // Les mocks ne retiennent jamais le démarrage : sans réponse, la barre d'état n'en montre pas.
    await loadRunning().catch(() => undefined);
  }

  return {
    lists,
    running,
    journals,
    dialog,
    activeCount,
    list,
    find,
    load,
    loadRunning,
    open,
    openDialog,
    proposal,
    create,
    start,
    stop,
    restart,
    stopAll,
    openInBrowser,
    save,
    remove,
    journal,
    loadJournal,
    clearJournal,
    ruleFromCall,
    copyCurl,
    endpointPath,
    addEndpoint,
    onCall,
    onRunning,
    subscribe,
  };
});
