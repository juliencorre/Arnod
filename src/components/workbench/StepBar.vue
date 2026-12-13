<script setup lang="ts">
/**
 * Barre d'une étape (maquette 4.1-b, docs/plan-mvp-e-tests-etapes.md, NT2), fondue dans la ligne
 * de titre de l'éditeur (étude des parcours, X1 et § 12, écrans 4.2-b bis et 5.1-h) :
 * « TEST Créer puis lire un client | ‹ 2/3 › », suivie du titre de l'étape. Le test s'ouvre d'un
 * clic ; ‹ et › passent à l'étape précédente ou suivante. Rien pour une requête hors d'un test.
 * L'arborescence vient du cœur (`TreeNode.test`) ; « Ajouter une étape » est dans le menu ⋯.
 * Une seule numérotation (4.2-a) : « 3/4 » est le numéro de l'étape dans le schéma du test et
 * son nombre d'étapes, toutes natures comprises (`TreeNode.step`, `steps`), comme l'onglet du test ;
 * ‹ et › vont d'une requête à l'autre.
 * `compact` (éditeur étroit, Q13) : « TEST » seul, le nom du test reste dans l'infobulle et le
 * nom accessible.
 */
import { computed } from "vue";

import { testOf } from "@/lib/tree";
import { useWorkbenchStore } from "@/stores/workbench";
import type { TreeNode } from "@/types/ipc";

const props = withDefaults(defineProps<{ projectId: string; path: string; compact?: boolean }>(), {
  compact: false,
});

const workbench = useWorkbenchStore();

/** Dossier de la requête, s'il est un test. */
const test = computed(() => testOf(workbench.trees[props.projectId]?.nodes ?? [], props.path));

const steps = computed(() =>
  (test.value?.children ?? []).filter(
    (node): node is Extract<TreeNode, { kind: "request" }> => node.kind === "request",
  ),
);
const current = computed(() => steps.value.findIndex((s) => s.path === props.path));
const previous = computed(() => steps.value[current.value - 1] ?? null);
const next = computed(() => (current.value < 0 ? null : (steps.value[current.value + 1] ?? null)));
/** Numéro de l'étape et nombre d'étapes du schéma ; à défaut, la place parmi les requêtes. */
const number = computed(() => steps.value[current.value]?.step ?? current.value + 1);
const total = computed(() => Math.max(test.value?.steps ?? 0, steps.value.length));

function open(step: { path: string } | null): void {
  if (step) void workbench.openRequest(props.projectId, step.path);
}
</script>

<template>
  <nav v-if="test" class="steps" :aria-label="`Étapes du test ${test.name}`">
    <button
      type="button"
      class="steps__test"
      :aria-label="`Ouvrir le test ${test.name}`"
      :title="`Ouvrir le test « ${test.name} »`"
      @click="workbench.openTest(projectId, test.path)"
    >
      <span class="steps__badge" aria-hidden="true">TEST</span>
      <span v-if="!compact" class="steps__name">{{ test.name }}</span>
    </button>
    <span v-if="!compact" class="steps__sep" aria-hidden="true" />
    <button
      type="button"
      class="steps__arrow"
      :disabled="previous === null"
      :aria-label="previous ? `Étape précédente : ${previous.name}` : 'Étape précédente'"
      :title="previous ? `Étape précédente : ${previous.name}` : undefined"
      @click="open(previous)"
    >
      <svg width="14" height="14" viewBox="0 0 16 16" aria-hidden="true">
        <path d="m10 3.5-4.5 4.5 4.5 4.5" />
      </svg>
    </button>
    <span v-if="current >= 0" class="steps__count" aria-current="step">
      <span aria-hidden="true">{{ number }}/{{ total }}</span>
      <span class="visually-hidden">Étape {{ number }} sur {{ total }}</span>
    </span>
    <button
      type="button"
      class="steps__arrow"
      :disabled="next === null"
      :aria-label="next ? `Étape suivante : ${next.name}` : 'Étape suivante'"
      :title="next ? `Étape suivante : ${next.name}` : undefined"
      @click="open(next)"
    >
      <svg width="14" height="14" viewBox="0 0 16 16" aria-hidden="true">
        <path d="m6 3.5 4.5 4.5-4.5 4.5" />
      </svg>
    </button>
  </nav>
</template>

<style scoped>
.steps {
  display: flex;
  flex: 0 1 auto;
  flex-wrap: nowrap;
  align-items: center;
  gap: 0.25rem;
  min-width: 0;
  font-size: var(--text-body);
}

/* Le test, en petit avant le titre de l'étape : il se coupe le premier. Cible de 24 px (AC4). */
.steps__test {
  display: inline-flex;
  flex: 0 1 auto;
  align-items: center;
  gap: 0.5rem;
  min-width: 1.5rem;
  min-height: 1.5rem;
  padding: 0 0.25rem 0 0;
  overflow: hidden;
  border: 0;
  border-radius: var(--radius-sm);
  font: inherit;
  color: var(--color-muted);
  background: none;
  cursor: pointer;
}

.steps__badge {
  flex: none;
  padding: 0.125rem 0.375rem;
  border-radius: var(--radius-sm);
  font: 700 var(--text-caption) var(--font-mono);
  color: var(--color-family-data-text);
  background: var(--color-family-data-bg);
}

.steps__name {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.steps__test:hover .steps__name {
  color: var(--color-text);
}

.steps__sep {
  height: 1rem;
  border-left: 1px solid var(--color-border-strong);
}

.steps__count {
  flex: none;
  color: var(--color-muted);
  font-variant-numeric: tabular-nums;
}

.steps__arrow {
  display: inline-grid;
  flex: none;
  place-items: center;
  min-width: 1.5rem;
  min-height: 1.5rem;
  padding: 0;
  border: 0;
  border-radius: var(--radius-sm);
  font: inherit;
  font-size: var(--text-body-large);
  color: var(--color-text);
  background: none;
  cursor: pointer;
}

.steps__arrow svg {
  fill: none;
  stroke: currentColor;
  stroke-width: 1.5;
  stroke-linecap: round;
  stroke-linejoin: round;
}

.steps__arrow:hover:not(:disabled) {
  background: var(--color-chip);
}

.steps__arrow:disabled {
  color: var(--color-subtle);
  cursor: default;
}

:is(.steps__test, .steps__arrow):focus-visible {
  outline: 2px solid var(--color-focus);
  outline-offset: 1px;
}
</style>
