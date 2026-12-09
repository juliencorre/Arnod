<script setup lang="ts">
/**
 * Une version sur un environnement (6.5-b bis, TB3) : statut de l'exécution retenue, tendance
 * des exécutions de la campagne, catégories d'échec (R5), exigences par type, instables et
 * récurrents (R6), critères de sortie, contexte et anomalies ouvertes. Tout est calculé par le
 * cœur ; « Voir les échecs » ouvre 6.7-d.
 */
import { computed } from "vue";

import { useGuard } from "@/composables/useGuard";
import { SEVERITY_LABELS, STATUS_LABELS } from "@/lib/anomalies";
import {
  barHeight,
  CATEGORIES,
  CATEGORY_HINTS,
  CATEGORY_LABELS,
  criticalText,
  dayTime,
  failuresText,
  outcomeMark,
  OUTCOME_LABELS,
  STATE_LABELS,
} from "@/lib/dashboard";
import { CRITERION_LABELS, DECISION_LABELS, thresholdText, valueText } from "@/lib/decision";
import { KIND_LABELS } from "@/lib/requirements";
import { useAnomaliesStore } from "@/stores/anomalies";
import { useDashboardStore } from "@/stores/dashboard";
import type { FailureCategory } from "@/types/ipc";

const props = defineProps<{ projectId: string }>();

const dashboard = useDashboardStore();
const anomalies = useAnomaliesStore();
const guard = useGuard();
const view = computed(() => dashboard.versionOf(props.projectId));
const execution = computed(() => view.value?.execution ?? null);

/** Part réussie de l'exécution retenue, pour l'anneau. */
const rate = computed(() => {
  const e = execution.value;
  if (!e || e.total === 0) return null;
  return Math.round((e.passed / e.total) * 100);
});

/** Arcs de l'anneau (circonférence 100). */
const arcs = computed(() => {
  const e = execution.value;
  if (!e || e.total === 0) return [];
  const parts = [
    { id: "passed", value: e.passed },
    { id: "failed", value: e.failed },
    { id: "broken", value: e.broken },
    { id: "skipped", value: e.skipped },
  ];
  let offset = 0;
  return parts
    .filter((p) => p.value > 0)
    .map((p) => {
      const length = (p.value / e.total) * 100;
      const arc = { id: p.id, length, offset };
      offset += length;
      return arc;
    });
});

const failedCount = computed(() => (view.value?.categories ?? []).reduce((n, c) => n + c.count, 0));

function countOf(category: FailureCategory): number {
  return view.value?.categories.find((c) => c.category === category)?.count ?? 0;
}

const trendMax = computed(() => Math.max(1, ...(view.value?.trend ?? []).map((t) => t.total)));
const trendRange = computed(() => {
  const t = view.value?.trend ?? [];
  const first = t[0];
  const last = t.at(-1);
  if (!first || !last) return "";
  return first === last
    ? `sur E${String(first.number)}`
    : `sur E${String(first.number)}–E${String(last.number)}`;
});

const metCount = computed(() => view.value?.exit?.results.filter((r) => r.met).length ?? 0);
const allowedText = computed(() =>
  (view.value?.exit?.allowed ?? []).map((d) => DECISION_LABELS[d].toLowerCase()).join(" ou "),
);

const severities = computed(() => {
  const list = view.value?.anomalies ?? [];
  return (["blocking", "major", "minor"] as const)
    .map((s) => ({ s, n: list.filter((a) => a.severity === s).length }))
    .filter((x) => x.n > 0)
    .map((x) => `${String(x.n)} ${SEVERITY_LABELS[x.s].toLowerCase()}${x.n > 1 ? "s" : ""}`);
});

function chooseEnvironment(event: Event): void {
  const level = dashboard.levelOf(props.projectId);
  if (level.kind !== "version") return;
  const environment = (event.target as HTMLSelectElement).value;
  guard(() => dashboard.show(props.projectId, { ...level, environment }));
}

function showFailures(filter: "all" | FailureCategory | "flaky" = "all"): void {
  const level = dashboard.levelOf(props.projectId);
  if (level.kind !== "version") return;
  guard(() =>
    dashboard.show(props.projectId, { ...level, kind: "failures", filter, selected: null }),
  );
}
</script>

