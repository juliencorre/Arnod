<script setup lang="ts">
/**
 * Anomalies d'un projet (6.4-b, V7 lot E1) : par produit, version et environnement, repris de
 * l'exécution qui les a révélées. Les versions du produit avec leurs ouvertes et clôturées, les
 * environnements, puis le tableau filtré par statut ; une ligne ouvre l'anomalie (6.4-c).
 */
import { computed, onMounted, ref } from "vue";

import BaseButton from "@/components/ui/BaseButton.vue";
import { useGuard } from "@/composables/useGuard";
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
  type AnomalyFilter,
} from "@/lib/anomalies";
import { onTablistKeydown } from "@/lib/tablist";
import { useAnomaliesStore } from "@/stores/anomalies";

const props = defineProps<{
  projectId: string;
  version: string | null;
  environment: string | null;
}>();

const anomalies = useAnomaliesStore();
const guard = useGuard();
const filter = ref<AnomalyFilter>("open");
const view = computed(() => anomalies.lists[props.projectId] ?? null);
const crumbs = computed(() =>
  anomalies.crumbs({
    kind: "anomalies",
    projectId: props.projectId,
    version: props.version,
    environment: props.environment,
  }),
);
/** Le produit de la version montrée, sinon tous les produits qui ont des anomalies. */
const products = computed(() => {
  const all = view.value?.products ?? [];
  if (props.version === null) return all.filter((p) => p.versions.some((v) => v.open + v.closed));
  return all.filter((p) => p.versions.some((v) => v.id === props.version));
});
const current = computed(() =>
  (view.value?.products ?? []).flatMap((p) => p.versions).find((v) => v.id === props.version),
);
/** Environnements et leurs ouvertes : ceux de la version, sinon de tout le projet. */
const environments = computed(() => {
  if (current.value) return current.value.environments;
  const list = view.value?.anomalies ?? [];
  return (view.value?.environments ?? []).map((name) => ({
    name,
    open: list.filter((a) => a.environment === name && matches(a, "open")).length,
  }));
});
const inScope = computed(() =>
  scoped(view.value?.anomalies ?? [], props.version, props.environment),
);
const rows = computed(() => inScope.value.filter((a) => matches(a, filter.value)));
const counts = computed(() =>
  Object.fromEntries(
    FILTERS.map((f) => [f.id, inScope.value.filter((a) => matches(a, f.id)).length]),
  ),
);
const cycle = CYCLE.map((s) => STATUS_LABELS[s]).join(" → ");

onMounted(() => {
  guard(() => anomalies.load(props.projectId));
  void anomalies.loadTracker(props.projectId).catch(() => undefined);
});

/** « Jira · acme.atlassian.net · projet BOUT » une fois l'outil relié (6.4-f). */
const trackerLine = computed(() => {
  const name = anomalies.trackerName(props.projectId);
  const t = anomalies.trackerOf(props.projectId);
  return name && t ? `${name} · ${t.label}` : null;
});

function openTracker(): void {
  guard(() => anomalies.openTracker(props.projectId));
}

function showVersion(version: string): void {
  guard(() => anomalies.openList(props.projectId, version, null, true));
}

function showEnvironment(name: string): void {
  const env = props.environment === name ? null : name;
  guard(() => anomalies.openList(props.projectId, props.version, env, true));
}
</script>

<template>
  <div class="anl">
    <div class="anl__top">
      <p class="anl__crumbs">{{ crumbs.join(" / ") }}</p>
      <span class="anl__tracker">
        <span v-if="trackerLine" class="anl__muted">{{ trackerLine }}</span>
        <BaseButton @click="openTracker">
          {{ trackerLine ? "Outil du fabricant…" : "Relier l'outil du fabricant…" }}
        </BaseButton>
      </span>
    </div>
    <template v-if="view">
      <section v-for="p in products" :key="p.id" class="anl__product">
        <h2 class="anl__title">
          {{ p.name }} <span class="anl__muted">anomalies par version</span>
        </h2>
        <ul class="anl__versions" :aria-label="`Versions de ${p.name}`">
          <li v-for="v in p.versions" :key="v.id">
            <button
              type="button"
              class="anl__version"
              :class="{ 'anl__version--on': v.id === version }"
              :aria-current="v.id === version ? 'true' : undefined"
              @click="showVersion(v.id)"
            >
              <span class="anl__number">{{ v.number }}</span>
              <span class="anl__muted">{{ openClosed(v.open, v.closed) }}</span>
            </button>
          </li>
        </ul>
      </section>

      <ul v-if="environments.length > 0" class="anl__envs" aria-label="Environnements">
        <li v-for="e in environments" :key="e.name">
          <button
            type="button"
            class="anl__env"
            :class="{ 'anl__env--on': e.name === environment }"
            :aria-pressed="e.name === environment"
            @click="showEnvironment(e.name)"
          >
            {{ e.name }} · {{ e.open }}
          </button>
        </li>
      </ul>

      <div
        class="anl__filters"
        role="tablist"
        aria-label="Statut des anomalies"
        @keydown="onTablistKeydown"
      >
        <button
          v-for="f in FILTERS"
          :key="f.id"
          type="button"
          role="tab"
          class="anl__filter"
          :aria-selected="filter === f.id"
          :tabindex="filter === f.id ? 0 : -1"
          @click="filter = f.id"
        >
          {{ f.label }}
          <span v-if="f.id !== 'all'" class="anl__muted">{{ counts[f.id] }}</span>
        </button>
      </div>

      <table v-if="rows.length > 0" class="anl__table" aria-label="Anomalies">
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
          <tr
            v-for="a in rows"
            :key="a.id"
            class="anl__row"
            @click="guard(() => anomalies.openAnomaly(projectId, a.id))"
          >
            <td class="anl__id">
              <button
                type="button"
                class="anl__open"
                @click.stop="guard(() => anomalies.openAnomaly(projectId, a.id))"
              >
                {{ a.id }}
              </button>
            </td>
            <td>{{ a.title }}</td>
            <td class="anl__muted">{{ a.test }}</td>
            <td class="anl__muted anl__mono">{{ shortDate(a.executedAt) }}</td>
            <td :class="`anl__severity--${a.severity}`">{{ SEVERITY_LABELS[a.severity] }}</td>
            <td>
              <span class="anl__status" :class="`anl__status--${a.status}`">
                {{ STATUS_LABELS[a.status] }}
              </span>
            </td>
            <td class="anl__muted">{{ age(a.createdAt) }}</td>
          </tr>
        </tbody>
      </table>
      <p v-else class="anl__muted">
        Aucune anomalie ici. Une anomalie se crée depuis une assertion en échec, par « Créer une
        anomalie ».
      </p>
      <p class="anl__muted">Cycle : {{ cycle }} ou Rejetée</p>
      <p v-for="p in view.problems" :key="p" class="anl__problem" role="alert">{{ p }}</p>
    </template>
  </div>
