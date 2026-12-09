<script setup lang="ts">
/**
 * Échecs de l'exécution retenue d'une version (6.7-d, TB4) : filtre par catégorie ou instables,
 * tableau des tests en échec avec leur historique dans la campagne, et le détail de la ligne
 * choisie : « Ouvrir le test », « Changer la catégorie » (gardée dans l'exécution), « Voir
 * ANO-… ».
 */
import { computed } from "vue";

import BaseButton from "@/components/ui/BaseButton.vue";
import BaseMenu from "@/components/ui/BaseMenu.vue";
import type { MenuItem } from "@/components/ui/menu";
import { useGuard } from "@/composables/useGuard";
import {
  CATEGORIES,
  CATEGORY_LABELS,
  dayTime,
  durationText,
  failureHeading,
  type FailureFilter,
  filterCounts,
  filterFailures,
  outcomeMark,
  OUTCOME_LABELS,
} from "@/lib/dashboard";
import { useAnomaliesStore } from "@/stores/anomalies";
import { useDashboardStore } from "@/stores/dashboard";
import { useWindowsStore } from "@/stores/windows";
import type { FailureCategory, FailureRow } from "@/types/ipc";

const props = defineProps<{ projectId: string }>();

const dashboard = useDashboardStore();
const anomalies = useAnomaliesStore();
const windows = useWindowsStore();
const guard = useGuard();
const view = computed(() => dashboard.versionOf(props.projectId));
const level = computed(() => {
  const l = dashboard.levelOf(props.projectId);
  return l.kind === "failures" ? l : null;
});
const filter = computed<FailureFilter>(() => level.value?.filter ?? "all");
const rows = computed(() => filterFailures(view.value?.failures ?? [], filter.value));
const counts = computed(() => filterCounts(view.value?.failures ?? []));
const selected = computed<FailureRow | null>(() => {
  const path = level.value?.selected ?? null;
  return rows.value.find((r) => r.path === path) ?? rows.value[0] ?? null;
});
/** Colonne d'historique : « E1 → E3 ». */
const range = computed(() => {
  const numbers = (view.value?.failures ?? []).flatMap((f) => f.history.map((h) => h.number));
  if (numbers.length === 0) return "Historique";
  return `E${String(Math.min(...numbers))} → E${String(Math.max(...numbers))}`;
});

const FILTERS: { id: FailureFilter; label: string }[] = [
  { id: "all", label: "Toutes" },
  ...CATEGORIES.map((c) => ({ id: c, label: CATEGORY_LABELS[c] })),
  { id: "flaky", label: "Instables" },
];

const categoryItems = computed<MenuItem[]>(() =>
  CATEGORIES.map((c) => ({
    id: c,
    label: CATEGORY_LABELS[c],
    radio: true,
    checked: selected.value?.category === c,
  })),
);

function choose(path: string): void {
  dashboard.setFailures(props.projectId, { selected: path });
}

function setFilter(id: FailureFilter): void {
  dashboard.setFailures(props.projectId, { filter: id, selected: null });
}

function setCategory(id: string): void {
  const row = selected.value;
  if (!row) return;
  guard(() => dashboard.setCategory(props.projectId, row.path, id as FailureCategory));
}

function openTest(row: FailureRow): void {
  guard(() => windows.openSelection({ kind: "test", projectId: props.projectId, path: row.path }));
}

/** Points de l'historique, du plus ancien au plus récent. */
function oldestFirst(row: FailureRow) {
  return [...row.history].reverse();
}
</script>

