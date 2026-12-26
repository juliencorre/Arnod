<script setup lang="ts">
/**
 * « + Étape | ▾ » (docs/plan-test-une-page.md, PT7 ; 4.2-a) : une requête à la fin du test, ou une
 * étape d'une autre nature, choisie dans `StepPicker`.
 */
import { nextTick, ref, useTemplateRef } from "vue";

import StepPicker from "@/components/flow/StepPicker.vue";
import type { PaletteEntry } from "@/lib/flow";

defineProps<{ projectId: string }>();
const emit = defineEmits<{ pick: [kind: PaletteEntry] }>();

const picking = ref(false);
const other = useTemplateRef<HTMLButtonElement>("other");

function pick(kind: PaletteEntry): void {
  picking.value = false;
  emit("pick", kind);
}

/** Échap : le choix se ferme, le focus revient sur « ▾ ». */
async function close(): Promise<void> {
  if (!picking.value) return;
  picking.value = false;
  await nextTick();
  if (document.activeElement === document.body) other.value?.focus();
}
</script>

<template>
  <div class="add">
    <button type="button" class="add__request" @click="emit('pick', 'request')">+ Étape</button>
    <button
      ref="other"
      type="button"
      class="add__other"
      aria-label="Choisir une autre nature d'étape"
      title="Choisir une autre nature"
      aria-haspopup="dialog"
      :aria-expanded="picking"
      @mousedown.prevent
      @click="picking = !picking"
    >
      <span aria-hidden="true">▾</span>
    </button>
    <StepPicker v-if="picking" :project="projectId" @pick="pick" @close="close" />
  </div>
</template>

<style scoped>
.add {
  display: inline-flex;
}

.add__request,
.add__other {
  min-height: var(--control-md);
  border: 1px solid var(--color-border-control);
  font: inherit;
  font-weight: 600;
  color: var(--color-text);
  background-color: var(--color-surface);
  cursor: pointer;
}

.add__request {
  padding: 0 0.75rem;
  border-radius: var(--radius-md) 0 0 var(--radius-md);
}

.add__other {
  min-width: 1.875rem;
  padding: 0;
  border-left: 0;
  border-radius: 0 var(--radius-md) var(--radius-md) 0;
  font-size: var(--text-caption);
}

.add__request:hover,
.add__other:is(:hover, [aria-expanded="true"]) {
  background-color: var(--color-chip);
}

.add__request:focus-visible,
.add__other:focus-visible {
  z-index: 1;
  outline: 2px solid var(--color-focus);
  outline-offset: 2px;
}
</style>
