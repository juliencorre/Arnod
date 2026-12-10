<script setup lang="ts">
/**
 * Couverture d'un produit dans une version métier (V7 lot B2, 6.2-d, EX4) : seules les exigences
 * en vigueur dans la version comptent (R3) ; couvertes, en échec, sans test, par type ; à traiter
 * en priorité (critiques ou hautes sans test, puis en échec) ; « Exporter la couverture » en CSV.
 * Le cœur compte tout ; ici on n'affiche que des pourcentages.
 */
import { computed, ref, useId, watch } from "vue";

import BaseButton from "@/components/ui/BaseButton.vue";
import { useGuard } from "@/composables/useGuard";
import { CRITICALITY_LABELS, KIND_LABELS } from "@/lib/requirements";
import { useRecetteStore } from "@/stores/recette";
import { useRequirementsStore } from "@/stores/requirements";
import { useWindowsStore } from "@/stores/windows";
import type { CoverageCell } from "@/types/ipc";

const props = defineProps<{ projectId: string; product: string | null }>();
const emit = defineEmits<{ "update:product": [string] }>();

const requirements = useRequirementsStore();
const recette = useRecetteStore();
const windows = useWindowsStore();
const guard = useGuard();
const ids = { product: useId(), version: useId() };

const products = computed(() => recette.products(props.projectId));
const productId = computed(() => props.product ?? products.value[0]?.id ?? null);
const versions = computed(
  () => products.value.find((p) => p.id === productId.value)?.versions ?? [],
);
const version = ref<string | null>(null);

watch(
  versions,
  (list) => {
    if (version.value === null || !list.some((v) => v.id === version.value)) {
      version.value = list.find((v) => v.state === "inProgress")?.id ?? list.at(-1)?.id ?? null;
    }
  },
  { immediate: true },
);

watch(
  () => [productId.value, version.value] as const,
  ([p, v]) => {
    if (p !== null && v !== null) guard(() => requirements.loadCoverage(props.projectId, p, v));
  },
  { immediate: true },
);