<template>
  <template v-if="view">
    <div class="ver__head">
      <h2 class="ver__title">
        {{ view.productName }} <span>{{ view.versionNumber }}</span>
      </h2>
      <span class="ver__state" :class="`ver__state--${view.state}`">
        {{ STATE_LABELS[view.state] }}
      </span>
      <label class="visually-hidden" for="dashboard-env">Environnement</label>
      <select
        v-if="view.environments.length > 0"
        id="dashboard-env"
        class="ver__env"
        :value="view.environment ?? ''"
        @change="chooseEnvironment"
      >
        <option v-for="env in view.environments" :key="env" :value="env">{{ env }}</option>
      </select>
    </div>

    <div class="ver__grid">
      <!-- Statut -->
      <section class="ver__card" aria-labelledby="ver-status">
        <h3 id="ver-status" class="ver__subtitle">Statut</h3>
        <p v-if="!execution" class="ver__muted">Aucune exécution terminée sur cet environnement.</p>
        <div v-else class="ver__status">
          <div class="ver__donut">
            <svg viewBox="0 0 42 42" aria-hidden="true">
              <circle class="ver__ring" cx="21" cy="21" r="15.915" />
              <circle
                v-for="a in arcs"
                :key="a.id"
                class="ver__arc"
                :class="`ver__arc--${a.id}`"
                cx="21"
                cy="21"
                r="15.915"
                :stroke-dasharray="`${a.length} ${100 - a.length}`"
                :stroke-dashoffset="25 - a.offset"
              />
            </svg>
            <div class="ver__donut-text">
              <strong>{{ rate }} %</strong>
              <span class="ver__muted">{{ execution.passed }} / {{ execution.total }}</span>
            </div>
          </div>
          <dl class="ver__legend">
            <div>
              <dt><span class="ver__key ver__key--passed" />Réussis</dt>
              <dd>{{ execution.passed }}</dd>
            </div>
            <div>
              <dt><span class="ver__key ver__key--failed" />En échec</dt>
              <dd>{{ execution.failed }}</dd>
            </div>
            <div>
              <dt><span class="ver__key ver__key--broken" />Cassés</dt>
              <dd>{{ execution.broken }}</dd>
            </div>
            <div>
              <dt><span class="ver__key ver__key--skipped" />Ignorés</dt>
              <dd>{{ execution.skipped }}</dd>
            </div>
          </dl>
        </div>
        <p v-if="execution" class="ver__muted">
          Exécution E{{ execution.number }} · {{ execution.campaign }} ·
          {{ dayTime(execution.started) }}
        </p>
        <button
          v-if="execution && view.failures.length > 0"
          type="button"
          class="ver__link"
          @click="showFailures()"
        >
          Voir les échecs ›
        </button>
      </section>

      <!-- Tendance -->
      <section class="ver__card" aria-labelledby="ver-trend">
        <h3 id="ver-trend" class="ver__subtitle">
          Tendance <span class="ver__muted">exécutions de la campagne</span>
        </h3>
        <p v-if="view.trend.length === 0" class="ver__muted">Pas encore d'exécution.</p>
        <ul v-else class="ver__bars">
          <li v-for="t in view.trend" :key="t.number" class="ver__bar-item">
            <span class="ver__bar-track" aria-hidden="true">
              <span class="ver__bar" :style="{ height: `${barHeight(t.passed, trendMax)}%` }" />
            </span>
            <span class="ver__bar-label">E{{ t.number }}</span>
            <span class="ver__muted">{{ t.passed }}/{{ t.total }}</span>
          </li>
        </ul>
      </section>

      <!-- Catégories d'échec -->
      <section class="ver__card" aria-labelledby="ver-categories">
        <h3 id="ver-categories" class="ver__subtitle">
          Catégories d'échec <span class="ver__muted">{{ failuresText(failedCount) }}</span>
        </h3>
        <ul class="ver__list">
          <li v-for="c in CATEGORIES" :key="c">
            <button type="button" class="ver__category" @click="showFailures(c)">
              <span class="ver__category-text">
                <strong>{{ CATEGORY_LABELS[c] }}</strong>
                <span class="ver__muted">{{ CATEGORY_HINTS[c] }}</span>
              </span>
              <span class="ver__count">{{ countOf(c) }}</span>
            </button>
          </li>
        </ul>
      </section>

      <!-- Exigences -->
      <section class="ver__card" aria-labelledby="ver-requirements">
        <h3 id="ver-requirements" class="ver__subtitle">
          Exigences <span class="ver__muted">{{ view.productName }} {{ view.versionNumber }}</span>
        </h3>
        <p v-if="!view.requirements" class="ver__muted">Aucune exigence en vigueur.</p>
        <template v-else>
          <ul class="ver__list">
            <li v-for="k in view.requirements.byType" :key="k.type" class="ver__kind">
              <span>{{ KIND_LABELS[k.type] }}</span>
              <span class="ver__meter" aria-hidden="true">
                <span
                  class="ver__meter-fill"
                  :style="{ width: `${barHeight(k.covered, k.total)}%` }"
                />
              </span>
              <span class="ver__muted">{{ k.covered }}/{{ k.total }}</span>
            </li>
          </ul>
          <p class="ver__muted">
            {{ view.requirements.covered }} / {{ view.requirements.inForce }} exigences couvertes ·
            {{ criticalText(view.requirements.criticalUncovered) }}
          </p>
        </template>
      </section>

      <!-- Instables et récurrents -->
      <section class="ver__card" aria-labelledby="ver-flaky">
        <h3 id="ver-flaky" class="ver__subtitle">
          Instables et récurrents <span class="ver__muted">{{ trendRange }}</span>
        </h3>
        <p v-if="view.flaky.length === 0" class="ver__muted">Aucun test instable.</p>
        <ul v-else class="ver__list">
          <li v-for="f in view.flaky" :key="f.path" class="ver__flaky">
            <span
              class="ver__marks"
              :aria-label="f.outcomes.map((o) => (o ? OUTCOME_LABELS[o] : 'non joué')).join(', ')"
            >
              <span
                v-for="(o, i) in f.outcomes"
                :key="i"
                class="ver__mark"
                :class="`ver__mark--${o ?? 'none'}`"
                aria-hidden="true"
              >
                {{ outcomeMark(o) }}
              </span>
            </span>
            <span class="ver__category-text">
              <strong>{{ f.name }}</strong>
              <span class="ver__muted">{{ f.text }}</span>
            </span>
          </li>
        </ul>
      </section>

      <!-- Critères de sortie -->
      <section v-if="view.exit" class="ver__card" aria-labelledby="ver-exit">
        <h3 id="ver-exit" class="ver__subtitle">
          Critères de sortie
          <span class="ver__muted">{{ metCount }} / {{ view.exit.results.length }}</span>
        </h3>
        <ul class="ver__list">
          <li v-for="r in view.exit.results" :key="r.kind" class="ver__criterion">
            <span
              class="ver__check"
              :class="r.met ? 'ver__check--ok' : 'ver__check--ko'"
              aria-hidden="true"
            >
              {{ r.met ? "✓" : "✕" }}
            </span>
            <span>
              {{ CRITERION_LABELS[r.kind] }} : {{ thresholdText(r.kind, r.threshold) }}
              <span class="visually-hidden">{{ r.met ? "atteint" : "non atteint" }}</span>
            </span>
            <span class="ver__muted">{{ valueText(r) }}</span>
          </li>
        </ul>
        <p v-if="allowedText" class="ver__muted">Décision possible : {{ allowedText }}</p>
      </section>

      <!-- Contexte -->
      <section class="ver__card" aria-labelledby="ver-context">
        <h3 id="ver-context" class="ver__subtitle">Contexte</h3>
        <dl class="ver__facts">
          <div>
            <dt>Produit</dt>
            <dd>{{ view.productName }} {{ view.versionNumber }}</dd>
          </div>
          <div v-if="view.context.contracts.length > 0">
            <dt>Contrats</dt>
            <dd>
              {{ view.context.contracts.map((c) => `${c.name} ${c.version}`.trim()).join(" · ") }}
            </dd>
          </div>
          <div>
            <dt>Outil</dt>
            <dd>{{ view.context.tool }}</dd>
          </div>
          <div v-if="view.context.by">
            <dt>Lancé par</dt>
            <dd>{{ view.context.by }}</dd>
          </div>
        </dl>
      </section>

      <!-- Anomalies ouvertes -->
      <section class="ver__card" aria-labelledby="ver-anomalies">
        <h3 id="ver-anomalies" class="ver__subtitle">
          Anomalies ouvertes
          <span class="ver__muted">
            {{ [String(view.anomalies.length), ...severities].join(" · ") }}
          </span>
        </h3>
        <ul v-if="view.anomalies.length > 0" class="ver__list">
          <li v-for="a in view.anomalies" :key="a.id">
            <button
              type="button"
              class="ver__anomaly"
              @click="guard(() => anomalies.openAnomaly(projectId, a.id))"
            >
              <span class="ver__id">{{ a.id }}</span>
              <span class="ver__severity" :class="`ver__severity--${a.severity}`">
                {{ SEVERITY_LABELS[a.severity] }}
              </span>
              <span class="ver__muted">{{ STATUS_LABELS[a.status] }}</span>
              <span class="ver__anomaly-title">{{ a.title }}</span>
            </button>
          </li>
        </ul>
        <button
          type="button"
          class="ver__link"
          @click="guard(() => anomalies.openList(projectId, view!.version, view!.environment))"
        >
          Voir les anomalies ›
        </button>
      </section>
    </div>
    <p v-for="p in view.problems" :key="p" class="ver__problem" role="alert">{{ p }}</p>
  </template>