<template>
  <template v-if="view">
    <div class="fail__head">
      <h2 class="fail__title">Échecs · {{ view.failures.length }}</h2>
      <div class="fail__filters" role="group" aria-label="Filtrer les échecs">
        <button
          v-for="f in FILTERS"
          :key="f.id"
          type="button"
          class="fail__chip"
          :aria-pressed="filter === f.id"
          @click="setFilter(f.id)"
        >
          {{ f.label }}
          <span v-if="f.id !== 'all'" class="fail__chip-count">{{ counts[f.id] }}</span>
        </button>
      </div>
    </div>
    <p v-if="!view.execution" class="fail__muted">
      Aucune exécution terminée sur cet environnement.
    </p>
    <p v-else-if="rows.length === 0" class="fail__muted">Aucun échec dans ce filtre.</p>
    <div v-else class="fail__body">
      <table class="fail__table" aria-label="Tests en échec">
        <thead>
          <tr>
            <th scope="col">Test</th>
            <th scope="col">Catégorie</th>
            <th scope="col">{{ range }}</th>
          </tr>
        </thead>
        <tbody>
          <tr
            v-for="r in rows"
            :key="r.path"
            class="fail__row"
            :class="{ 'fail__row--selected': selected?.path === r.path }"
            :aria-selected="selected?.path === r.path"
            @click="choose(r.path)"
          >
            <th scope="row" class="fail__cell">
              <div class="fail__test">
                <button type="button" class="fail__name" @click.stop="choose(r.path)">
                  {{ r.name }}
                </button>
                <span v-if="r.anomaly" class="fail__id">{{ r.anomaly }}</span>
                <span class="fail__muted fail__cause">{{ r.cause }}</span>
              </div>
            </th>
            <td>
              {{ CATEGORY_LABELS[r.category] }}
              <span v-if="r.recategorized" class="fail__muted">· changée</span>
            </td>
            <td>
              <span class="fail__marks">
                <span
                  v-for="h in oldestFirst(r)"
                  :key="h.number"
                  class="fail__mark"
                  :class="`fail__mark--${h.outcome ?? 'none'}`"
                  :title="`E${h.number} : ${h.outcome ? OUTCOME_LABELS[h.outcome] : 'non joué'}`"
                >
                  {{ outcomeMark(h.outcome) }}
                </span>
              </span>
            </td>
          </tr>
        </tbody>
      </table>

      <aside v-if="selected" class="fail__detail" aria-labelledby="fail-detail-name">
        <p class="fail__eyebrow">{{ failureHeading(selected) }}</p>
        <h3 id="fail-detail-name" class="fail__detail-name">{{ selected.name }}</h3>
        <dl class="fail__facts">
          <div v-if="selected.step">
            <dt>Étape</dt>
            <dd>{{ selected.step }}</dd>
          </div>
          <div>
            <dt>Cause</dt>
            <dd>{{ selected.cause }}</dd>
          </div>
          <div v-if="selected.covers.length > 0">
            <dt>Couvre</dt>
            <dd>{{ selected.covers.join(" · ") }}</dd>
          </div>
          <div v-if="selected.endpoint">
            <dt>Endpoint</dt>
            <dd>{{ selected.endpoint }}</dd>
          </div>
        </dl>
        <h4 class="fail__eyebrow">Historique dans la campagne</h4>
        <ul class="fail__history">
          <li v-for="h in selected.history" :key="h.number">
            <span
              class="fail__mark"
              :class="`fail__mark--${h.outcome ?? 'none'}`"
              aria-hidden="true"
            >
              {{ outcomeMark(h.outcome) }}
            </span>
            <span class="fail__id">E{{ h.number }}</span>
            <span>{{ dayTime(h.started) }}</span>
            <span class="fail__muted">
              {{ h.outcome ? OUTCOME_LABELS[h.outcome] : "non joué" }} ·
              {{ durationText(h.durationMs) }}
            </span>
          </li>
        </ul>
        <div class="fail__actions">
          <BaseButton @click="openTest(selected)">Ouvrir le test</BaseButton>
          <BaseMenu
            :items="categoryItems"
            label="Changer la catégorie"
            align="end"
            @select="setCategory"
          >
            <template #trigger="{ attrs }">
              <button type="button" class="fail__menu" v-bind="attrs">
                Changer la catégorie <span aria-hidden="true">▾</span>
              </button>
            </template>
          </BaseMenu>
          <BaseButton
            v-if="selected.anomaly"
            variant="link"
            @click="guard(() => anomalies.openAnomaly(projectId, selected!.anomaly!))"
          >
            Voir {{ selected.anomaly }}
          </BaseButton>
        </div>
      </aside>
    </div>
  </template>
</template>

<style scoped>
.fail__head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 1rem;
}

.fail__title {
  margin: 0;
  font-size: var(--text-title);
  font-weight: 600;
}

.fail__filters {
  display: flex;
  flex-wrap: wrap;
  gap: 0.375rem;
}

