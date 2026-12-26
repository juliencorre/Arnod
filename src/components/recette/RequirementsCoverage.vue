<script setup lang="ts">
/**
 * Couverture d'un produit dans une version métier (V7 lot B2, 6.2-d, EX4) : seules les exigences
 * en vigueur dans la version comptent (R3) ; couvertes, en échec, sans test, par type ; à traiter
 * en priorité (critiques ou hautes sans test, puis en échec) ; chaque exigence sur chaque
 * environnement. La version se choisit et s'exporte dans la page du référentiel (`RequirementsTab`).
 * Le cœur compte tout ; ici on n'affiche que des pourcentages.
 */
import { computed, useId, watch } from "vue";

import OutcomeBar from "@/components/ui/OutcomeBar.vue";
import { useGuard } from "@/composables/useGuard";
import { countLabel } from "@/lib/format";
import { CRITICALITY_LABELS, KIND_LABELS } from "@/lib/requirements";
import { useRequirementsStore } from "@/stores/requirements";
import { useWindowsStore } from "@/stores/windows";
import type { CoverageCell } from "@/types/ipc";

const props = defineProps<{
  projectId: string;
  product: string | null;
  version: string | null;
}>();

const requirements = useRequirementsStore();
const windows = useWindowsStore();
const guard = useGuard();
const ids = { types: useId(), priorities: useId(), matrix: useId() };

watch(
  () => [props.product, props.version] as const,
  ([product, version]) => {
    if (product === null || version === null) return;
    guard(() => requirements.loadCoverage(props.projectId, product, version));
  },
  { immediate: true },
);

const coverage = computed(() => {
  const c = requirements.coverage(props.projectId);
  return c && c.product === props.product && c.version === props.version ? c : null;
});

const CELL_MARKS: Record<CoverageCell, string> = {
  passed: "✓",
  failed: "✕",
  notRun: "○",
  noTest: "—",
};
const CELL_LABELS: Record<CoverageCell, string> = {
  passed: "réussie",
  failed: "en échec",
  notRun: "pas jouée",
  noTest: "sans test",
};

function percent(part: number, total: number): string {
  return total === 0 ? "—" : `${String(Math.round((part * 100) / total))} %`;
}

function openRequirement(id: string): void {
  guard(() => requirements.openRequirement(props.projectId, id));
}

function act(id: string, failedTest: string | null): void {
  if (failedTest !== null) {
    guard(() =>
      windows.openSelection({ kind: "test", projectId: props.projectId, path: failedTest }, false),
    );
  } else {
    guard(() => requirements.proposeTest(props.projectId, id));
  }
}
</script>

