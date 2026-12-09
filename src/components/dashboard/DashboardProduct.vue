<script setup lang="ts">
/**
 * Un produit par version (6.7-b, TB2) : réussite, couverture des exigences et défauts produit de
 * chaque version (de la plus ancienne à la plus récente), puis le tableau des versions avec leur
 * état sur chaque environnement, dans l'ordre de la chaîne.
 */
import { computed } from "vue";

import { useGuard } from "@/composables/useGuard";
import { barHeight, ENV_LABELS, percentText, STATE_LABELS } from "@/lib/dashboard";
import { shortDate } from "@/lib/recette";
import { useDashboardStore } from "@/stores/dashboard";
import type { EnvOutcome, VersionRow } from "@/types/ipc";

const props = defineProps<{ projectId: string }>();

const dashboard = useDashboardStore();
const guard = useGuard();
const view = computed(() => dashboard.productOf(props.projectId));
/** Les graphes vont de la plus ancienne à la plus récente. */
const oldestFirst = computed(() => [...(view.value?.versions ?? [])].reverse());
const maxDefects = computed(() => Math.max(1, ...oldestFirst.value.map((v) => v.defects)));

type Chart = {
  id: string;
  title: string;
  hint: string;
  value: (v: VersionRow) => number | null;
  text: (v: VersionRow) => string;
  max: () => number;
};

const charts: Chart[] = [
  {
    id: "pass",
    title: "Réussite par version",
    hint: "dernière exécution, tous environnements",
    value: (v) => v.passRate,
    text: (v) => percentText(v.passRate),
    max: () => 100,
  },
  {
    id: "coverage",
    title: "Couverture des exigences",
    hint: "exigences en vigueur",
    value: (v) => v.coverage,
    text: (v) => percentText(v.coverage),
    max: () => 100,
  },
  {
    id: "defects",
    title: "Défauts produit trouvés",
    hint: "par version",
    value: (v) => v.defects,
    text: (v) => String(v.defects),
    max: () => maxDefects.value,
  },
];

const MARKS: Record<EnvOutcome, string> = { passed: "✓", failed: "✕", notRun: "○" };

function stateLine(v: VersionRow): string {
  if (v.state === "validated" || v.state === "delivered")
    return v.validated ? `le ${shortDate(v.validated)}` : "";
  return v.due ? `échéance ${shortDate(v.due)}` : "";
}

function openVersion(version: string): void {
  const product = view.value?.id;
  if (!product) return;
  guard(() =>
    dashboard.show(props.projectId, { kind: "version", product, version, environment: null }),
  );
}
</script>

<template>
  <template v-if="view">
    <div class="prod__head">
      <h2 class="prod__title">{{ view.name }}</h2>
      <span class="prod__muted">
        {{ view.versions.length }} versions métier · {{ view.requirements }} exigences en vigueur
      </span>
    </div>

    <div class="prod__charts">
      <figure
        v-for="c in charts"
        :key="c.id"
        class="prod__chart"
        :aria-labelledby="`prod-chart-${c.id}`"
      >
        <figcaption :id="`prod-chart-${c.id}`" class="prod__chart-title">
          {{ c.title }} <span class="prod__muted">{{ c.hint }}</span>
        </figcaption>
        <ul class="prod__bars">
          <li v-for="v in oldestFirst" :key="v.id" class="prod__bar-item">
            <span class="prod__bar-value">{{ c.text(v) }}</span>
            <span class="prod__bar-track" aria-hidden="true">
              <span
                class="prod__bar"
                :class="`prod__bar--${c.id}`"
                :style="{ height: `${barHeight(c.value(v) ?? 0, c.max())}%` }"
              />
            </span>
            <span class="prod__bar-label">{{ v.number }}</span>
          </li>
        </ul>
      </figure>
    </div>

    <table class="prod__table" :aria-label="`Versions de ${view.name}`">
      <thead>
        <tr>
          <th scope="col">Version</th>
          <th scope="col">État</th>
          <th scope="col">Environnements</th>
          <th scope="col" class="prod__num">Réussite</th>
          <th scope="col" class="prod__num">Couverture</th>
          <th scope="col" class="prod__num">Exigences</th>
          <th scope="col" class="prod__num">Critiques</th>
          <th scope="col"><span class="visually-hidden">Ouvrir</span></th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="v in view.versions" :key="v.id" class="prod__row" @click="openVersion(v.id)">
          <th scope="row" class="prod__version">
            <span class="prod__number">{{ v.number }}</span>
            <span v-if="v.label" class="prod__label">{{ v.label }}</span>
          </th>
          <td>
            <span class="prod__state" :class="`prod__state--${v.state}`">
              {{ STATE_LABELS[v.state] }}
            </span>
            <span class="prod__muted">{{ stateLine(v) }}</span>
          </td>
          <td>
            <ul class="prod__envs" :aria-label="`Environnements de ${v.number}`">
              <li
                v-for="e in v.environments"
                :key="e.environment"
                class="prod__env"
                :class="`prod__env--${e.outcome}`"
                :title="`${e.environment} : ${ENV_LABELS[e.outcome]}`"
              >
                <span aria-hidden="true">{{ MARKS[e.outcome] }}</span>
                <span class="visually-hidden"
                  >{{ e.environment }} : {{ ENV_LABELS[e.outcome] }}</span
                >
              </li>
            </ul>
          </td>
          <td class="prod__num">{{ percentText(v.passRate) }}</td>
          <td class="prod__num">{{ percentText(v.coverage) }}</td>
          <td class="prod__num">{{ v.requirements }}</td>
          <td class="prod__num" :class="{ prod__alert: v.criticalUncovered > 0 }">
            {{ v.criticalUncovered > 0 ? v.criticalUncovered : "—" }}
          </td>
          <td>
            <button
              type="button"
              class="prod__open"
              :aria-label="`Ouvrir ${view.name} ${v.number}`"
              @click.stop="openVersion(v.id)"
            >
              ›
            </button>
          </td>
        </tr>
      </tbody>
    </table>
    <p class="prod__muted">
      Environnements dans l'ordre de la chaîne : {{ view.environments.join(" · ") }} — ✓ validé · ✕
      en échec · ○ à lancer
    </p>
  </template>
