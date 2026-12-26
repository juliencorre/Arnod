<script setup lang="ts">
/**
 * Démarrage : vérifie d'abord que l'état se lit (lot G, `startup_status`), puis charge le
 * catalogue et l'état des fenêtres et affiche la fenêtre selon son rôle
 * (docs/plan-fenetres-zones.md) : principale (premier lancement ou dernier onglet ouvert, W2),
 * de contenu, ou barre latérale détachée. Une erreur bloquante s'explique avec ses issues
 * (0.3-b) ; réglée, le démarrage reprend. Tant que rien n'est prêt, un squelette de l'écran
 * attendu (0.3-a), visible seulement si la fenêtre, créée cachée, est montrée après 300 ms.
 * Chaque fenêtre suit les modifications faites dans les autres (F11).
 */
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from "vue";

import AppShell from "@/components/layout/AppShell.vue";
import FileDropLayer from "@/components/layout/FileDropLayer.vue";
import StartupProblemScreen from "@/components/startup/StartupProblemScreen.vue";
import StartupSkeleton from "@/components/startup/StartupSkeleton.vue";
import ToastHost from "@/components/ui/ToastHost.vue";
import ContentWindow from "@/components/windows/ContentWindow.vue";
import SidebarWindow from "@/components/windows/SidebarWindow.vue";
import { useDrafts } from "@/composables/useDrafts";
import { useSpringOpen } from "@/composables/useSpringOpen";
import { useStepTabs } from "@/composables/useStepTabs";
import { events, ipc } from "@/lib/ipc";
import { refuseValue } from "@/lib/valueDrag";
import { useCatalogStore } from "@/stores/catalog";
import { useContractsStore } from "@/stores/contracts";
import { useInterfaceStore } from "@/stores/interface";
import { useNavigationStore } from "@/stores/navigation";
import { useSelectionStore } from "@/stores/selection";
import { useStartupStore } from "@/stores/startup";
import { useToastStore } from "@/stores/toasts";
import { useMocksStore } from "@/stores/mocks";
import { useRecetteStore } from "@/stores/recette";
import { useAnomaliesStore } from "@/stores/anomalies";
import { useDashboardStore } from "@/stores/dashboard";
import { useQualityStore } from "@/stores/quality";
import { useReviewStore } from "@/stores/review";
import { useDecisionsStore } from "@/stores/decisions";
import { useCampaignsStore } from "@/stores/campaigns";
import { useRequirementsStore } from "@/stores/requirements";
import { useUpdatesStore } from "@/stores/updates";
import { useWindowsStore } from "@/stores/windows";
import { useWorkbenchStore } from "@/stores/workbench";

const catalog = useCatalogStore();
const navigation = useNavigationStore();
const startup = useStartupStore();
const toasts = useToastStore();
const windows = useWindowsStore();
const workbench = useWorkbenchStore();
const contracts = useContractsStore();
const selection = useSelectionStore();
const drafts = useDrafts();
useStepTabs();
useSpringOpen();
const ready = ref(false);
let booting = false;

/** Écran attendu par le squelette, connu une fois les fenêtres lues. */
const skeletonKind = computed(() => (windows.kind === "main" ? "main" : windows.kind));

/** « Ouverture de « Boutique »… » : le workspace rouvert, une fois le catalogue lu. */
const caption = computed(() => {
  const id = catalog.snapshot?.lastWorkspaceId;
  const name = id ? catalog.workspaceById(id)?.name : null;
  return name ? `Ouverture de « ${name} »…` : null;
});

async function boot(): Promise<void> {
  if (booting) return;
  booting = true;
  try {
    const warning = await catalog.load();
    await windows.load();
    await Promise.all([
      catalog.subscribe(),
      workbench.subscribe(),
      contracts.subscribe(),
      // V5 lot D : mocks en cours et journaux en direct.
      useMocksStore().subscribe(),
      useRecetteStore().subscribe(),
      useRequirementsStore().subscribe(),
      useCampaignsStore().subscribe(),
      useAnomaliesStore().subscribe(),
      useDecisionsStore().subscribe(),
      useDashboardStore().subscribe(),
      useQualityStore().subscribe(),
      useReviewStore().subscribe(),
      // Lot L : progression d'une mise à jour, annoncée par la fenêtre principale.
      useUpdatesStore().subscribe(windows.kind === "main"),
    ]);
    if (windows.kind !== "main") {
      // Fermeture d'une fenêtre détachée : enregistrer, puis se rattacher (Z6).
      // Un brouillon non enregistré garde la fenêtre ouverte et le dit (R6, IN3).
      await events.onClose(() => {
        void drafts.reattach();
      });
    }
    navigation.start();
    ready.value = true;
    if (warning) toasts.show(warning.message, { tone: "error" });
  } catch (error) {
    startup.unexpected(error instanceof Error ? error.message : String(error));
  } finally {
    booting = false;
  }
}

/** La fenêtre, créée cachée, apparaît une fois l'écran rendu : prêt, ou l'erreur. */
async function reveal(): Promise<void> {
  await nextTick();
  await startup.windowReady();
}

// Erreur réglée (réessai, état mis de côté) : le démarrage reprend.
watch(
  () => startup.blocked,
  (blocked, before) => {
    if (before && !blocked && !ready.value) void boot().then(reveal);
  },
);

/**
 * Sortie d'Arnod (fenêtre principale fermée, « Fichier › Quitter ») : chaque fenêtre enregistre
 * ses brouillons puis répond au cœur ; un brouillon non enregistré garde Arnod ouvert et le dit
 * (plan qualité, R6, IN3). Abonné avant le démarrage : un écran d'erreur répond aussi.
 */
async function answerQuit(): Promise<void> {
  let saved = false;
  try {
    saved = await drafts.saveAllOrSay();
  } catch (error) {
    toasts.showError(error);
  }
  await ipc.windowQuitReady(saved);
}

// Une valeur glissée depuis une réponse ne se dépose que là où elle sert.
onMounted(() => {
  document.addEventListener("dragover", refuseValue);
});
onBeforeUnmount(() => {
  document.removeEventListener("dragover", refuseValue);
});

onMounted(async () => {
  await events.onQuit(() => {
    void answerQuit();
  });
  // Version 1 (1.6-f) : thème, zoom et police du poste, avant le premier écran ; un échec
  // laisse l'apparence par défaut (raccourcis compris).
  await useInterfaceStore()
    .start()
    .catch(() => undefined);
  if (await startup.check()) await boot();
  await reveal();
  // Lot L (1.6-g) : une version plus récente s'annonce, si la vérification est due.
  if (ready.value && windows.kind === "main") void useUpdatesStore().checkAtStartup();
});
</script>

<template>
  <StartupProblemScreen v-if="startup.problem" />
  <template v-else-if="catalog.snapshot && ready">
    <ContentWindow v-if="windows.kind === 'content'" />
    <SidebarWindow v-else-if="windows.kind === 'sidebar'" />
    <AppShell v-else />
  </template>
  <StartupSkeleton v-else :kind="skeletonKind" :caption="caption" />
  <!-- Toujours là : un fichier déposé ne remplace jamais Arnod, même sur l'écran d'une erreur. -->
  <FileDropLayer />
  <ToastHost :raised="selection.count > 0" />
</template>
