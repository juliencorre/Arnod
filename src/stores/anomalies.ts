/**
 * Anomalies (docs/plan-v7.md, lot E1, 6.4-a à 6.4-e). Le cœur préremplit l'anomalie depuis le
 * dernier résultat d'une requête, numérote, range, suit le cycle et refuse la clôture sans rejeu
 * réussi (R7) ; ce store garde ce qui est affiché, ouvre les onglets et la fenêtre de création,
 * lance le rejeu par l'établi et suit `arnod://projet` en portée `recette`.
 */
import { defineStore } from "pinia";
import { ref } from "vue";

import { events, IpcError, ipc } from "@/lib/ipc";
import { isOpen } from "@/lib/anomalies";
import { useRecetteStore } from "@/stores/recette";
import { useToastStore } from "@/stores/toasts";
import { useWindowsStore } from "@/stores/windows";
import { useWorkbenchStore } from "@/stores/workbench";
import type {
  AnomaliesView,
  AnomalyDraft,
  AnomalyProposal,
  AnomalyResolution,
  AnomalyStatus,
  AnomalySummary,
  AnomalyView,
  ContentRef,
  NewAnomalyPlace,
  ProjectChange,
  TrackerConfig,
  TrackerView,
} from "@/types/ipc";

type AnomalyContent = Extract<ContentRef, { kind: "anomalies" } | { kind: "anomaly" }>;

/** Fenêtre « Nouvelle anomalie » (6.4-a), préremplie par le cœur. */
export interface CreateDialog {
  projectId: string;
  path: string;
  proposal: AnomalyProposal;
}

const key = (projectId: string, id: string): string => `${projectId}::${id}`;

