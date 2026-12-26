<script setup lang="ts">
/**
 * Anomalies d'un projet (6.4-b, V7 lot E1), sous la barre commune : toutes, ou celles d'une version.
 * Les versions du produit avec leurs ouvertes et clôturées, puis deux choix, l'environnement et le
 * statut, et le tableau ; une ligne ouvre l'anomalie (6.4-c). L'outil du fabricant est sous « ⋯ ».
 */
import { computed, onMounted, ref, useId, watch } from "vue";

import BarFact from "@/components/ui/BarFact.vue";
import type { MenuItem } from "@/components/ui/menu";
import PageBar from "@/components/ui/PageBar.vue";
import SegmentedControl from "@/components/ui/SegmentedControl.vue";
import StateTag from "@/components/ui/StateTag.vue";
import { useGuard } from "@/composables/useGuard";
import { usePageCrumbs } from "@/composables/usePageCrumbs";
import {
  age,
  CYCLE,
  FILTERS,
  matches,
  openClosed,
  scoped,
  SEVERITY_LABELS,
  shortDate,
  STATUS_LABELS,
  STATUS_TONES,
  type AnomalyFilter,
} from "@/lib/anomalies";
import { useAnomaliesStore } from "@/stores/anomalies";

const props = defineProps<{
  projectId: string;
  version: string | null;
  environment: string | null;
}>();

const anomalies = useAnomaliesStore();
const guard = useGuard();
const pageCrumbs = usePageCrumbs();
const ids = { title: useId() };

const view = computed(() => anomalies.lists[props.projectId] ?? null);
const product = computed(() =>
  (view.value?.products ?? []).find((p) => p.versions.some((v) => v.id === props.version)),
);
const current = computed(() => product.value?.versions.find((v) => v.id === props.version));
/** Le produit de la version montrée, sinon tous les produits qui ont des anomalies. */
const products = computed(() => {
  if (product.value) return [product.value];
  const all = view.value?.products ?? [];
  return all.filter((p) => p.versions.some((v) => v.open + v.closed > 0));
});

// --- Choix du tableau ---------------------------------------------------------------------------

/** « Tous » : vide, un environnement a toujours un nom. */
const ALL = "";
const environment = ref(props.environment ?? ALL);
watch(
  () => props.environment,
  (chosen) => {
    environment.value = chosen ?? ALL;
  },
);
const filter = ref<AnomalyFilter>("open");

const ofVersion = computed(() => scoped(view.value?.anomalies ?? [], props.version, null));
const inScope = computed(() =>
  scoped(view.value?.anomalies ?? [], props.version, environment.value || null),
);
const rows = computed(() => inScope.value.filter((a) => matches(a, filter.value)));
const openCount = computed(() => inScope.value.filter((a) => matches(a, "open")).length);

/** Environnements et leurs ouvertes : ceux de la version, sinon de tout le projet. */
const environments = computed(() => {
  const names = current.value?.environments.map((e) => e.name) ?? view.value?.environments ?? [];
  const open = ofVersion.value.filter((a) => matches(a, "open"));
  return [
    { id: ALL, label: "Tous", count: open.length },
    ...names.map((name) => ({
      id: name,
      label: name,
      count: open.filter((a) => a.environment === name).length,
    })),
  ];
});
const filters = computed(() =>
  FILTERS.map((f) => ({
    ...f,
    count: f.id === "all" ? undefined : inScope.value.filter((a) => matches(a, f.id)).length,
  })),
);

onMounted(() => {
  guard(() => anomalies.load(props.projectId));
  void anomalies.loadTracker(props.projectId).catch(() => undefined);
});

// --- Barre --------------------------------------------------------------------------------------