</template>

<style scoped>
.ver__head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.75rem;
}

.ver__title {
  margin: 0;
  font-size: var(--text-title);
  font-weight: 600;
}

.ver__title span {
  font-family: var(--font-mono);
}

.ver__state {
  padding: 0.0625rem 0.5rem;
  border-radius: var(--radius-pill);
  font-size: var(--text-small);
  color: var(--color-muted);
  background-color: var(--color-chip);
}

.ver__state--inProgress {
  color: var(--color-text);
  background-color: var(--color-accent-soft);
}

.ver__state--validated,
.ver__state--delivered {
  color: var(--color-success);
  background-color: var(--color-success-soft);
}

.ver__env {
  min-height: var(--control-sm);
}

.ver__muted {
  margin: 0;
  font-size: var(--text-small);
  font-weight: 400;
  color: var(--color-muted);
}

.ver__grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(17rem, 1fr));
  gap: 0.75rem;
  align-items: start;
}

.ver__card {
  display: flex;
  flex-direction: column;
  gap: 0.625rem;
  padding: 0.75rem 1rem;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-lg);
  background-color: var(--color-surface);
}

.ver__subtitle {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 0.5rem;
  margin: 0;
  font-size: var(--text-body);
  font-weight: 600;
}

.ver__status {
  display: flex;
  align-items: center;
  gap: 1rem;
}

