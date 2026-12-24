<script setup lang="ts">
/**
 * Cas joués d'une requête à jeu de données (4.7-b), en tête de la réponse : « Cas 4 sur 12 » et ses
 * flèches, les valeurs du cas, « ✓ 11 ✕ 1 », puis un bouton par cas ; la réponse du cas choisi est
 * dessous, avec ses assertions en échec. « Ignorer ce cas pour ce résultat » ne vaut que pour
 * l'affichage, « Retirer le cas » le retire du tableau. Comptage d'affichage seulement.
 */
import { computed } from "vue";

import BaseButton from "@/components/ui/BaseButton.vue";
import { useGuard } from "@/composables/useGuard";
import { countLabel } from "@/lib/format";
import { useDatasetsStore } from "@/stores/datasets";
import { useWorkbenchStore } from "@/stores/workbench";

const props = defineProps<{ editorKey: string }>();

const workbench = useWorkbenchStore();
const datasets = useDatasetsStore();
const guard = useGuard();
const outcome = computed(() => datasets.outcomes[props.editorKey] ?? null);
const current = computed(() => datasets.selected[props.editorKey] ?? 1);
const ignored = computed(() => datasets.ignored[props.editorKey] ?? []);
const failures = computed(() => datasets.failures(props.editorKey));
const passed = computed(
  () => outcome.value?.cases.filter((c) => c.outcome?.passed === true).length ?? 0,
);
const shown = computed(() => outcome.value?.cases.find((c) => c.number === current.value) ?? null);
const values = computed(() => shown.value?.values.map(([k, v]) => `${k} ${v}`).join(" · ") ?? "");
/** Le cas choisi a échoué, et on ne l'a pas ignoré. */
const failing = computed(
  () =>
    shown.value !== null &&
    shown.value.outcome?.passed !== true &&
    !ignored.value.includes(current.value),
);

/** La réponse montrée est celle du cas choisi, ou ce qui a empêché son envoi. */
function choose(number: number): void {
  datasets.select(props.editorKey, number);
  const found = outcome.value?.cases.find((c) => c.number === number);
  const editor = workbench.editors[props.editorKey];
  if (!editor || !found) return;
  editor.outcome = found.outcome;
  editor.sendError = found.outcome ? null : (found.error ?? "Cas non envoyé.");
  editor.sendFailure = null;
}

async function removeCase(): Promise<void> {
  const editor = workbench.editors[props.editorKey];
  const set = datasets.sets[props.editorKey];
  if (!editor || !set?.link.editable) return;
  const rows = set.rows.filter((row) => row.some((c) => c.trim() !== ""));
  rows.splice(current.value - 1, 1);
  await datasets.save(props.editorKey, editor.projectId, editor.path, {
    columns: set.columns,
    rows,
  });
  datasets.setOutcome(props.editorKey, null);
}
</script>

<template>
  <div v-if="outcome" class="cases" role="group" aria-label="Cas du jeu de données">
    <div class="cases__head">
      <span
        ><b>Cas {{ current }}</b> sur {{ outcome.cases.length }}</span
      >
      <span class="cases__arrows">
        <button
          type="button"
          class="cases__arrow"
          aria-label="Cas précédent"
          :disabled="current <= 1"
          @click="choose(current - 1)"
        >
          ‹
        </button>
        <button
          type="button"
          class="cases__arrow"
          aria-label="Cas suivant"
          :disabled="current >= outcome.cases.length"
          @click="choose(current + 1)"
        >
          ›
        </button>
      </span>
      <span class="cases__values" :title="values">{{ values }}</span>
      <span v-if="ignored.length > 0" class="cases__muted">{{
        countLabel(ignored.length, "ignoré", "ignorés")
      }}</span>
      <span class="cases__ok">✓ {{ passed }}</span>
      <span v-if="failures.length > 0" class="cases__ko">✕ {{ failures.length }}</span>
    </div>
    <div class="cases__list">
      <button
        v-for="c in outcome.cases"
        :key="c.number"
        type="button"
        class="cases__chip"
        :class="{
          'cases__chip--ko': c.outcome?.passed !== true && !ignored.includes(c.number),
          'cases__chip--current': c.number === current,
        }"
        :aria-pressed="c.number === current"
        :aria-label="`Cas ${c.number} ${c.outcome?.passed === true ? 'réussi' : 'en échec'}`"
        @click="choose(c.number)"
      >
        {{ c.outcome?.passed === true ? "✓" : "✕" }} {{ c.number }}
      </button>
    </div>
    <p v-if="failing" class="cases__actions">
      <BaseButton variant="link" @click="datasets.ignore(editorKey, current)"
        >Ignorer ce cas pour ce résultat</BaseButton
      >
      <BaseButton
        v-if="datasets.sets[editorKey]?.link.editable"
        variant="link"
        @click="guard(removeCase)"
        >Retirer le cas</BaseButton
      >
    </p>
  </div>
</template>

<style scoped>
.cases {
  display: flex;
  flex: none;
  flex-direction: column;
  gap: 0.25rem;
  min-width: 0;
}

.cases__head {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  min-width: 0;
  white-space: nowrap;
  color: var(--color-muted);
}

.cases__head b {
  color: var(--color-text);
}

/* Les valeurs du cas prennent la place qui reste, entières en infobulle. */
.cases__values {
  flex: 1 1 0;
  min-width: 0;
  overflow: hidden;
  font: var(--text-small) var(--font-mono);
  text-overflow: ellipsis;
}

.cases__muted {
  font-size: var(--text-small);
}

.cases__ok,
.cases__ko {
  font-size: var(--text-small);
  font-weight: 600;
}

.cases__ok {
  color: var(--color-success);
}

.cases__ko {
  color: var(--color-danger);
}

.cases__arrows {
  display: flex;
}

.cases__arrow,
.cases__chip {
  min-width: var(--control-xs);
  min-height: var(--control-xs);
  padding: 0;
  border: 0;
  border-radius: var(--radius-md);
  font: inherit;
  color: var(--color-text);
  background: none;
  cursor: pointer;
}

.cases__arrow {
  font-size: var(--text-body-large);
  line-height: 1;
}

.cases__arrow:disabled {
  color: var(--color-subtle);
  cursor: default;
}

.cases__list {
  display: flex;
  flex-wrap: wrap;
  gap: 0.25rem;
  margin-inline: -0.375rem;
}

.cases__chip {
  padding: 0 0.375rem;
  font-size: var(--text-small);
  font-variant-numeric: tabular-nums;
  color: var(--color-success);
}

.cases__chip--ko {
  color: var(--color-danger);
}

.cases__arrow:hover:not(:disabled),
.cases__chip:hover {
  background-color: var(--color-chip);
}

.cases__chip--current {
  font-weight: 600;
  background-color: var(--color-success-soft);
}

.cases__chip--ko.cases__chip--current {
  background-color: var(--color-danger-soft);
}

.cases__arrow:focus-visible,
.cases__chip:focus-visible {
  outline: 2px solid var(--color-focus);
  outline-offset: -2px;
}

.cases__actions {
  display: flex;
  flex-wrap: wrap;
  gap: 0 1rem;
  margin: 0;
  font-size: var(--text-small);
}
</style>
