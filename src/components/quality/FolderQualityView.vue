<script setup lang="ts">
/**
 * Notes des tests d'un dossier (docs/plan-v9.md, lot B, NQ2, 4.11-b) : chaque test avec sa note
 * et ce qu'il reste à reprendre, et la répartition de A à E. Un clic ouvre le test. La moyenne et
 * l'ordre sont au bout des onglets du dossier.
 */
import { computed, onMounted, useId, watch } from "vue";

import { useGuard } from "@/composables/useGuard";
import { GRADES, barShare, belowC, scoreText, sortedByScore } from "@/lib/quality";
import { useQualityStore } from "@/stores/quality";
import { useWindowsStore } from "@/stores/windows";
import { useWorkbenchStore } from "@/stores/workbench";

const props = defineProps<{
  projectId: string;
  path: string;
  /** La note la plus basse d'abord ; sinon l'ordre du dossier. */
  byScore: boolean;
}>();
const quality = useQualityStore();
const windows = useWindowsStore();
const workbench = useWorkbenchStore();
const guard = useGuard();
const chartId = useId();

const f = computed(() => quality.folderOf(props.projectId, props.path));
const rows = computed(() => {
  const tests = f.value?.tests ?? [];
  return props.byScore ? sortedByScore(tests) : tests;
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
  <div v-if="f && f.tests.length > 0" class="fq">
    <div class="page__card fq__list">
      <table class="page__table fq__table" aria-label="Note de chaque test">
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
            <th scope="row">
              <button type="button" class="fq__open" @click="open(t.path)">{{ t.name }}</button>
            </th>
            <td class="fq__grade">{{ t.grade }}</td>
            <td class="fq__muted fq__points">{{ scoreText(t.score) }}</td>
            <td class="fq__muted">{{ t.lost || "—" }}</td>
          </tr>
        </tbody>
      </table>
    </div>
    <figure class="page__card fq__chart" :aria-labelledby="chartId">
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
</template>

<style scoped>
.fq {
  display: flex;
  flex-wrap: wrap;
  gap: 1rem;
  align-items: flex-start;
}

/* La répartition à côté du tableau, ou dessous quand il n'a plus sa largeur utile. */
.fq__list {
  flex: 1000 1 24rem;
  min-width: 0;
}

.fq__chart {
  flex: 1 1 18rem;
  min-width: 0;
  margin: 0;
}

.fq__open {
  min-height: var(--control-xs);
  padding: 0;
  border: 0;
  border-radius: var(--radius-sm);
  color: var(--color-text);
  background: none;
  text-align: left;
  cursor: pointer;
}

.fq__open:hover {
  text-decoration: underline;
}

.fq__open:focus-visible {
  outline: 2px solid var(--color-focus);
  outline-offset: 2px;
}

.fq__muted {
  margin: 0;
  color: var(--color-muted);
}

.fq__label {
  display: flex;
  align-items: center;
  height: var(--control-lg);
  padding: 0 1rem;
  border-bottom: 1px solid var(--color-border);
  font-size: var(--text-small);
  font-weight: 600;
  color: var(--color-muted);
  background-color: var(--color-chip);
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
