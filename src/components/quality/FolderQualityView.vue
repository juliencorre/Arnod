<script setup lang="ts">
/**
 * Notes des tests d'un dossier (docs/plan-v9.md, lot B, NQ2, 4.11-b) : chaque test avec sa note
 * et ce qu'il reste à reprendre, la moyenne et la répartition de A à E. Un clic ouvre le test.
 */
import { computed, onMounted, ref, useId, watch } from "vue";

import BaseButton from "@/components/ui/BaseButton.vue";
import { useGuard } from "@/composables/useGuard";
import { GRADES, barShare, belowC, byScore, folderSummary, scoreText } from "@/lib/quality";
import { useQualityStore } from "@/stores/quality";
import { useWindowsStore } from "@/stores/windows";
import { useWorkbenchStore } from "@/stores/workbench";

const props = defineProps<{ projectId: string; path: string }>();
const quality = useQualityStore();
const windows = useWindowsStore();
const workbench = useWorkbenchStore();
const guard = useGuard();
const titleId = useId();
const chartId = useId();

/** « Trier par note » : la plus basse d'abord ; sinon l'ordre du dossier. */
const sorted = ref(false);

const f = computed(() => quality.folderOf(props.projectId, props.path));
const rows = computed(() => {
  const tests = f.value?.tests ?? [];
  return sorted.value ? byScore(tests) : tests;
});

function load(): void {
  guard(() => quality.loadFolder(props.projectId, props.path));
}
onMounted(load);
watch(() => [props.path, workbench.trees[props.projectId]] as const, load);

function open(path: string): void {
  guard(() => windows.openSelection({ kind: "test", projectId: props.projectId, path }));
}
</script>

<template>
  <section v-if="f" class="fq" :aria-labelledby="titleId">
    <div class="fq__head">
      <p :id="titleId" class="fq__summary">{{ folderSummary(f) }}</p>
      <span class="fq__spacer" />
      <BaseButton v-if="f.tests.length > 1" :aria-pressed="sorted" @click="sorted = !sorted">
        {{ sorted ? "Ordre du dossier" : "Trier par note" }}
      </BaseButton>
    </div>
    <div v-if="f.tests.length > 0" class="fq__body">
      <div class="fq__card">
        <table class="fq__table">
          <thead>
            <tr>
              <th scope="col">Tests</th>
              <th scope="col" class="fq__grade-col">Note</th>
              <th scope="col">Points</th>
              <th scope="col">À reprendre</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="t in rows" :key="t.path" class="fq__row">
              <th scope="row" class="fq__name">
                <button type="button" class="fq__open" @click="open(t.path)">{{ t.name }}</button>
              </th>
              <td class="fq__grade">{{ t.grade }}</td>
              <td class="fq__muted fq__points">{{ scoreText(t.score) }}</td>
              <td class="fq__muted">{{ t.lost || "—" }}</td>
            </tr>
          </tbody>
        </table>
      </div>
      <figure class="fq__card fq__chart" :aria-labelledby="chartId">
        <figcaption :id="chartId" class="fq__label">Répartition</figcaption>
        <ol class="fq__bars">
          <li v-for="(g, i) in GRADES" :key="g" class="fq__bar">
            <span
              class="fq__fill"
              :class="`fq__fill--${g}`"
              :style="{ height: `${String(Math.max(barShare(f, i) * 100, 2))}%` }"
              aria-hidden="true"
            />
            <span class="fq__bar-label"
              >{{ g }}<span class="visually-hidden"> : {{ f.distribution[i] ?? 0 }}</span></span
            >
          </li>
        </ol>
        <p v-if="belowC(f)" class="fq__muted fq__note">{{ belowC(f) }}</p>
      </figure>
    </div>
  </section>
</template>

<style scoped>
.fq {
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
  padding: 0.75rem 1.25rem 1rem;
}

.fq__head {
  display: flex;
  align-items: center;
  gap: 0.5rem;
}

.fq__summary,
.fq__muted {
  margin: 0;
  color: var(--color-muted);
}

.fq__spacer {
  flex: 1;
}

.fq__body {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 18rem;
  gap: 1rem;
  align-items: start;
}

.fq__card {
  margin: 0;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-lg);
  background-color: var(--color-surface);
  overflow: hidden;
}

.fq__table {
  width: 100%;
  border-collapse: collapse;
}

.fq__table thead th,
.fq__label {
  height: var(--control-lg);
  padding: 0 1rem;
  font-size: var(--text-caption);
  font-weight: 600;
  letter-spacing: 0.04em;
  text-align: left;
  text-transform: uppercase;
  color: var(--color-muted);
  background-color: var(--color-chip);
  border-bottom: 1px solid var(--color-border);
}

.fq__label {
  display: flex;
  align-items: center;
}

.fq__row td,
.fq__row th {
  height: 2.5rem;
  padding: 0 1rem;
  text-align: left;
  border-top: 1px solid var(--color-border);
}

.fq__name {
  font-weight: 400;
}

.fq__open {
  padding: 0;
  border: 0;
  background: none;
  color: var(--color-text);
  font: inherit;
  text-align: left;
  cursor: pointer;
}

.fq__open:hover {
  text-decoration: underline;
}

.fq__grade {
  font-weight: 600;
}

.fq__points {
  white-space: nowrap;
}

.fq__grade-col {
  width: 4rem;
}

.fq__bars {
  display: grid;
  grid-template-columns: repeat(5, 1fr);
  gap: 0.5rem;
  height: 7rem;
  margin: 0;
  padding: 1rem 1rem 0;
  list-style: none;
}

.fq__bar {
  display: flex;
  flex-direction: column;
  justify-content: flex-end;
  align-items: stretch;
  gap: 0.25rem;
  min-height: 0;
}

.fq__fill {
  border-radius: var(--radius-sm) var(--radius-sm) 0 0;
}

.fq__fill--A {
  background-color: var(--color-success);
}

.fq__fill--B {
  background-color: var(--color-ws-green);
}

.fq__fill--C {
  background-color: var(--color-ws-yellow);
}

.fq__fill--D {
  background-color: var(--color-ws-orange);
}

.fq__fill--E {
  background-color: var(--color-danger);
}

.fq__bar-label {
  font-size: var(--text-small);
  text-align: center;
  color: var(--color-muted);
}

.fq__note {
  padding: 0.75rem 1rem 1rem;
}
</style>
