<script setup lang="ts">
/**
 * Anomalies d'un projet, toutes ou celles d'une version (V7 lot E1 ; docs/plan-recette-courte.md, RE9,
 * RE11, RE12) : une barre, une liste, un détail (6.4-b).
 * - À gauche, `AnomalyList` sous son filtre (6.4-b bis) : version, environnement, statut.
 * - À droite, l'anomalie choisie (`AnomalyTab`), avec sa propre action principale : « ▶ Rejouer le test »,
 *   puis « Clôturer… ».
 * L'outil du fabricant est sous « ⋯ ». Le cœur range et compte ; ici on ne fait que filtrer.
 */
import { computed, useId, useTemplateRef, watch } from "vue";

import AnomalyList from "@/components/anomalies/AnomalyList.vue";
import AnomalyTab from "@/components/anomalies/AnomalyTab.vue";
import BarFact from "@/components/ui/BarFact.vue";
import ListFilter from "@/components/ui/ListFilter.vue";
import type { MenuItem } from "@/components/ui/menu";
import type { PageCrumb } from "@/components/ui/pageBar";
import PageBar from "@/components/ui/PageBar.vue";
import { useGuard } from "@/composables/useGuard";
import { useNarrow } from "@/composables/useNarrow";
import { usePageCrumbs } from "@/composables/usePageCrumbs";
import { useShownRow } from "@/composables/useShownRow";
import { useShownSheet } from "@/composables/useShownSheet";
import { CYCLE, isOpen, STATUS_LABELS } from "@/lib/anomalies";
import {
  anomalyItems,
  chosenVersion,
  emptyLine,
  filterAnomalies,
  filterChange,
  filterCriteria,
  filterIn,
  filterMenu,
  ofVersion,
  versionChoices,
  withoutCriterion,
  type AnomalyFilter,
} from "@/lib/anomalyList";
import { useAnomaliesStore } from "@/stores/anomalies";
import type { ShownStep } from "@/types/ipc";

const props = defineProps<{
  tabId: string;
  projectId: string;
  /** `null` : toutes les versions. */
  version: string | null;
  /** Environnement d'où la liste a été ouverte ; le filtre en part. */
  environment: string | null;
  /** Ce que le cœur retient de la liste pour l'onglet. */
  step: ShownStep | null;
}>();

/** Largeur sous laquelle la liste passe au-dessus du détail. */
const NARROW_REM = 40;

const anomalies = useAnomaliesStore();
const guard = useGuard();
const pageCrumbs = usePageCrumbs();
const titleId = useId();
const root = useTemplateRef<HTMLElement>("root");
const list = useTemplateRef<InstanceType<typeof AnomalyList>>("list");
const narrow = useNarrow(() => root.value, NARROW_REM);

watch(
  () => props.projectId,
  (projectId) => {
    guard(() => anomalies.load(projectId));
    void anomalies.loadTracker(projectId).catch(() => undefined);
  },
  { immediate: true },
);

const view = computed(() => anomalies.lists[props.projectId] ?? null);
/** Toutes celles de la page, quels que soient les critères posés. */
const rows = computed(() => ofVersion(view.value?.anomalies ?? [], props.version));
/** « Boutique v3 » ; vide quand la page montre toutes les versions. */
const versionName = computed(() => {
  for (const { name, versions } of view.value?.products ?? []) {
    const found = versions.find((v) => v.id === props.version);
    if (found) return `${name} ${found.number}`;
  }
  return props.version ?? "";
});

// --- Barre --------------------------------------------------------------------------------------

const crumbs = computed<PageCrumb[]>(() =>
  props.version === null
    ? [pageCrumbs.ofProject(props.projectId)]
    : [
        pageCrumbs.ofPage(
          "Anomalies",
          { kind: "anomalies", projectId: props.projectId, version: null, environment: null },
          "Toutes les anomalies",
        ),
      ],
);
const openCount = computed(() => rows.value.filter((a) => isOpen(a.status)).length);
const openLine = computed(() => {
  const n = openCount.value;
  return n === 0 ? "aucune ouverte" : `${String(n)} ouverte${n > 1 ? "s" : ""}`;
});

