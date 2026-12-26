import { defineStore } from "pinia";
import { computed, ref } from "vue";

import { useDrafts } from "@/composables/useDrafts";
import { IpcError, events, ipc } from "@/lib/ipc";
import { statusAction } from "@/lib/sync";
import { useCatalogStore } from "@/stores/catalog";
import { useNavigationStore } from "@/stores/navigation";
import { useToastStore } from "@/stores/toasts";
import { contentProject, useWindowsStore } from "@/stores/windows";
import type {
  MissingSecrets,
  SyncChoice,
  SyncConflicts,
  SyncLoginOptions,
  SyncView,
} from "@/types/ipc";

/** Vérification de ce qui arrive des collègues : toutes les 5 minutes (Q6). */
export const SYNC_CHECK_MS = 5 * 60 * 1000;

/**
 * Synchronisation d'un projet avec son équipe (`docs/plan-v2.md`, lots E et F, 7.1-a à 7.1-e).
 * Le cœur fait tout (Git, fusion, descriptions en clair) ; le store garde l'état de chaque
 * projet (diffusé par `arnod://synchro`), ouvre le panneau, le dialogue « Relier » et le
 * conflit, et vérifie au démarrage, toutes les 5 minutes et au retour sur la fenêtre.
 */
export const useSyncStore = defineStore("sync", () => {
  const catalog = useCatalogStore();
  const navigation = useNavigationStore();
  const windows = useWindowsStore();
  const toasts = useToastStore();

  const views = ref<Record<string, SyncView>>({});
  /** Panneau de synchronisation (7.1-b) ouvert pour ce projet. */
  const panel = ref<string | null>(null);
  /** Dialogue « Relier le projet » (7.1-a) ouvert pour ce projet. */
  const linking = ref<string | null>(null);
  /** Conflits de la récupération en attente (7.1-c). */
  const conflicts = ref<SyncConflicts | null>(null);
  /** Secrets à renseigner après une récupération (7.1-e). */
  const missing = ref<{ projectId: string; secrets: MissingSecrets[] } | null>(null);
  const loginOptions = ref<SyncLoginOptions>({ githubBrowser: false, gitlabBrowser: false });
  /** Opération en cours (récupérer, envoyer, relier) : les boutons attendent. */
  const busy = ref(false);
  /** Envoi interrompu par un conflit (7.1-c, S18) : « Valider et envoyer » le reprend. */
  const queued = ref<{ projectId: string; items: string[]; message: string } | null>(null);

  /** Projet de la barre d'état : celui de l'onglet actif, sinon le projet ouvert. */
  const projectId = computed<string | null>(() => {
    const content = windows.activeTab?.content;
    const candidates = [
      content ? contentProject(content) : null,
      navigation.view.kind === "project" ? navigation.view.projectId : null,
    ];
    return (
      candidates.find(
        (id): id is string =>
          typeof id === "string" &&
          !catalog.isInbox(id) &&
          catalog.projects.some((p) => p.id === id && p.status !== "missing"),
      ) ?? null
    );
  });
  const current = computed(() => (projectId.value ? (views.value[projectId.value] ?? null) : null));

  function keep(view: SyncView): void {
    views.value = { ...views.value, [view.projectId]: view };
  }

  async function refresh(id: string): Promise<SyncView | null> {
    try {
      const view = await ipc.syncStatus(id);
      keep(view);
      return view;
    } catch {
      return null;
    }
  }

  /** Lit une fois l'état d'un projet dont on ne sait encore rien. */
  async function know(id: string): Promise<void> {
    if (!(id in views.value)) await refresh(id);
  }

  /**
   * « Partager avec l'équipe… » vaut pour ce projet (docs/plan-meme-barre.md, MB7) : il n'est pas
   * relié, ou on ne le sait pas encore. Relier se fait dans la fenêtre principale ; « Non classés »
   * ne se partage pas.
   */
  function shareable(id: string): boolean {
    return windows.kind === "main" && !catalog.isInbox(id) && !views.value[id]?.remote;
  }

  /** « Partager avec l'équipe… » : relie le projet ; s'il l'était déjà, son panneau s'ouvre. */
  async function share(id: string): Promise<void> {
    await know(id);
    openPanel(id);
  }

  /** Vérifie ce qui arrive (sans rien écrire) ; un projet non relié n'est que relu. */
  async function check(id: string): Promise<void> {
    const known = views.value[id] ?? (await refresh(id));
    if (!known?.remote) return;
    try {
      keep(await ipc.syncCheck(id));
    } catch {
      // L'échec est gardé dans la vue (« vérification impossible »), sans notification.
    }
  }

  let timer: ReturnType<typeof setInterval> | null = null;
  let started = false;

  /** Abonnement et vérifications (au démarrage, toutes les 5 minutes, au retour, Q6). */
  async function start(): Promise<void> {
    if (started) return;
    started = true;
    await events.onSync((view) => {
      keep(view);
    });
    try {
      loginOptions.value = await ipc.syncLoginOptions();
    } catch {
      // Sans réponse, la connexion se fait par un jeton personnel.
    }
    const tick = () => {
      if (projectId.value) void check(projectId.value);
    };
    timer = setInterval(tick, SYNC_CHECK_MS);
    window.addEventListener("focus", tick);
  }

  function stop(): void {
    if (timer !== null) clearInterval(timer);
    timer = null;
  }

  function openPanel(id: string): void {
    const view = views.value[id];
    if (view?.conflicts) {
      void openConflicts(id);
      return;
    }
    if (!view?.remote) {
      linking.value = id;
      return;
    }
    panel.value = id;
    void check(id);
  }

  /**
   * Clic sur la barre d'état (S17) : des changements arrivent et rien n'attend d'être envoyé,
   * un clic récupère ; sinon le conflit ou le panneau. Ignoré pendant une opération.
   */
  async function statusClick(id: string): Promise<void> {
    const view = views.value[id];
    if (busy.value || !view) return;
    if (statusAction(view) === "pull") await pullPush(id, [], "", true, false);
    else openPanel(id);
  }

  /** Modifications qui attendent d'être envoyées après le conflit de ce projet (7.1-c). */
  function waiting(id: string): number {
    return queued.value?.projectId === id ? queued.value.items.length : 0;
  }

  async function link(
    id: string,
    url: string,
    branch: string,
    account: SyncView["account"],
  ): Promise<void> {
    busy.value = true;
    try {
      keep(await ipc.syncLink(id, url, branch, account));
      linking.value = null;
      toasts.show("✓ Projet relié et envoyé");
    } finally {
      busy.value = false;
    }
  }

  /**
   * Récupérer, récupérer puis envoyer, ou envoyer seulement (SY6). Les brouillons sont
   * enregistrés d'abord ; un brouillon non enregistré arrête tout (SY7). Un succès ferme le
   * panneau (S17) ; un envoi arrêté par un conflit est gardé pour « Valider et envoyer » (S18).
   */
  async function pullPush(
    id: string,
    items: string[],
    message: string,
    pull: boolean,
    push: boolean,
    done?: string,
  ): Promise<void> {
    const refusal = await useDrafts().saveAll();
    if (refusal !== null) {
      toasts.show(refusal, { tone: "error" });
      return;
    }
    busy.value = true;
    try {
      const view = await ipc.syncPullPush(id, items, message, pull, push);
      keep(view);
      if (view.conflicts > 0) {
        await stopOnConflict(id, items, message, push);
        return;
      }
      panel.value = null;
      if (push && queued.value?.projectId === id) queued.value = null;
      toasts.show(done ?? (push ? "✓ Modifications envoyées" : "✓ Modifications récupérées"));
      if (pull) await loadMissing(id);
    } catch (caught) {
      if (caught instanceof IpcError && caught.kind === "conflict") {
        await stopOnConflict(id, items, message, push);
        return;
      }
      throw caught;
    } finally {
      busy.value = false;
    }
  }

  async function stopOnConflict(
    id: string,
    items: string[],
    message: string,
    push: boolean,
  ): Promise<void> {
    panel.value = null;
    if (push && items.length > 0) queued.value = { projectId: id, items, message };
    await openConflicts(id);
  }

  async function openConflicts(id: string): Promise<void> {
    conflicts.value = await ipc.syncConflicts(id);
  }

  /**
   * « Valider la résolution », ou « Valider et envoyer » (`send`, S18) : la résolution écrite,
   * l'envoi arrêté par le conflit repart (récupérer d'abord, comme tout envoi).
   */
  async function resolve(
    choices: Record<string, Record<string, SyncChoice>>,
    send = false,
  ): Promise<void> {
    const id = conflicts.value?.projectId;
    if (!id) return;
    busy.value = true;
    let view: SyncView;
    try {
      view = await ipc.syncResolve(id, choices);
      keep(view);
      conflicts.value = null;
    } finally {
      busy.value = false;
    }
    const pending = queued.value?.projectId === id ? queued.value : null;
    if (send && pending) {
      await pullPush(
        id,
        pending.items,
        pending.message,
        true,
        true,
        "✓ Conflit résolu, modifications envoyées",
      );
      return;
    }
    // X5 : la notification propose la suite quand des modifications restent à envoyer.
    toasts.show(
      "✓ Conflit résolu",
      view.outgoing.length > 0
        ? {
            action: {
              label: "Envoyer",
              run: () => {
                openPanel(id);
              },
            },
          }
        : {},
    );
    await loadMissing(id);
  }

  async function abandon(): Promise<void> {
    const id = conflicts.value?.projectId;
    if (!id) return;
    keep(await ipc.syncAbandon(id));
    conflicts.value = null;
    if (queued.value?.projectId === id) queued.value = null;
    toasts.show("Récupération abandonnée : le projet est resté tel quel.");
  }

  /** Secrets manquants après une récupération (7.1-e, R15). */
  async function loadMissing(id: string): Promise<void> {
    try {
      const secrets = await ipc.syncMissingSecrets(id);
      missing.value = secrets.length > 0 ? { projectId: id, secrets } : null;
    } catch {
      missing.value = null;
    }
  }

  async function later(): Promise<void> {
    const shown = missing.value;
    missing.value = null;
    if (!shown) return;
    for (const entry of shown.secrets)
      await ipc.syncSecretsLater(shown.projectId, entry.environment, entry.names);
  }

  /** Auteur d'un changement reçu à la dernière récupération (pastille, CF4). */
  function receivedBy(id: string, path: string): string | null {
    return views.value[id]?.received[path] ?? null;
  }

  return {
    views,
    panel,
    linking,
    conflicts,
    missing,
    loginOptions,
    busy,
    queued,
    projectId,
    current,
    refresh,
    check,
    start,
    stop,
    openPanel,
    statusClick,
    know,
    shareable,
    share,
    waiting,
    link,
    pullPush,
    openConflicts,
    resolve,
    abandon,
    loadMissing,
    later,
    receivedBy,
  };
});
