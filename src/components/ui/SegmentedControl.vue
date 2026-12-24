<script setup lang="ts" generic="T extends string">
/**
 * Choix segmenté : deux ou trois vues d'un même contenu, une seule montrée (« Corps | En-têtes 4 »,
 * 5.1-b), ou deux valeurs d'un réglage (« Partagée | Locale », 5.1-b ter). Des boutons radio natifs,
 * masqués à l'œil : les flèches, le nom et l'état viennent du navigateur. Pour passer d'une section
 * à une autre, ce sont des onglets (`TabRow`).
 */
import { useId, useTemplateRef } from "vue";

import { followModel, type Segment } from "@/components/ui/choice";
import SegmentText from "@/components/ui/SegmentText.vue";

const props = defineProps<{
  /** `null` : rien n'est encore choisi. */
  modelValue: T | null;
  /** Nom du groupe, pour les lecteurs d'écran. */
  label: string;
  options: readonly Segment<T>[];
  /**
   * Le choix agit aussitôt (il ouvre un sélecteur de fichiers, convertit des données) : des boutons,
   * que les flèches n'actionnent pas, à la place des boutons radio.
   */
  buttons?: boolean;
}>();
const emit = defineEmits<{ "update:modelValue": [value: T] }>();

const name = useId();
const root = useTemplateRef<HTMLElement>("root");

function choose(id: T): void {
  emit("update:modelValue", id);
  void followModel(root, name, () => props.modelValue);
}
</script>

<template>
  <div ref="root" :role="buttons ? 'group' : 'radiogroup'" :aria-label="label" class="segments">
    <template v-for="option in options" :key="option.id">
      <button
        v-if="buttons"
        type="button"
        class="segments__item"
        :aria-pressed="modelValue === option.id"
        :title="option.title"
        @click="choose(option.id)"
      >
        <SegmentText :option="option" />
      </button>
      <label v-else class="segments__item" :title="option.title">
        <input
          type="radio"
          class="segments__input visually-hidden"
          :name="name"
          :value="option.id"
          :checked="modelValue === option.id"
          @change="choose(option.id)"
        />
        <SegmentText :option="option" />
      </label>
    </template>
  </div>
</template>

<style scoped>
.segments {
  box-sizing: border-box;
  display: inline-flex;
  flex: none;
  flex-wrap: wrap;
  max-width: 100%;
  padding: 2px;
  border-radius: var(--radius-md);
  background: var(--color-chip);
}

.segments__item {
  position: relative;
  display: inline-flex;
  align-items: center;
  min-height: var(--control-xs);
  padding: 0 0.625rem;
  border: 0;
  border-radius: calc(var(--radius-md) - 2px);
  font-size: var(--text-small);
  white-space: nowrap;
  color: var(--color-muted);
  background: none;
  cursor: pointer;
  gap: 0.375rem;
}

.segments__item:hover {
  color: var(--color-text);
}

.segments__item:is(:has(:checked), [aria-pressed="true"]) {
  font-weight: 600;
  color: var(--color-text);
  background: var(--color-surface);
  box-shadow: inset 0 0 0 1px var(--color-border-strong);
}

.segments__item:is(:focus-visible, :has(:focus-visible)) {
  outline: 2px solid var(--color-focus);
  outline-offset: 1px;
}

@media (forced-colors: active), (prefers-contrast: more) {
  .segments__item:is(:has(:checked), [aria-pressed="true"]) {
    outline: 1px solid currentColor;
  }
}
</style>
