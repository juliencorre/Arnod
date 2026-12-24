<script setup lang="ts">
/**
 * Échecs de l'exécution retenue d'une version (6.7-d, TB4) : filtre par catégorie ou instables,
 * tableau des tests en échec avec leur historique dans la campagne, et le détail de la ligne
 * choisie : « Ouvrir le test », « Changer la catégorie » (gardée dans l'exécution), « Voir
 * ANO-… ».
 */
import { computed, useTemplateRef } from "vue";

import BaseButton from "@/components/ui/BaseButton.vue";
import type { MenuItem } from "@/components/ui/menu";
import MenuButton from "@/components/ui/MenuButton.vue";
import SegmentedControl from "@/components/ui/SegmentedControl.vue";
import { useGuard } from "@/composables/useGuard";
import { useNarrow } from "@/composables/useNarrow";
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
const root = useTemplateRef<HTMLElement>("root");
/** Le détail d'un échec passe sous la liste. */
const narrow = useNarrow(() => root.value, 44);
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

const options = computed<{ id: FailureFilter; label: string; count: number }[]>(() => [
  { id: "all", label: "Tous", count: counts.value.all },
  ...CATEGORIES.map((c) => ({ id: c, label: CATEGORY_LABELS[c], count: counts.value[c] })),
  { id: "flaky", label: "Instables", count: counts.value.flaky },
]);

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
  <div v-if="view" ref="root" class="page__split fail" :class="{ 'page__split--stacked': narrow }">
    <div class="fail__list">
      <SegmentedControl
        v-if="view.failures.length > 0"
        :model-value="filter"
        class="fail__filters"
        label="Filtrer les échecs"
        :options="options"
        @update:model-value="setFilter"
      />
      <p v-if="!view.execution" class="page__muted">
        Aucune exécution terminée sur cet environnement.
      </p>
      <p v-else-if="rows.length === 0" class="page__muted">Aucun échec dans ce filtre.</p>
      <div v-else class="page__card">
        <table class="page__table" aria-label="Tests en échec">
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
              <th scope="row">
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
      </div>
    </div>

    <aside v-if="selected" class="page__side fail__detail" aria-labelledby="fail-detail-name">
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
      <h4 class="page__part">Historique dans la campagne</h4>
      <ul class="fail__history">
        <li v-for="h in selected.history" :key="h.number">
          <span class="fail__mark" :class="`fail__mark--${h.outcome ?? 'none'}`" aria-hidden="true">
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
        <MenuButton label="Changer la catégorie" :items="categoryItems" @select="setCategory" />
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

<style scoped>
.fail__list {
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: 0.75rem;
  min-width: 0;
  padding: 1rem 1.25rem;
  overflow: auto;
}

.fail__list > * {
  flex: none;
}

.fail__filters {
  align-self: flex-start;
}

.fail__muted {
  margin: 0;
  font-size: var(--text-small);
  font-weight: 400;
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

.fail__test {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 0.25rem 0.5rem;
  font-weight: 400;
}

.fail__name {
  min-height: var(--control-xs);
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

.fail__eyebrow {
  margin: 0;
  font-size: var(--text-small);
  font-weight: 600;
  line-height: 1.4;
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
</style>