<template>
  <section class="cov" aria-label="Couverture">
    <p v-if="version === null" class="page__muted">
      Ajoutez un produit et ses versions : la couverture se lit pour une version métier.
    </p>
    <template v-else-if="coverage">
      <div class="cov__figures">
        <p class="page__card cov__figure">
          <strong>{{ percent(coverage.covered, coverage.inForce) }}</strong>
          couvertes
          <span class="cov__muted"
            >· {{ coverage.covered }} / {{ coverage.inForce }} en vigueur en
            {{ coverage.versionNumber }}</span
          >
        </p>
        <p class="page__card cov__figure">
          <strong>{{ percent(coverage.validated, coverage.inForce) }}</strong>
          validées
          <span class="cov__muted">· {{ coverage.validated }} / {{ coverage.inForce }}</span>
        </p>
        <p class="page__card cov__figure" :class="{ 'cov__figure--ko': coverage.failed > 0 }">
          <strong>{{ coverage.failed }}</strong> couverte{{ coverage.failed > 1 ? "s" : "" }} mais
          en échec
        </p>
        <p class="page__card cov__figure">
          <strong>{{ coverage.uncovered }}</strong> sans test<template
            v-if="coverage.criticalUncovered > 0"
            >, dont {{ coverage.criticalUncovered }} critique{{
              coverage.criticalUncovered > 1 ? "s" : ""
            }}</template
          >
        </p>
      </div>

      <div class="cov__pair">
        <section
          v-if="coverage.byType.length > 0"
          class="page__card cov__section"
          :aria-labelledby="ids.types"
        >
          <h3 :id="ids.types" class="page__part">Par type</h3>
          <ul class="cov__types">
            <li v-for="k in coverage.byType" :key="k.type" class="cov__type">
              <span class="cov__type-name">{{ KIND_LABELS[k.type] }}</span>
              <OutcomeBar
                :passed="k.covered - k.failed"
                :failed="k.failed"
                :total="k.total"
                :label="`${k.covered} sur ${countLabel(k.total, 'couverte', 'couvertes')}, ${k.failed} en échec`"
              />
              <span class="cov__mono">{{ k.covered }}/{{ k.total }}</span>
            </li>
          </ul>
          <p class="cov__legend">
            <span class="cov__key" /> couverte <span class="cov__key cov__key--ko" /> couverte, en
            échec <span class="cov__key cov__key--none" /> non couverte
          </p>
        </section>

        <section
          v-if="coverage.priorities.length > 0"
          class="page__card cov__section"
          :aria-labelledby="ids.priorities"
        >
          <h3 :id="ids.priorities" class="page__part">
            À traiter en priorité
            <span class="page__count">{{ coverage.priorities.length }}</span>
          </h3>
          <ul class="cov__list">
            <li v-for="r in coverage.priorities" :key="r.id" class="cov__item">
              <button type="button" class="link cov__mono" @click="openRequirement(r.id)">
                {{ r.id }}
              </button>
              <span class="cov__name">{{ r.title }}</span>
              <span class="cov__muted">{{ CRITICALITY_LABELS[r.criticality] }}</span>
              <button type="button" class="link" @click="act(r.id, r.failedTest)">
                {{ r.failedTest !== null ? "Voir l'échec" : "Créer un test" }}
              </button>
            </li>
          </ul>
        </section>
      </div>

      <!-- 6.2-d, 6.6-d : chaque exigence sur chaque environnement, ses anomalies ouvertes. -->
      <template v-if="coverage.rows.length > 0 && coverage.environments.length > 0">
        <h3 :id="ids.matrix" class="page__part">Par environnement</h3>
        <div class="page__card">
          <table class="page__table cov__matrix" :aria-labelledby="ids.matrix">
            <thead>
              <tr>
                <th scope="col">Exigence</th>
                <th v-for="e in coverage.environments" :key="e" scope="col" class="cov__env">
                  {{ e }}
                </th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="r in coverage.rows" :key="r.id">
                <th scope="row">
                  <span class="cov__req">
                    <button type="button" class="link cov__mono" @click="openRequirement(r.id)">
                      {{ r.id }}
                    </button>
                    <span>{{ r.title }}</span>
                    <span v-for="a in r.anomalies" :key="a" class="cov__anomaly">{{ a }}</span>
                  </span>
                </th>
                <td
                  v-for="(c, i) in r.cells"
                  :key="coverage.environments[i]"
                  class="cov__cell"
                  :class="`cov__cell--${c}`"
                  :title="CELL_LABELS[c]"
                >
                  <span aria-hidden="true">{{ CELL_MARKS[c] }}</span>
                  <span class="visually-hidden">{{ CELL_LABELS[c] }}</span>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </template>
    </template>
  </section>
</template>

<style scoped>
.cov {
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
}

.cov__muted,
.cov__legend {
  margin: 0;
  font-size: var(--text-small);
  color: var(--color-muted);
}

.cov__figures {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(12rem, 1fr));
  gap: 0.75rem;
}

.cov__figure {
  margin: 0;
  padding: 0.75rem 1rem;
}

.cov__figure strong {
  display: block;
  font-size: var(--text-title);
  font-weight: 600;
}

.cov__figure--ko strong {
  color: var(--color-danger);
}

.cov__pair {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 24rem), 1fr));
  gap: 0.75rem;
}

.cov__section {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
  padding: 0.75rem 1rem;
}

.cov__types,
.cov__list {
  display: flex;
  flex-direction: column;
  gap: 0.375rem;
  margin: 0;
  padding: 0;
  list-style: none;
}

.cov__type {
  display: grid;
  grid-template-columns: 7rem 1fr 3rem;
  align-items: center;
  gap: 0.75rem;
}

.cov__type .cov__mono {
  text-align: right;
}

.cov__legend {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.375rem;
}

.cov__key {
  display: inline-block;
  width: 0.625rem;
  height: 0.625rem;
  margin-left: 0.5rem;
  border-radius: var(--radius-sm);
  background-color: var(--color-success);
}

.cov__key:first-child {
  margin-left: 0;
}

.cov__key--ko {
  background-color: var(--color-danger);
}

.cov__key--none {
  background-color: var(--color-border);
}

.cov__item {
  display: flex;
  align-items: baseline;
  gap: 0.75rem;
}

.cov__item .link {
  flex: none;
}

.cov__name {
  flex: 1;
}

.cov__mono {
  font-family: var(--font-mono);
  font-size: var(--text-small);
}

.cov__req {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 0 0.5rem;
}

.cov__anomaly {
  font-family: var(--font-mono);
  font-size: var(--text-small);
  color: var(--color-danger);
}

.cov__matrix :is(.cov__env, .cov__cell) {
  width: 6rem;
  text-align: center;
}

.cov__cell--passed {
  color: var(--color-success);
}

.cov__cell--failed {
  color: var(--color-danger);
}

.cov__cell--notRun,
.cov__cell--noTest {
  color: var(--color-muted);
}
</style>