const title = computed(() =>
  product.value && current.value ? `${product.value.name} ${current.value.number}` : "Anomalies",
);
const crumbs = computed(() =>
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

function showVersion(version: string): void {
  guard(() => anomalies.openList(props.projectId, version, null, true));
}

function openAnomaly(id: string): void {
  guard(() => anomalies.openAnomaly(props.projectId, id));
}
</script>

<template>
  <section class="page anl" :aria-labelledby="ids.title">
    <PageBar
      :title-id="ids.title"
      :title="title"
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
      </template>
    </PageBar>

    <div v-if="view" class="page__body">
      <section v-for="p in products" :key="p.id" class="anl__product">
        <h3 v-if="products.length > 1" class="page__part">{{ p.name }}</h3>
        <ul class="anl__versions" :aria-label="`Versions de ${p.name}`">
          <li v-for="v in p.versions" :key="v.id">
            <button
              type="button"
              class="page__card anl__version"
              :class="{ 'anl__version--on': v.id === version }"
              :aria-current="v.id === version ? 'true' : undefined"
              @click="showVersion(v.id)"
            >
              <span class="page__chip">{{ v.number }}</span>
              <span :class="{ anl__open: v.open > 0 }">{{ openClosed(v.open, v.closed) }}</span>
            </button>
          </li>
        </ul>
      </section>

      <template v-if="view.anomalies.length > 0">
        <SegmentedControl
          v-if="environments.length > 1"
          v-model="environment"
          class="anl__choice"
          label="Environnement"
          :options="environments"
        />
        <SegmentedControl
          v-model="filter"
          class="anl__choice"
          label="Statut des anomalies"
          :options="filters"
        />
      </template>

      <div v-if="rows.length > 0" class="page__card">
        <table class="page__table anl__table" aria-label="Anomalies">
          <thead>
            <tr>
              <th scope="col">ID</th>
              <th scope="col">Anomalie</th>
              <th scope="col">Test</th>
              <th scope="col">Le</th>
              <th scope="col">Gravité</th>
              <th scope="col">Statut</th>
              <th scope="col">Âge</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="a in rows" :key="a.id" class="anl__row" @click="openAnomaly(a.id)">
              <td>
                <button type="button" class="link anl__id" @click.stop="openAnomaly(a.id)">
                  {{ a.id }}
                </button>
              </td>
              <td>{{ a.title }}</td>
              <td class="anl__quiet">{{ a.test }}</td>
              <td class="anl__quiet anl__date">{{ shortDate(a.executedAt) }}</td>
              <td :class="`anl__severity--${a.severity}`">{{ SEVERITY_LABELS[a.severity] }}</td>
              <td><StateTag :label="STATUS_LABELS[a.status]" :tone="STATUS_TONES[a.status]" /></td>
              <td class="anl__quiet">{{ age(a.createdAt) }}</td>
            </tr>
          </tbody>
        </table>
      </div>
      <p v-else-if="view.anomalies.length > 0" class="page__muted">Aucune anomalie ici.</p>
      <p v-else class="page__muted">
        Aucune anomalie. Une anomalie se crée depuis une assertion en échec, par « Créer une
        anomalie ».
      </p>
      <p v-for="p in view.problems" :key="p" class="page__error" role="alert">{{ p }}</p>
    </div>
  </section>
</template>

<style scoped>
.anl__product {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
}

.anl__versions {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(13rem, 1fr));
  gap: 0.5rem;
  margin: 0;
  padding: 0;
  list-style: none;
}

.anl__version {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.25rem 0.375rem;
  width: 100%;
  min-height: var(--control-lg);
  padding: 0.25rem 0.75rem;
  text-align: left;
  color: var(--color-muted);
  cursor: pointer;
}

.anl__version:hover {
  border-color: var(--color-border-strong);
}

.anl__version--on {
  border-color: var(--color-accent);
  background-color: var(--color-accent-soft);
}

.anl__version:focus-visible {
  outline: 2px solid var(--color-focus);
  outline-offset: 1px;
}

.anl__open {
  color: var(--color-text);
}

.anl__choice {
  align-self: flex-start;
}

.anl__row {
  cursor: pointer;
}

.anl__row:hover {
  background-color: var(--tree-hover);
}

.anl__id,
.anl__date {
  font-family: var(--font-mono);
  white-space: nowrap;
}

.anl__quiet {
  color: var(--color-muted);
}

.anl__severity--blocking,
.anl__severity--major {
  color: var(--color-danger);
}
</style>