export const useAnomaliesStore = defineStore("anomalies", () => {
  const toasts = useToastStore();
  const windows = useWindowsStore();
  /** Anomalies lues, par projet. */
  const lists = ref<Record<string, AnomaliesView>>({});
  /** Anomalies ouvertes. */
  const open = ref<Record<string, AnomalyView>>({});
  const dialog = ref<CreateDialog | null>(null);
  /** Pièce jointe montrée (« 📎 … »). */
  const attachment = ref<{ title: string; text: string } | null>(null);
  /** Rejeu en cours, par anomalie : identifiant du run. */
  const replaying = ref<Record<string, string>>({});
  /** Rejeu à confirmer sur un environnement protégé. */
  const confirm = ref<{ projectId: string; id: string } | null>(null);
  /** Outil de suivi du fabricant, par projet (6.4-f). */
  const trackers = ref<Record<string, TrackerView>>({});
  /** Fenêtre « Outil de suivi du fabricant » ouverte pour ce projet. */
  const trackerDialog = ref<string | null>(null);
  /** Synchronisation en cours, par anomalie. */
  const syncing = ref<Record<string, boolean>>({});
  let subscribed = false;

  function viewOf(projectId: string, id: string): AnomalyView | null {
    return open.value[key(projectId, id)] ?? null;
  }

  function summaryOf(projectId: string, id: string): AnomalySummary | null {
    return lists.value[projectId]?.anomalies.find((a) => a.id === id) ?? null;
  }

  function versionLabel(projectId: string, version: string | null): string | null {
    if (version === null) return null;
    for (const p of lists.value[projectId]?.products ?? []) {
      const v = p.versions.find((x) => x.id === version);
      if (v) return `${p.name} ${v.number}`;
    }
    return version;
  }

  function tabName(content: AnomalyContent): string {
    if (content.kind === "anomaly") return content.id;
    return versionLabel(content.projectId, content.version) ?? "Anomalies";
  }

  /** « Anomalies / Boutique / v3 / Recette fonctionnelle / ANO-0042 ». */
  function crumbs(content: AnomalyContent): string[] {
    if (content.kind === "anomaly") {
      const v = viewOf(content.projectId, content.id);
      if (!v) return ["Anomalies", content.id];
      return ["Anomalies", v.productName, v.versionNumber, v.anomaly.environment, content.id];
    }
    const parts = ["Anomalies"];
    if (content.version !== null) {
      for (const p of lists.value[content.projectId]?.products ?? []) {
        const v = p.versions.find((x) => x.id === content.version);
        if (v) parts.push(p.name, v.number);
      }
    }
    if (content.environment !== null) parts.push(content.environment);
    return parts;
  }

  /** Anomalie ouverte qui signale déjà l'échec de cette requête (6.4-a bis). */
  function openFor(
    projectId: string,
    path: string,
    environment: string | null,
  ): AnomalySummary | null {
    const list = lists.value[projectId]?.anomalies ?? [];
    const folder = path.split("/").slice(0, -1).join("/");
    return (
      list.find(
        (a) =>
          isOpen(a.status) &&
          (environment === null || a.environment === environment) &&
          (a.request === path || (a.testPath !== null && a.testPath === folder)),
      ) ?? null
    );
  }

  // --- Lecture -------------------------------------------------------------------------------

  async function load(projectId: string): Promise<AnomaliesView> {
    const view = await ipc.recetteAnomalies(projectId);
    lists.value[projectId] = view;
    return view;
  }

  /** Lectures en cours, par projet : plusieurs échecs affichés d'un coup n'en font qu'une. */
  const loading = new Map<string, Promise<unknown>>();

  async function ensure(projectId: string): Promise<void> {
    if (lists.value[projectId]) return;
    let pending = loading.get(projectId);
    if (!pending) {
      pending = load(projectId)
        .catch(() => undefined)
        .finally(() => loading.delete(projectId));
      loading.set(projectId, pending);
    }
    await pending;
  }

  async function loadAnomaly(projectId: string, id: string): Promise<AnomalyView> {
    const view = await ipc.recetteAnomaly(projectId, id);
    open.value[key(projectId, id)] = view;
    return view;
  }

  function put(projectId: string, view: AnomalyView): AnomalyView {
    open.value[key(projectId, view.anomaly.id)] = view;
    void load(projectId).catch(() => undefined);
    return view;
  }

  /** Après un changement fait ici : statut et commentaires partent vers le ticket (AN3). */
  function putAndSync(projectId: string, view: AnomalyView): AnomalyView {
    put(projectId, view);
    if (view.anomaly.ticket) void sync(projectId, view.anomaly.id).catch(() => undefined);
    return view;
  }

  // --- Outil du fabricant (6.4-f, AN3) -------------------------------------------------------

  async function loadTracker(projectId: string): Promise<TrackerView> {
    const view = await ipc.recetteTracker(projectId);
    trackers.value[projectId] = view;
    return view;
  }

  function trackerOf(projectId: string): TrackerView | null {
    return trackers.value[projectId] ?? null;
  }

  /** Nom de l'outil relié (« Jira »), s'il y en a un et que son jeton est là. */
  function trackerName(projectId: string): string | null {
    const t = trackers.value[projectId];
    if (!t?.config || t.token === "missing") return null;
    const kind = t.config.kind;
    return t.defaults.find((d) => d.kind === kind)?.label ?? kind;
  }

  async function openTracker(projectId: string): Promise<void> {
    await loadTracker(projectId);
    trackerDialog.value = projectId;
  }

  async function saveTracker(
    projectId: string,
    config: TrackerConfig,
    token: string | null,
  ): Promise<void> {
    trackers.value[projectId] = await ipc.recetteTrackerSave(projectId, config, token);
    trackerDialog.value = null;
    toasts.show(`Outil du fabricant relié : ${trackers.value[projectId].label}`);
  }

  async function unlinkTracker(projectId: string): Promise<void> {
    trackers.value[projectId] = await ipc.recetteTrackerUnlink(projectId);
    trackerDialog.value = null;
  }

  /** « Créer le ticket » (6.4-c) ou « Créer aussi dans … » (6.4-a). */
  async function createTicket(projectId: string, id: string): Promise<void> {
    syncing.value[key(projectId, id)] = true;
    try {
      put(projectId, await ipc.recetteAnomalyTicket(projectId, id));
    } finally {
      syncing.value[key(projectId, id)] = false;
    }
  }

  /** « Synchroniser » (6.4-c) : ce qui vient de l'outil, puis ce qui part d'Arnod. */
  async function sync(projectId: string, id: string): Promise<void> {
    const k = key(projectId, id);
    if (syncing.value[k]) return;
    syncing.value[k] = true;
    try {
      put(projectId, await ipc.recetteAnomalySync(projectId, id));
    } catch (caught) {
      toasts.show(caught instanceof IpcError ? caught.message : String(caught), {
        tone: "error",
        action: { label: "Réessayer", run: () => sync(projectId, id) },
      });
      await loadAnomaly(projectId, id).catch(() => undefined);
      throw caught;
    } finally {
      syncing.value[k] = false;
    }
  }

  async function openTicket(projectId: string, id: string): Promise<void> {
    await ipc.recetteAnomalyTicketOpen(projectId, id);
  }

  function isSyncing(projectId: string, id: string): boolean {
    return syncing.value[key(projectId, id)] === true;
  }

  /** Le rejeu écrit son issue à la fin du run : elle part ensuite vers le ticket. */
  async function afterReplay(projectId: string, id: string): Promise<void> {
    replaying.value = Object.fromEntries(
      Object.entries(replaying.value).filter(([k]) => k !== key(projectId, id)),
    );
    const view = await loadAnomaly(projectId, id);
    if (view.anomaly.ticket) await sync(projectId, id).catch(() => undefined);
  }

  async function refresh(projectId: string): Promise<void> {
    for (const [k, runId] of Object.entries(replaying.value)) {
      if (!k.startsWith(`${projectId}::`)) continue;
      const run = useWorkbenchStore().runs[projectId];
      if (run?.id === runId && run.finished) {
        void afterReplay(projectId, k.slice(projectId.length + 2)).catch(() => undefined);
      }
    }
    if (trackers.value[projectId]) await loadTracker(projectId).catch(() => undefined);
    if (lists.value[projectId]) await load(projectId).catch(() => undefined);
    await Promise.all(
      Object.keys(open.value)
        .filter((k) => k.startsWith(`${projectId}::`))
        .map((k) =>
          loadAnomaly(projectId, k.slice(projectId.length + 2)).catch(() => {
            open.value = Object.fromEntries(Object.entries(open.value).filter(([x]) => x !== k));
          }),
        ),
    );
  }

  // --- Onglets -------------------------------------------------------------------------------

  async function openList(
    projectId: string,
    version: string | null = null,
    environment: string | null = null,
    preview = false,
  ): Promise<void> {
    await windows.openSelection({ kind: "anomalies", projectId, version, environment }, preview);
  }

  async function openAnomaly(projectId: string, id: string, preview = false): Promise<void> {
    await windows.openSelection({ kind: "anomaly", projectId, id }, preview);
  }

  // --- Création (6.4-a, a bis) ---------------------------------------------------------------

  async function startCreate(projectId: string, path: string): Promise<void> {
    const proposal = await ipc.recetteAnomalyProposal(projectId, path);
    await loadTracker(projectId).catch(() => undefined);
    dialog.value = { projectId, path, proposal };
  }

  /** V9 lot C (3.6-b) : brouillon déjà prérempli (constat de sécurité), sans requête d'origine. */
  async function startCreateFrom(projectId: string, proposal: AnomalyProposal): Promise<void> {
    await loadTracker(projectId).catch(() => undefined);
    dialog.value = { projectId, path: "", proposal };
  }

  /** `place` : le produit et la version à créer avec l'anomalie, dans un projet sans version. */
  async function create(
    draft: AnomalyDraft,
    withTicket = false,
    place: NewAnomalyPlace | null = null,
  ): Promise<string> {
    const d = dialog.value;
    if (!d) return "";
    const id = await ipc.recetteAnomalyCreate(d.projectId, draft, place);
    dialog.value = null;
    await Promise.all([load(d.projectId), place ? useRecetteStore().load(d.projectId) : null]);
    const open = { label: "Ouvrir", run: () => openAnomaly(d.projectId, id) };
    if (withTicket) {
      try {
        await createTicket(d.projectId, id);
        const ticket = viewOf(d.projectId, id)?.anomaly.ticket;
        toasts.show(`Anomalie ${id} créée · ticket ${ticket?.key ?? ""}`, { action: open });
      } catch (caught) {
        const why = caught instanceof IpcError ? caught.message : String(caught);
        toasts.show(`Anomalie ${id} créée, mais pas son ticket : ${why}`, {
          tone: "error",
          action: open,
        });
      }
      return id;
    }
    toasts.show(`Anomalie ${id} créée`, { action: open });
    return id;
  }

  async function addTo(projectId: string, id: string, path: string): Promise<void> {
    put(projectId, await ipc.recetteAnomalyOccurrence(projectId, id, path));
    dialog.value = null;
    toasts.show(`Ajouté au suivi de ${id}`, {
      action: { label: "Ouvrir", run: () => openAnomaly(projectId, id) },
    });
  }

  // --- Suivi (6.4-c à e) ---------------------------------------------------------------------

  async function setStatus(
    projectId: string,
    id: string,
    status: AnomalyStatus,
    comment = "",
  ): Promise<void> {
    putAndSync(projectId, await ipc.recetteAnomalyStatus(projectId, id, { status, comment }));
  }

  async function comment(projectId: string, id: string, text: string): Promise<void> {
    putAndSync(projectId, await ipc.recetteAnomalyComment(projectId, id, text));
  }

  async function close(
    projectId: string,
    id: string,
    resolution: AnomalyResolution,
  ): Promise<void> {
    putAndSync(projectId, await ipc.recetteAnomalyClose(projectId, id, resolution));
    toasts.show(`${id} clôturée`);
  }

  async function showAttachment(projectId: string, id: string, name: string, title: string) {
    attachment.value = { title, text: await ipc.recetteAnomalyAttachment(projectId, id, name) };
  }

  /** « ▶ Rejouer le test » dans l'environnement de l'anomalie (R7) ; écrit par le cœur. */
  async function replay(projectId: string, id: string, confirmed = false): Promise<void> {
    const workbench = useWorkbenchStore();
    await workbench.saveAll();
    try {
      const run = await ipc.recetteAnomalyReplay(projectId, id, confirmed);
      replaying.value[key(projectId, id)] = run.id;
      workbench.follow(projectId, run);
      if (run.finished) await afterReplay(projectId, id);
    } catch (caught) {
      if (caught instanceof IpcError && caught.kind === "protectedEnvironment") {
        confirm.value = { projectId, id };
      } else throw caught;
    }
  }

  async function confirmReplay(): Promise<void> {
    const pending = confirm.value;
    confirm.value = null;
    if (pending) await replay(pending.projectId, pending.id, true);
  }

  /** Le rejeu de cette anomalie est-il en cours ? */
  function isReplaying(projectId: string, id: string): boolean {
    const runId = replaying.value[key(projectId, id)];
    if (!runId) return false;
    const run = useWorkbenchStore().runs[projectId];
    return run?.id === runId && !run.finished;
  }

  // --- Événements ----------------------------------------------------------------------------

  async function onProjectChange(change: ProjectChange): Promise<void> {
    if (change.scope !== "recette" && change.scope !== "tree") return;
    await refresh(change.projectId);
  }

  async function subscribe(): Promise<void> {
    if (subscribed) return;
    subscribed = true;
    await events.onProject((change) => {
      void onProjectChange(change).catch(() => undefined);
    });
  }

  return {
    lists,
    open,
    dialog,
    startCreateFrom,
    attachment,
    replaying,
    confirm,
    trackers,
    trackerDialog,
    viewOf,
    summaryOf,
    tabName,
    crumbs,
    openFor,
    load,
    ensure,
    loadAnomaly,
    openList,
    openAnomaly,
    startCreate,
    create,
    addTo,
    setStatus,
    comment,
    close,
    showAttachment,
    replay,
    confirmReplay,
    isReplaying,
    loadTracker,
    trackerOf,
    trackerName,
    openTracker,
    saveTracker,
    unlinkTracker,
    createTicket,
    sync,
    isSyncing,
    openTicket,
    subscribe,
  };
});