.ver__donut {
  position: relative;
  width: 6rem;
  height: 6rem;
}

.ver__donut svg {
  width: 100%;
  height: 100%;
}

.ver__ring,
.ver__arc {
  fill: none;
  stroke-width: 5;
}

.ver__ring {
  stroke: var(--color-chip);
}

.ver__arc--passed,
.ver__key--passed {
  stroke: var(--color-success);
  background-color: var(--color-success);
}

.ver__arc--failed,
.ver__key--failed {
  stroke: var(--color-danger);
  background-color: var(--color-danger);
}

.ver__arc--broken,
.ver__key--broken {
  stroke: var(--color-accent);
  background-color: var(--color-accent);
}

.ver__arc--skipped,
.ver__key--skipped {
  stroke: var(--color-subtle);
  background-color: var(--color-subtle);
}

.ver__donut-text {
  position: absolute;
  inset: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
}

.ver__donut-text strong {
  font-size: var(--text-title);
}

.ver__legend {
  display: flex;
  flex-direction: column;
  gap: 0.125rem;
  margin: 0;
}

.ver__legend div {
  display: flex;
  justify-content: space-between;
  gap: 1rem;
}

.ver__legend dt {
  display: flex;
  align-items: center;
  gap: 0.375rem;
}

.ver__legend dd {
  margin: 0;
  font-weight: 600;
}

