<script setup lang="ts">
/**
 * Une anomalie (V7 lot E1), sous la barre commune : dans son onglet, le suivi à droite (6.4-c à e), ou à
 * droite de la liste, d'un seul tenant (`inList` ; docs/plan-recette-courte.md, RE11 ; 6.4-b).
 *
 * « Changer le statut ▾ » ne propose jamais « Clôturée » : la clôture passe par « ▶ Rejouer le
 * test » dans le même environnement (R7). Rejeu réussi : la fenêtre de clôture s'ouvre (6.4-d), et
 * « Clôturer… » reste l'action principale ; rejeu en échec : la page le dit et propose « Réouvrir en
 * correction » (6.4-e). Le ticket du fabricant est sous « ⋯ ».
 */
import { computed, ref, useId, useTemplateRef, watch } from "vue";

import AnomalyCloseDialog from "@/components/anomalies/AnomalyCloseDialog.vue";
import AnomalyFollowUp from "@/components/anomalies/AnomalyFollowUp.vue";
import AnomalySheet from "@/components/anomalies/AnomalySheet.vue";
import BaseButton from "@/components/ui/BaseButton.vue";
import type { MenuItem } from "@/components/ui/menu";
import MenuButton from "@/components/ui/MenuButton.vue";
import type { PageCrumb } from "@/components/ui/pageBar";
import PageBar from "@/components/ui/PageBar.vue";
import StateTag from "@/components/ui/StateTag.vue";
import { useGuard } from "@/composables/useGuard";
import { useNarrow } from "@/composables/useNarrow";
import { usePageCrumbs } from "@/composables/usePageCrumbs";
import { isOpen, nextStatuses, STATUS_LABELS, STATUS_TONES } from "@/lib/anomalies";
import { useAnomaliesStore } from "@/stores/anomalies";
import type { AnomalyStatus } from "@/types/ipc";

const props = defineProps<{
  projectId: string;
  anomalyId: string;
  /** À droite de la liste, qui dit déjà d'où elle vient et où en est chacune. */
  inList?: boolean;
}>();

/** Largeur sous laquelle le suivi passe sous l'anomalie. */
const NARROW_REM = 44;

const anomalies = useAnomaliesStore();
const guard = useGuard();
const pageCrumbs = usePageCrumbs();
const titleId = useId();
const root = useTemplateRef<HTMLElement>("root");
const narrow = useNarrow(() => root.value, NARROW_REM);

const view = computed(() => anomalies.viewOf(props.projectId, props.anomalyId));
const a = computed(() => view.value?.anomaly ?? null);
const loadError = ref<string | null>(null);

watch(
  () => [props.projectId, props.anomalyId] as const,
  ([projectId, id], _before, onCleanup) => {
    loadError.value = null;
    onCleanup(anomalies.hold(projectId, id));
    if (!anomalies.trackerOf(projectId))
      void anomalies.loadTracker(projectId).catch(() => undefined);
    // La liste ne montre une anomalie qu'une fois lue, sauf si elle n'a pas pu l'être.
    if (props.inList && view.value) return;
    anomalies.loadAnomaly(projectId, id).catch((error: unknown) => {
      loadError.value = error instanceof Error ? error.message : String(error);
    });
  },
  { immediate: true },
);

// --- Rejeu et clôture (R7) ----------------------------------------------------------------------

const replaying = computed(() => anomalies.isReplaying(props.projectId, props.anomalyId));
const canClose = computed(() => view.value?.canClose === true);
const closing = ref(false);
/** Rejeu lancé d'ici : sa réussite propose aussitôt la clôture. */
const replayed = ref(false);

function replay(): void {
  replayed.value = true;
  guard(() => anomalies.replay(props.projectId, props.anomalyId));
}

watch(
  () => (canClose.value ? a.value?.replay?.at : undefined),
  (at) => {
    closing.value = at !== undefined && replayed.value;
    if (at !== undefined) replayed.value = false;
  },
);

// --- Barre --------------------------------------------------------------------------------------

const crumbs = computed<PageCrumb[]>(() =>
  props.inList
    ? []
    : [
        pageCrumbs.ofPage("Anomalies", {
          kind: "anomalies",
          projectId: props.projectId,
          version: a.value?.version ?? null,
          environment: null,
        }),
      ],
);

const statusItems = computed<MenuItem[]>(() => {
  const status = a.value?.status;
  if (!status) return [];
  return nextStatuses(status).map((s) => ({
    id: s,
    label: s === "inProgress" && !isOpen(status) ? "Rouvrir en correction" : STATUS_LABELS[s],
  }));
});