</template>

<style scoped>
.prod__head {
  display: flex;
  align-items: baseline;
  gap: 0.75rem;
}

.prod__title {
  margin: 0;
  font-size: var(--text-title);
  font-weight: 600;
}

.prod__muted {
  margin: 0;
  font-weight: 400;
  font-size: var(--text-small);
  color: var(--color-muted);
}

.prod__charts {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 0.75rem;
}

.prod__chart {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
  margin: 0;
  padding: 0.75rem 1rem;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-lg);
  background-color: var(--color-surface);
}

.prod__chart-title {
  display: flex;
  flex-direction: column;
  font-weight: 600;
}

.prod__bars {
  display: flex;
  justify-content: space-around;
  gap: 0.5rem;
  margin: 0;
  padding: 0;
  list-style: none;
}

.prod__bar-item {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 0.25rem;
  font-size: var(--text-small);
}

.prod__bar-track {
  display: flex;
  align-items: flex-end;
  width: 1.75rem;
  height: 5rem;
  border-radius: var(--radius-sm);
  background-color: var(--color-chip);
}

.prod__bar {
  width: 100%;
  border-radius: var(--radius-sm);
  background-color: var(--color-success);
}

.prod__bar--coverage {
  background-color: var(--color-link);
}

.prod__bar--defects {
  background-color: var(--color-danger);
}

.prod__bar-label {
  font-family: var(--font-mono);
  color: var(--color-muted);
}

.prod__table {
  width: 100%;
  border-collapse: collapse;
}

.prod__table th,
.prod__table td {
  padding: 0.375rem 0.5rem;
  border-bottom: 1px solid var(--color-border);
  text-align: left;
  vertical-align: middle;
}

.prod__table thead th {
  font: 600 var(--text-caption) / 1.4 var(--font-mono);
  letter-spacing: 0.05em;
  text-transform: uppercase;
  color: var(--color-muted);
}

.prod__row {
  cursor: pointer;
}

.prod__row:hover {
  background: var(--tree-hover);
}

.prod__version {
  font-weight: 400;
}

.prod__label {
  margin-left: 0.5rem;
}

.prod__number {
  font-family: var(--font-mono);
  font-weight: 600;
}

.prod__table .prod__num {
  text-align: right;
}

.prod__alert {
  color: var(--color-danger);
}

.prod__state {
  margin-right: 0.375rem;
  padding: 0 0.5rem;
  border-radius: var(--radius-pill);
  font-size: var(--text-small);
  color: var(--color-muted);
  background-color: var(--color-chip);
}

.prod__state--inProgress {
  color: var(--color-text);
  background-color: var(--color-accent-soft);
}

.prod__state--validated,
.prod__state--delivered {
  color: var(--color-success);
  background-color: var(--color-success-soft);
}

.prod__envs {
  display: flex;
  gap: 0.25rem;
  margin: 0;
  padding: 0;
  list-style: none;
}

.prod__env {
  display: grid;
  place-items: center;
  width: 1.5rem;
  height: 1.5rem;
  border-radius: var(--radius-sm);
  font-size: var(--text-small);
  color: var(--color-muted);
  background-color: var(--color-chip);
}

.prod__env--passed {
  color: var(--color-success);
  background-color: var(--color-success-soft);
}

.prod__env--failed {
  color: var(--color-danger);
  background-color: var(--color-danger-soft);
}

.prod__open {
  width: 1.5rem;
  height: 1.5rem;
  padding: 0;
  border: 0;
  border-radius: var(--radius-sm);
  font: inherit;
  color: var(--color-muted);
  background: none;
  cursor: pointer;
}

.prod__open:hover {
  color: var(--color-text);
}

@media (width < 60rem) {
  .prod__charts {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>