.ver__key {
  width: 0.5rem;
  height: 0.5rem;
  border-radius: var(--radius-pill);
}

.ver__link {
  align-self: flex-start;
  min-height: 1.5rem;
  padding: 0;
  border: 0;
  font: inherit;
  color: var(--color-link);
  background: none;
  cursor: pointer;
}

.ver__link:hover {
  text-decoration: underline;
}

.ver__bars {
  display: flex;
  gap: 0.75rem;
  margin: 0;
  padding: 0;
  list-style: none;
}

.ver__bar-item {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 0.125rem;
}

.ver__bar-track {
  display: flex;
  align-items: flex-end;
  width: 1.75rem;
  height: 4.5rem;
  border-radius: var(--radius-sm);
  background-color: var(--color-chip);
}

.ver__bar {
  width: 100%;
  border-radius: var(--radius-sm);
  background-color: var(--color-success);
}

.ver__bar-label,
.ver__id {
  font-family: var(--font-mono);
  font-size: var(--text-small);
}

.ver__list {
  display: flex;
  flex-direction: column;
  gap: 0.25rem;
  margin: 0;
  padding: 0;
  list-style: none;
}

.ver__category,
.ver__anomaly {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  width: 100%;
  padding: 0.25rem 0.375rem;
  border: 0;
  border-radius: var(--radius-sm);
  font: inherit;
  color: var(--color-text);
  text-align: left;
  background: none;
  cursor: pointer;
}

.ver__category:hover,
.ver__anomaly:hover {
  background: var(--tree-hover);
}

.ver__category-text {
  display: flex;
  flex: 1;
  flex-direction: column;
  min-width: 0;
}

.ver__count {
  font-size: var(--text-title);
  font-weight: 600;
}

.ver__kind {
  display: grid;
  grid-template-columns: 7rem 1fr auto;
  align-items: center;
  gap: 0.5rem;
}

.ver__meter {
  height: 0.5rem;
  border-radius: var(--radius-pill);
  background-color: var(--color-chip);
  overflow: hidden;
}

.ver__meter-fill {
  display: block;
  height: 100%;
  background-color: var(--color-success);
}

.ver__flaky {
  display: flex;
  align-items: flex-start;
  gap: 0.5rem;
}

.ver__marks {
  display: flex;
  gap: 2px;
}

.ver__mark {
  display: grid;
  place-items: center;
  width: 1rem;
  height: 1rem;
  border-radius: var(--radius-sm);
  font-size: var(--text-caption);
  color: var(--color-muted);
  background-color: var(--color-chip);
}

.ver__mark--passed {
  color: var(--color-success);
  background-color: var(--color-success-soft);
}

.ver__mark--failed {
  color: var(--color-danger);
  background-color: var(--color-danger-soft);
}

.ver__criterion {
  display: grid;
  grid-template-columns: 1rem 1fr auto;
  gap: 0.5rem;
}

.ver__check--ok {
  color: var(--color-success);
}

.ver__check--ko {
  color: var(--color-danger);
}

.ver__facts {
  display: flex;
  flex-direction: column;
  gap: 0.25rem;
  margin: 0;
}

.ver__facts div {
  display: grid;
  grid-template-columns: 5.5rem 1fr;
  gap: 0.5rem;
}

.ver__facts dt {
  color: var(--color-muted);
}

.ver__facts dd {
  margin: 0;
}

.ver__severity {
  padding: 0 0.375rem;
  border-radius: var(--radius-pill);
  font-size: var(--text-small);
  color: var(--color-muted);
  background-color: var(--color-chip);
}

.ver__severity--blocking,
.ver__severity--major {
  color: var(--color-danger);
  background-color: var(--color-danger-soft);
}

.ver__anomaly-title {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.ver__problem {
  margin: 0;
  color: var(--color-danger);
}
</style>