/** « Jira · acme.atlassian.net · projet BOUT » une fois l'outil relié (6.4-f). */
const menu = computed<MenuItem[]>(() => {
  const name = anomalies.trackerName(props.projectId);
  const tracker = anomalies.trackerOf(props.projectId);
  return name && tracker
    ? [{ id: "tracker", label: "Outil du fabricant…", hint: `${name} · ${tracker.label}` }]
    : [{ id: "tracker", label: "Relier l'outil du fabricant…" }];
});
const cycle = CYCLE.map((s) => STATUS_LABELS[s]).join(" → ");

// --- Filtre (6.4-b bis) : il appartient à l'onglet ------------------------------------------------

const filter = computed<AnomalyFilter>(
  () =>
    anomalies.filters[props.tabId] ?? { environment: props.environment, status: "open" as const },
);

function setFilter(change: Partial<AnomalyFilter>): void {
  anomalies.filters[props.tabId] = { ...filter.value, ...change };
}

/** Une autre version est une autre page : les critères posés la suivent. */
function select(id: string): void {
  const version = chosenVersion(id);
  if (version === undefined) {
    setFilter(filterChange(id));
    return;
  }
  if (version === props.version) return;
  const its = ofVersion(view.value?.anomalies ?? [], version);
  guard(() => anomalies.openVersion(props.projectId, version, filterIn(its, filter.value)));
}

// --- Liste et détail (R6) -------------------------------------------------------------------------

const listed = computed(() => filterAnomalies(rows.value, filter.value));
const items = computed(() =>
  anomalyItems(
    listed.value,
    view.value && props.version === null ? versionChoices(view.value, null) : [],
  ),
);

const { shown, choose, keep } = useShownRow(() => ({
  tabId: props.tabId,
  given: props.step,
  ids: view.value === null ? null : rows.value.map((a) => a.id),
  listed: listed.value.map((a) => a.id),
}));
const sheet = useShownSheet({
  shown: () => shown.value,
  read: (id) =>
    anomalies.viewOf(props.projectId, id) ? null : anomalies.loadAnomaly(props.projectId, id),
  replaced: () => list.value?.focusShown(),
});
</script>

<template>
  <section ref="root" class="page anl" :aria-labelledby="titleId">
    <PageBar
      :title-id="titleId"
      :title="versionName || 'Anomalies'"
      :crumbs="crumbs"
      :menu="menu"
      menu-label="Actions sur les anomalies"
      help-label="Aide sur les anomalies"
      @menu="guard(() => anomalies.openTracker(projectId))"
    >
      <template v-if="view" #facts>
        <BarFact :tone="openCount > 0 ? 'ko' : 'muted'" :text="openLine" />
      </template>
      <template #help>
        <p>
          Une anomalie se crée depuis une assertion en échec, par « Créer une anomalie » : elle en
          reprend la version, l'environnement et la réponse reçue.
        </p>
        <p>Cycle : {{ cycle }}, ou Rejetée.</p>
        <p>La clôture passe par un rejeu réussi du test, dans le même environnement.</p>
        <p>Un commentaire écrit avant de changer le statut l'accompagne.</p>
      </template>
    </PageBar>

    <div v-if="view && view.anomalies.length === 0" class="page__body">
      <p v-for="p in view.problems" :key="p" class="page__error" role="alert">{{ p }}</p>
      <p class="page__muted">
        Aucune anomalie. Une anomalie se crée depuis une assertion en échec, par « Créer une
        anomalie ».
      </p>
    </div>

    <div v-else-if="view" class="page__split" :class="{ 'page__split--stacked': narrow }">
      <div class="page__list">
        <ListFilter
          label="Filtrer les anomalies"
          :items="filterMenu({ view, version, filter })"
          :criteria="filterCriteria(filter)"
          @select="select"
          @remove="setFilter(withoutCriterion($event))"
        />
        <p v-for="p in view.problems" :key="p" class="page__error" role="alert">{{ p }}</p>
        <p v-if="listed.length === 0" class="page__muted" role="status">
          {{ emptyLine(rows, filter, versionName) }}
        </p>
        <AnomalyList ref="list" :items="items" :shown="shown" @choose="choose" />
      </div>
      <div class="page__detail" @pointerdown.capture="keep" @focusin="keep">
        <AnomalyTab
          v-if="sheet !== null"
          :key="sheet"
          in-list
          :project-id="projectId"
          :anomaly-id="sheet"
        />
        <div v-else-if="shown === null" class="page__body">
          <p class="page__muted">Aucune anomalie sélectionnée.</p>
        </div>
      </div>
    </div>
  </section>
</template>
