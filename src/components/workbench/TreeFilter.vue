<script setup lang="ts">
/**
 * Champ de filtre du référentiel de tests (docs/plan-mvp-d-barre-laterale.md, F1, F5) : le
 * champ de recherche commun (`SearchInput`, Échap efface), le compte « 2 sur 66 » et un bouton
 * qui efface. Le filtre lui-même est fait par `lib/treeFilter.ts`. Seul le projet ouvert le
 * montre (étude des parcours, O11 : `TreePanel`, `filterable`).
 */
import { useTemplateRef } from "vue";

import SearchInput from "@/components/ui/SearchInput.vue";

const model = defineModel<string>({ required: true });
defineProps<{ label: string; count: string | null }>();
const emit = defineEmits<{ focus: []; blur: [] }>();

const root = useTemplateRef<HTMLDivElement>("root");

function input(): HTMLInputElement | null {
  return root.value?.querySelector("input") ?? null;
}

function clear(): void {
  model.value = "";
  input()?.focus();
}

defineExpose({
  focus: () => {
    input()?.focus();
    input()?.select();
  },
});
</script>

<template>
  <div ref="root" class="tree-filter" @focusin="emit('focus')" @focusout="emit('blur')">
    <!-- 1.2-a : un entonnoir, pour ne pas le confondre avec « Rechercher… » (Ctrl+K). -->
    <svg class="tree-filter__icon" width="12" height="12" viewBox="0 0 12 12" aria-hidden="true">
      <path d="M1.5 2h9L7.2 6.1V10L4.8 8.8V6.1z" />
    </svg>
    <SearchInput v-model="model" class="tree-filter__input" :label="label" placeholder="Filtrer" />
    <span v-if="count !== null" class="tree-filter__count" role="status">{{ count }}</span>
    <button
      v-if="model !== ''"
      type="button"
      class="tree-filter__clear"
      aria-label="Effacer le filtre"
      title="Effacer le filtre"
      @click="clear"
    >
      ×
    </button>
  </div>
</template>

<style scoped>
/* 1.2-h : aligné sur les lignes de premier niveau du référentiel, jusqu'au bord de la bande. */
.tree-filter {
  position: relative;
  display: flex;
  align-items: center;
  margin: 0.125rem 0 0.25rem calc(var(--tree-pad) + var(--tree-indent) * 2);
}

.tree-filter__icon {
  position: absolute;
  left: 0.5rem;
  pointer-events: none;
}

.tree-filter__icon path {
  fill: none;
  stroke: var(--color-muted);
  stroke-width: 1.3;
  stroke-linejoin: round;
}

.tree-filter__input {
  min-height: var(--control-sm);
  padding: 0.125rem 4.75rem 0.125rem 1.625rem;
  font-size: var(--text-body);
}

.tree-filter__count {
  position: absolute;
  right: 1.75rem;
  font: var(--text-caption) var(--font-mono);
  white-space: nowrap;
  color: var(--color-muted);
  pointer-events: none;
}

.tree-filter__clear {
  position: absolute;
  right: 0.25rem;
  display: grid;
  place-items: center;
  width: var(--control-xs);
  height: var(--control-xs);
  padding: 0;
  border: none;
  border-radius: var(--radius-sm);
  font: inherit;
  color: var(--color-muted);
  background: none;
  cursor: pointer;
}

.tree-filter__clear:hover {
  background: var(--color-chip);
}

.tree-filter__clear:focus-visible {
  outline: 2px solid var(--color-focus);
  outline-offset: -2px;
}
</style>