</template>

<style scoped>
.anl {
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: 0.75rem;
  min-width: 0;
  padding: 1rem 1.25rem;
  overflow: auto;
}

.anl__top {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
}

.anl__tracker {
  display: inline-flex;
  align-items: center;
  gap: 0.75rem;
}

.anl__crumbs,
.anl__muted {
  margin: 0;
  font-size: var(--text-small);
  font-weight: 400;
  color: var(--color-muted);
}

.anl__product {
  display: flex;
  flex-direction: column;
  gap: 0.375rem;
}

.anl__title {
  display: flex;
  align-items: baseline;
  gap: 0.5rem;
  margin: 0;
  font-size: var(--text-title);
  font-weight: 600;
}

.anl__versions,
.anl__envs {
  display: flex;
  flex-wrap: wrap;
  gap: 0.375rem;
  margin: 0;
  padding: 0;
  list-style: none;
}

.anl__version,
.anl__env {
  display: flex;
  align-items: baseline;
  gap: 0.5rem;
  min-height: var(--control-sm);
  padding: 0 0.625rem;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-md);
  font: inherit;
  color: var(--color-text);
  background: none;
  cursor: pointer;
}

.anl__env {
  border-radius: var(--radius-pill);
  font-size: var(--text-small);
}

.anl__version--on,
.anl__env--on {
  border-color: var(--color-accent);
  background-color: var(--color-accent-soft);
}

.anl__number {
  font-weight: 600;
}

.anl__filters {
  display: flex;
  gap: 0.25rem;
  border-bottom: 1px solid var(--color-border);
}

.anl__filter {
  display: flex;
  align-items: baseline;
  gap: 0.375rem;
  min-height: var(--control-sm);
  padding: 0 0.625rem;
  border: 0;
  border-bottom: 2px solid transparent;
  font: inherit;
  color: var(--color-muted);
  background: none;
  cursor: pointer;
}

.anl__filter[aria-selected="true"] {
  border-bottom-color: var(--color-accent);
  color: var(--color-text);
}

.anl__version:focus-visible,
.anl__env:focus-visible,
.anl__filter:focus-visible,
.anl__open:focus-visible {
  outline: 2px solid var(--color-focus);
  outline-offset: -2px;
}

.anl__table {
  width: 100%;
  border-collapse: collapse;
}

.anl__table th {
  padding: 0.375rem 0.5rem;
  border-bottom: 1px solid var(--color-border);
  font: 600 var(--text-caption) / 1.4 var(--font-mono);
  letter-spacing: 0.05em;
  text-align: left;
  text-transform: uppercase;
  color: var(--color-muted);
}

.anl__table td {
  padding: 0.375rem 0.5rem;
  border-bottom: 1px solid var(--color-border);
}

.anl__row {
  cursor: pointer;
}

.anl__row:hover {
  background: var(--tree-hover);
}

.anl__open {
  min-height: 1.5rem;
  padding: 0;
  border: 0;
  font: inherit;
  font-family: var(--font-mono);
  color: var(--color-link);
  background: none;
  cursor: pointer;
}

.anl__mono {
  font-family: var(--font-mono);
}

.anl__severity--blocking,
.anl__severity--major {
  color: var(--color-danger);
}

.anl__status {
  padding: 0.0625rem 0.5rem;
  border-radius: var(--radius-pill);
  font-size: var(--text-small);
  white-space: nowrap;
  color: var(--color-muted);
  background-color: var(--color-chip);
}

.anl__status--created,
.anl__status--acknowledged {
  color: var(--color-danger);
  background-color: var(--color-danger-soft);
}

.anl__status--inProgress,
.anl__status--toVerify {
  color: var(--color-text);
  background-color: var(--color-accent-soft);
}

.anl__status--closed {
  color: var(--color-success);
  background-color: var(--color-success-soft);
}

.anl__problem {
  margin: 0;
  font-size: var(--text-small);
  color: var(--color-danger);
}
</style>