const coverage = computed(() => {
  const c = requirements.coverage(props.projectId);
  return c && c.product === productId.value && c.version === version.value ? c : null;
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

function bar(part: number, total: number): string {
  return total === 0 ? "0%" : `${String((part * 100) / total)}%`;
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

function exportCsv(): void {
  const c = coverage.value;
  if (c) guard(() => requirements.exportCoverage(props.projectId, c.product, c.version));
}
</script>

<template>
  <section class="cov" aria-label="Couverture">
    <div class="cov__bar">
      <label :for="ids.product" class="visually-hidden">Produit</label>
      <select
        :id="ids.product"
        :value="productId"
        @change="emit('update:product', ($event.target as HTMLSelectElement).value)"
      >
        <option v-for="p in products" :key="p.id" :value="p.id">{{ p.name }}</option>
      </select>
      <label :for="ids.version" class="cov__label">version métier</label>
      <select :id="ids.version" v-model="version">
        <option v-for="v in versions" :key="v.id" :value="v.id">{{ v.number }}</option>
      </select>
      <span class="cov__spacer" />
      <BaseButton :disabled="coverage === null" @click="exportCsv">
        Exporter la couverture
      </BaseButton>
    </div>

    <p v-if="products.length === 0" class="cov__muted">
      Ajoutez un produit et ses versions : la couverture se lit pour une version métier.
    </p>
    <template v-else-if="coverage">
      <div class="cov__figures">
        <p class="cov__figure">
          <strong>{{ percent(coverage.covered, coverage.inForce) }}</strong>
          couvertes
          <span class="cov__muted"
            >· {{ coverage.covered }} / {{ coverage.inForce }} en vigueur en
            {{ coverage.versionNumber }}</span
          >
        </p>
        <p class="cov__figure">
          <strong>{{ percent(coverage.validated, coverage.inForce) }}</strong>
          validées
          <span class="cov__muted">· {{ coverage.validated }} / {{ coverage.inForce }}</span>
        </p>
        <p class="cov__figure" :class="{ 'cov__figure--ko': coverage.failed > 0 }">
          <strong>{{ coverage.failed }}</strong> couvertes mais en échec
        </p>
        <p class="cov__figure">
          <strong>{{ coverage.uncovered }}</strong> sans test<template
            v-if="coverage.criticalUncovered > 0"
            >, dont {{ coverage.criticalUncovered }} critique{{
              coverage.criticalUncovered > 1 ? "s" : ""
            }}</template
          >
        </p>
      </div>

      <section v-if="coverage.byType.length > 0" class="cov__section" aria-labelledby="cov-types">
        <h3 id="cov-types" class="cov__title">Par type</h3>
        <ul class="cov__types">
          <li v-for="k in coverage.byType" :key="k.type" class="cov__type">
            <span class="cov__type-name">{{ KIND_LABELS[k.type] }}</span>
            <span
              class="cov__meter"
              role="img"
              :aria-label="`${k.covered} sur ${k.total} couvertes, ${k.failed} en échec`"
            >
              <span class="cov__fill" :style="{ width: bar(k.covered - k.failed, k.total) }" />
              <span class="cov__fill cov__fill--ko" :style="{ width: bar(k.failed, k.total) }" />
            </span>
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
        class="cov__section"
        aria-labelledby="cov-priorities"
      >
        <h3 id="cov-priorities" class="cov__title">À traiter en priorité</h3>
        <ul class="cov__list">
          <li v-for="r in coverage.priorities" :key="r.id" class="cov__item">
            <button type="button" class="cov__link cov__mono" @click="openRequirement(r.id)">
              {{ r.id }}
            </button>
            <span class="cov__name">{{ r.title }}</span>
            <span class="cov__muted">{{ CRITICALITY_LABELS[r.criticality] }}</span>
            <button type="button" class="cov__link" @click="act(r.id, r.failedTest)">
              {{ r.failedTest !== null ? "Voir l'échec" : "Créer un test" }}
            </button>
          </li>
        </ul>
      </section>

      <!-- 6.2-d, 6.6-d : chaque exigence sur chaque environnement, ses anomalies ouvertes. -->
      <section
        v-if="coverage.rows.length > 0 && coverage.environments.length > 0"
        class="cov__section"
        aria-labelledby="cov-matrix"
      >
        <h3 id="cov-matrix" class="cov__title">Par environnement</h3>
        <table class="cov__matrix">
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
              <th scope="row" class="cov__req">
                <button type="button" class="cov__link cov__mono" @click="openRequirement(r.id)">
                  {{ r.id }}
                </button>
                <span class="cov__name">{{ r.title }}</span>
                <span v-for="a in r.anomalies" :key="a" class="cov__anomaly">{{ a }}</span>
              </th>
              <td
                v-for="(c, i) in r.cells"
                :key="coverage.environments[i]"
                class="cov__cell"
                :class="`cov__cell--${c}`"
              >
                <span aria-hidden="true">{{ CELL_MARKS[c] }}</span>
                <span class="visually-hidden">{{ CELL_LABELS[c] }}</span>
              </td>
            </tr>
          </tbody>
        </table>
        <p class="cov__legend">✓ réussie · ✕ en échec · ○ pas jouée · — sans test</p>
      </section>

      <p class="cov__muted">
        Comptées : les exigences de {{ coverage.productName }} créées en
        {{ coverage.versionNumber }} ou avant, et sans fin avant {{ coverage.versionNumber }}.
        <template v-if="coverage.excluded.length > 0">
          {{ coverage.excluded.join(", ") }}
          {{ coverage.excluded.length > 1 ? "sont exclues" : "est exclue" }}.
        </template>
      </p>
    </template>
  </section>
</template>

<style scoped>
.cov__matrix {
  width: 100%;
  border-collapse: collapse;
}

.cov__matrix th,
.cov__matrix td {
  padding: 0.25rem 0.5rem;
  border-top: 1px solid var(--color-border);
  text-align: left;
}

.cov__matrix thead th {
  border-top: 0;
  font-size: var(--text-caption);
  font-weight: 600;
  text-transform: uppercase;
  color: var(--color-muted);
}

.cov__req {
  font-weight: 400;
}

.cov__req .cov__link {
  margin-right: 0.5rem;
}

.cov__anomaly {
  margin-left: 0.5rem;
  font-family: var(--font-mono);
  font-size: var(--text-small);
  color: var(--color-danger);
}

.cov__matrix .cov__env,
.cov__matrix .cov__cell {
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

.cov {
  display: flex;
  flex-direction: column;
  gap: 1rem;
}

.cov__bar {
  display: flex;
  align-items: center;
  gap: 0.5rem;
}

.cov__spacer {
  flex: 1;
}

.cov__label,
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
  padding: 0.75rem;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-md);
}

.cov__figure strong {
  display: block;
  font-size: var(--text-title);
  font-weight: 600;
}

.cov__figure--ko strong {
  color: var(--color-danger);
}

.cov__section {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
}

.cov__title {
  margin: 0;
  font-size: var(--text-body);
  font-weight: 600;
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
  grid-template-columns: 8rem 1fr 3rem;
  align-items: center;
  gap: 0.75rem;
}

.cov__meter {
  display: flex;
  height: 0.5rem;
  overflow: hidden;
  border-radius: var(--radius-sm);
  background-color: var(--color-border);
}

.cov__fill {
  background-color: var(--color-success);
}

.cov__fill--ko {
  background-color: var(--color-danger);
}

.cov__legend {
  display: flex;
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

.cov__name {
  flex: 1;
}

.cov__mono {
  font-family: var(--font-mono);
  font-size: var(--text-small);
}

.cov__link {
  min-height: 1.5rem;
  padding: 0;
  border: 0;
  background: none;
  font: inherit;
  color: var(--color-link);
  cursor: pointer;
}

.cov__link.cov__mono {
  font-family: var(--font-mono);
  font-size: var(--text-small);
}

.cov__link:hover {
  text-decoration: underline;
}

.cov__link:focus-visible {
  outline: 2px solid var(--color-focus);
  outline-offset: 1px;
}
</style>