/** Le commentaire en cours accompagne le statut. */
function setStatus(status: string): void {
  guard(() => anomalies.setStatus(props.projectId, props.anomalyId, status as AnomalyStatus));
}

/** Outil du fabricant relié (« Jira »), et le ticket de l'anomalie (6.4-c, lot E2). */
const tracker = computed(() => anomalies.trackerName(props.projectId));
const ticket = computed(() => a.value?.ticket ?? null);
const syncing = computed(() => anomalies.isSyncing(props.projectId, props.anomalyId));

const menu = computed<MenuItem[]>(() => [
  ...(props.inList ? [{ id: "tab", label: "Ouvrir dans un onglet" }] : []),
  ...(canClose.value
    ? [{ id: "replay", label: "Rejouer le test", disabled: replaying.value }]
    : []),
  ...(ticket.value
    ? [{ id: "ticket", label: `Ouvrir ${ticket.value.key}`, hint: "dans le navigateur" }]
    : []),
  ...(tracker.value
    ? [
        ticket.value
          ? { id: "sync", label: "Synchroniser", disabled: syncing.value }
          : {
              id: "create",
              label: `Créer le ticket dans ${tracker.value}`,
              disabled: syncing.value,
            },
      ]
    : []),
]);

function onMenu(item: string): void {
  const { projectId, anomalyId: id } = props;
  if (item === "tab") guard(() => anomalies.openAnomaly(projectId, id));
  else if (item === "replay") replay();
  else if (item === "ticket") guard(() => anomalies.openTicket(projectId, id));
  else if (item === "create") guard(() => anomalies.createTicket(projectId, id));
  // La notification de l'échec propose déjà « Réessayer ».
  else void anomalies.sync(projectId, id).catch(() => undefined);
}
</script>

<template>
  <section v-if="!view || !a" class="page ano" aria-label="Anomalie">
    <div class="page__body">
      <p v-if="loadError" class="page__error" role="alert">{{ loadError }}</p>
      <p v-else class="page__muted">Lecture de l'anomalie…</p>
    </div>
  </section>

  <section v-else ref="root" class="page ano" :aria-labelledby="titleId">
    <PageBar
      :heading="inList ? 'h3' : 'h2'"
      :title-id="titleId"
      :title="a.title"
      :code="anomalyId"
      :crumbs="crumbs"
      :menu="menu"
      :menu-label="`Actions sur ${anomalyId}`"
      help-label="Aide sur le suivi d'une anomalie"
      @menu="onMenu"
    >
      <!-- Dans un détail, le cycle dit déjà le statut, et le « ? » de la page explique la clôture. -->
      <template v-if="!inList" #facts>
        <StateTag :label="STATUS_LABELS[a.status]" :tone="STATUS_TONES[a.status]" />
      </template>
      <template #actions>
        <MenuButton label="Changer le statut" :items="statusItems" @select="setStatus" />
      </template>
      <template v-if="!inList" #help>
        <p>La clôture passe par un rejeu réussi du test, dans le même environnement.</p>
        <p>Un commentaire écrit avant de changer le statut l'accompagne.</p>
      </template>
      <template v-if="isOpen(a.status)" #main>
        <BaseButton v-if="canClose" variant="primary" @click="closing = true">Clôturer…</BaseButton>
        <BaseButton v-else variant="primary" :disabled="replaying" @click="replay">
          {{ replaying ? "Rejeu en cours…" : "▶ Rejouer le test" }}
        </BaseButton>
      </template>
    </PageBar>

    <div v-if="inList" class="page__body">
      <AnomalySheet
        :project-id="projectId"
        :view="view"
        level="h4"
        @reopen="setStatus('inProgress')"
      />
      <AnomalyFollowUp :project-id="projectId" :anomaly="a" level="h4" />
    </div>
    <div v-else class="page__split" :class="{ 'page__split--stacked': narrow }">
      <div class="page__body">
        <AnomalySheet
          :project-id="projectId"
          :view="view"
          level="h3"
          @reopen="setStatus('inProgress')"
        />
      </div>
      <AnomalyFollowUp class="page__side" :project-id="projectId" :anomaly="a" level="h3" />
    </div>

    <AnomalyCloseDialog
      v-if="canClose"
      :project-id="projectId"
      :open="closing"
      :view="view"
      @close="closing = false"
    />
  </section>
</template>
