<script setup lang="ts">
/**
 * Cas choisi d'un jeu de données (4.7-a), dans la zone du résultat tant que les cas ne sont pas
 * envoyés : « Cas 4 sur 11 » et ses flèches, la requête du cas résolue par le cœur
 * (`data_case`), ses valeurs et les assertions qui seront vérifiées. Après l'envoi, la réponse du
 * cas et la barre des cas prennent la place (4.7-b, `CasesBar`).
 */
import { computed } from "vue";

import { OPERATORS } from "@/lib/assertions";
import { useDatasetsStore } from "@/stores/datasets";
import { useWorkbenchStore } from "@/stores/workbench";
import type { Assertion } from "@/types/ipc";

const props = defineProps<{ editorKey: string }>();
defineSlots<{ tools?(): unknown }>();

const workbench = useWorkbenchStore();
const datasets = useDatasetsStore();
const editor = computed(() => workbench.editors[props.editorKey] ?? null);

/** Cas remplis du jeu de données enregistré (une ligne vide n'est pas un cas). */
const caseCount = computed(
  () =>
    datasets.sets[props.editorKey]?.rows.filter((row) => row.some((cell) => cell.trim() !== ""))
      .length ?? 0,
);
const current = computed(() =>
  Math.min(Math.max(datasets.selected[props.editorKey] ?? 1, 1), Math.max(caseCount.value, 1)),
);
const preview = computed(() => datasets.previews[props.editorKey] ?? null);
const assertions = computed(() => editor.value?.draft?.assertions.filter((a) => a.enabled) ?? []);

function select(number: number): void {
  datasets.select(props.editorKey, number);
}

function describe(assertion: Assertion): string {
  const operator = OPERATORS.find((o) => o.id === assertion.operator)?.label ?? assertion.operator;
  const value = assertion.value === null ? "" : ` ${String(assertion.value)}`;
  return `${assertion.target} ${operator}${value}`;
}
</script>

<template>
  <section class="case" aria-label="Cas choisi">
    <div class="case__head">
      <p class="case__nav">
        <b>Cas {{ current }}</b> sur {{ caseCount }}
        <button
          type="button"
          class="case__arrow"
          aria-label="Cas précédent"
          :disabled="current <= 1"
          @click="select(current - 1)"
        >
          ‹
        </button>
        <button
          type="button"
          class="case__arrow"
          aria-label="Cas suivant"
          :disabled="current >= caseCount"
          @click="select(current + 1)"
        >
          ›
        </button>
      </p>
      <span class="case__tools"><slot name="tools" /></span>
    </div>
    <template v-if="preview">
      <h3 class="case__label">Requête du cas</h3>
      <code class="case__url">{{ preview.method }} {{ preview.url }}</code>
      <h3 class="case__label">Valeurs du cas</h3>
      <dl class="case__values">
        <template v-for="[name, value] in preview.values" :key="name">
          <dt>{{ name }}</dt>
          <dd>{{ value }}</dd>
        </template>
      </dl>
    </template>
    <template v-if="assertions.length > 0">
      <h3 class="case__label">Assertions</h3>
      <ul class="case__assertions">
        <li v-for="assertion in assertions" :key="assertion.id">{{ describe(assertion) }}</li>
      </ul>
    </template>
    <p class="case__muted">
      Ces cas ne sont pas encore envoyés. « Envoyer » joue les {{ caseCount }} cas.
    </p>
  </section>
</template>

<style scoped>
.case {
  display: flex;
  flex-direction: column;
  gap: 0.375rem;
  min-width: 0;
  font-size: var(--text-body);
}

.case__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
  padding-bottom: 0.5rem;
  border-bottom: 1px solid var(--color-border);
}

.case__nav {
  display: flex;
  align-items: center;
  gap: 0.375rem;
  margin: 0;
  color: var(--color-muted);
}

.case__nav b {
  color: var(--color-text);
}

.case__tools {
  display: flex;
  align-items: center;
  gap: 0.375rem;
}

.case__arrow {
  min-width: 1.5rem;
  min-height: 1.5rem;
  border: 1px solid var(--color-border-control);
  border-radius: var(--radius-sm);
  font: inherit;
  color: var(--color-text);
  background-color: var(--color-surface);
  cursor: pointer;
}

.case__arrow:disabled {
  color: var(--color-subtle);
  border-color: var(--color-border);
  cursor: default;
}

.case__arrow:focus-visible {
  outline: 2px solid var(--color-focus);
  outline-offset: 1px;
}

.case__label {
  margin: 0.5rem 0 0;
  font: 600 var(--text-caption) var(--font-mono);
  letter-spacing: 0.04em;
  text-transform: uppercase;
  color: var(--color-muted);
}

.case__url {
  font: var(--text-body) var(--font-mono);
  overflow-wrap: anywhere;
}

.case__values {
  display: grid;
  grid-template-columns: minmax(6rem, auto) minmax(0, 1fr);
  gap: 0.125rem 1rem;
  margin: 0;
  font-family: var(--font-mono);
}

.case__values dt {
  color: var(--color-muted);
}

.case__values dd {
  margin: 0;
  overflow-wrap: anywhere;
}

.case__assertions {
  display: flex;
  flex-direction: column;
  gap: 0.125rem;
  margin: 0;
  padding: 0;
  list-style: none;
}

.case__muted {
  margin: 0.5rem 0 0;
  color: var(--color-muted);
}
</style>
