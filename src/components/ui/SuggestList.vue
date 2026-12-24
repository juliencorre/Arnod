<script setup lang="ts">
/**
 * Propositions d'un champ (motif « combobox ») : sous lui et à sa largeur, elles le suivent quand la
 * page défile. Le champ garde le focus et choisit au clavier (`useSuggestions`) ; la souris choisit
 * ici.
 */
import { nextTick, onMounted, ref, useTemplateRef, watch } from "vue";

import { suggestionId, type Suggestion } from "@/components/ui/suggest";
import { usePlacement } from "@/composables/usePlacement";

const props = defineProps<{
  /** Identifiant de la liste, visé par `aria-controls` du champ. */
  id: string;
  /** Ce que la liste contient, pour un lecteur d'écran. */
  label: string;
  options: readonly Suggestion[];
  /** Proposition choisie (-1 : aucune). */
  active: number;
  /** Le champ, ou le cadre qui l'entoure. */
  anchor: HTMLElement | null;
}>();
const emit = defineEmits<{ choose: [index: number]; hover: [index: number] }>();

const popover = useTemplateRef<HTMLElement>("popover");
const { style, place } = usePlacement(
  () => props.anchor,
  () => popover.value,
);
const width = ref(0);

function settle(): void {
  width.value = props.anchor?.offsetWidth ?? 0;
  void nextTick(place);
}

onMounted(settle);
watch(() => props.options, settle);
watch(
  () => props.active,
  (index) => {
    if (index < 0) return;
    void nextTick(() => {
      document.getElementById(suggestionId(props.id, index))?.scrollIntoView({ block: "nearest" });
    });
  },
);
</script>

<template>
  <div ref="popover" class="suggest" :style="{ ...style, minWidth: `${width}px` }">
    <ul :id="id" class="suggest__list" role="listbox" :aria-label="label">
      <li
        v-for="(option, index) in options"
        :id="suggestionId(id, index)"
        :key="option.id"
        role="option"
        class="suggest__option"
        :class="{ 'suggest__option--active': index === active }"
        :aria-selected="index === active"
        @mousedown.prevent
        @mousemove="emit('hover', index)"
        @click="emit('choose', index)"
      >
        <span class="suggest__label">{{ option.label }}</span>
        {{ " " }}
        <span v-if="option.detail" class="suggest__detail">{{ option.detail }}</span>
      </li>
    </ul>
  </div>
</template>

<style scoped>
/* Position fixe : `top` et `left` viennent de `usePlacement`, sous le champ. */
.suggest {
  position: fixed;
  z-index: 20;
  box-sizing: border-box;
  max-width: 90vw;
  padding: 0.375rem;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-lg);
  background: var(--popover-bg, var(--color-surface));
  backdrop-filter: var(--popover-filter, none);
  box-shadow: var(--shadow-popover);
}

.suggest__list {
  max-height: 13rem;
  margin: 0;
  padding: 0;
  overflow-y: auto;
  list-style: none;
}

.suggest__option {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 1rem;
  min-height: var(--control-sm);
  padding: 0.25rem 0.5rem;
  border-radius: var(--radius-md);
  cursor: pointer;
}

.suggest__option--active {
  background: var(--color-accent-soft);
}

.suggest__label {
  min-width: 0;
  overflow-wrap: anywhere;
}

.suggest__detail {
  flex: none;
  font-size: var(--text-small);
  font-variant-numeric: tabular-nums;
  color: var(--color-muted);
}
</style>