.fail__chip {
  display: flex;
  align-items: center;
  gap: 0.375rem;
  min-height: var(--control-sm);
  padding: 0 0.625rem;
  border: 1px solid var(--color-border-control);
  border-radius: var(--radius-pill);
  font: inherit;
  font-size: var(--text-small);
  color: var(--color-text);
  background-color: var(--color-surface);
  cursor: pointer;
}

.fail__chip[aria-pressed="true"] {
  border-color: var(--color-accent);
  background-color: var(--color-accent-soft);
}

.fail__chip-count {
  color: var(--color-muted);
}

.fail__muted {
  margin: 0;
  font-size: var(--text-small);
  font-weight: 400;
  color: var(--color-muted);
}

.fail__body {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(16rem, 22rem);
  gap: 1rem;
  align-items: start;
}

.fail__table {
  width: 100%;
  border-collapse: collapse;
}

.fail__table th,
.fail__table td {
  padding: 0.375rem 0.5rem;
  border-bottom: 1px solid var(--color-border);
  text-align: left;
  vertical-align: top;
}

.fail__table thead th {
  font: 600 var(--text-caption) / 1.4 var(--font-mono);
  letter-spacing: 0.05em;
  text-transform: uppercase;
  color: var(--color-muted);
}

.fail__row {
  cursor: pointer;
}

.fail__row:hover {
  background: var(--tree-hover);
}

.fail__row--selected,
.fail__row--selected:hover {
  background-color: var(--color-accent-soft);
}

.fail__cell {
  font-weight: 400;
}

.fail__test {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 0.25rem 0.5rem;
  font-weight: 400;
}

.fail__name {
  min-height: 1.5rem;
  padding: 0;
  border: 0;
  font: inherit;
  font-weight: 600;
  color: var(--color-text);
  background: none;
  cursor: pointer;
}

.fail__cause {
  flex-basis: 100%;
}

.fail__id {
  font-family: var(--font-mono);
  font-size: var(--text-small);
}

.fail__marks {
  display: flex;
  gap: 2px;
}

.fail__mark {
  display: inline-grid;
  place-items: center;
  width: 1.25rem;
  height: 1.25rem;
  border-radius: var(--radius-sm);
  font-size: var(--text-caption);
  color: var(--color-muted);
  background-color: var(--color-chip);
}

.fail__mark--passed {
  color: var(--color-success);
  background-color: var(--color-success-soft);
}

.fail__mark--failed {
  color: var(--color-danger);
  background-color: var(--color-danger-soft);
}

.fail__detail {
  display: flex;
  flex-direction: column;
  gap: 0.625rem;
  padding: 0.75rem 1rem;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-lg);
  background-color: var(--color-surface);
}

.fail__eyebrow {
  margin: 0;
  font: 600 var(--text-caption) / 1.4 var(--font-mono);
  letter-spacing: 0.05em;
  text-transform: uppercase;
  color: var(--color-muted);
}

.fail__detail-name {
  margin: 0;
  font-size: var(--text-body-large);
  font-weight: 600;
}

.fail__facts {
  display: flex;
  flex-direction: column;
  gap: 0.25rem;
  margin: 0;
}

.fail__facts div {
  display: grid;
  grid-template-columns: 5rem 1fr;
  gap: 0.5rem;
}

.fail__facts dt {
  color: var(--color-muted);
}

.fail__facts dd {
  margin: 0;
  overflow-wrap: anywhere;
}

.fail__history {
  display: flex;
  flex-direction: column;
  gap: 0.25rem;
  margin: 0;
  padding: 0;
  list-style: none;
}

.fail__history li {
  display: flex;
  align-items: center;
  gap: 0.5rem;
}

.fail__actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.5rem;
}

.fail__menu {
  min-height: var(--control-md);
  padding: 0 0.75rem;
  border: 1px solid var(--color-border-control);
  border-radius: var(--radius-md);
  font: inherit;
  color: var(--color-text);
  background-color: var(--color-surface);
  cursor: pointer;
}

.fail__menu:hover,
.fail__menu[aria-expanded="true"] {
  background-color: var(--color-chip);
}

@media (width < 60rem) {
  .fail__body {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>
