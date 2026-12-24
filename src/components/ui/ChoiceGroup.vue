<script setup lang="ts" generic="T extends string">
/**
 * Choix expliqué : une question, des réponses exclusives, et ce que chacune entraîne (« Celui du
 * système », 1.6-e ; « Terminer en v3 à la place », 6.2-c). Des boutons radio natifs : les flèches,
 * le nom et l'état viennent du navigateur. Un choix court, sans explication, est un
 * `SegmentedControl` ; une liste de plus de cinq réponses, une `ChoiceList`.
 */
import { useId, useTemplateRef } from "vue";

import { followModel, type ChoiceOption } from "@/components/ui/choice";

const props = defineProps<{
  modelValue: T | null;
  /** La question. */
  label: string;
  /** La question se lit déjà à l'écran : elle n'est dite qu'aux lecteurs d'écran. */
  hideLabel?: boolean;
  /** La question est le titre d'un groupe de réglages, pas le libellé d'un champ parmi d'autres. */
  title?: boolean;
  options: readonly ChoiceOption<T>[];
  /** Réponses côte à côte, chacune dans son cadre : des outils, des thèmes. */
  cards?: boolean;
}>();
const emit = defineEmits<{ "update:modelValue": [value: T] }>();
const slots = defineSlots<{
  /** Contenu d'une réponse, à la place de son libellé (les deux versions d'un conflit). */
  option?(props: { option: ChoiceOption<T> }): unknown;
  /** Ce que la réponse choisie demande en plus : une liste, un champ. */
  more?(props: { option: ChoiceOption<T> }): unknown;
}>();

const name = useId();
const root = useTemplateRef<HTMLElement>("root");

function choose(id: T): void {
  emit("update:modelValue", id);
  void followModel(root, name, () => props.modelValue);
}
</script>

<template>
  <fieldset ref="root" class="choice-group" :class="{ 'choice-group--cards': cards }">
    <legend
      class="choice-group__question"
      :class="{ 'visually-hidden': hideLabel, 'field-label--title': title }"
    >
      {{ label }}
    </legend>
    <div class="choice-group__options">
      <div v-for="(option, i) in options" :key="option.id" class="choice-group__option">
        <label class="choice-group__answer">
          <input
            type="radio"
            :name="name"
            :value="option.id"
            :checked="modelValue === option.id"
            :disabled="option.disabled"
            :aria-labelledby="slots.option ? undefined : `${name}-${i}`"
            :aria-describedby="!slots.option && option.hint ? `${name}-${i}-suite` : undefined"
            @change="choose(option.id)"
          />
          <span class="choice-group__text">
            <slot name="option" :option="option">
              <span
                :id="`${name}-${i}`"
                class="choice-group__label"
                :class="{ 'choice-group__label--mono': option.mono }"
                >{{ option.label }}</span
              >
              <span v-if="option.hint" :id="`${name}-${i}-suite`" class="choice-group__hint">{{
                option.hint
              }}</span>
            </slot>
          </span>
        </label>
        <div v-if="slots.more && modelValue === option.id" class="choice-group__more">
          <slot name="more" :option="option" />
        </div>
      </div>
    </div>
  </fieldset>
</template>

<style scoped>
.choice-group {
  min-width: 0;
  margin: 0;
  padding: 0;
  border: 0;
}

.choice-group__question {
  margin-bottom: 0.375rem;
}

.choice-group__options {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
}

.choice-group__answer {
  display: flex;
  align-items: flex-start;
  gap: 0.5rem;
  min-height: var(--control-xs);
  cursor: pointer;
}

.choice-group__answer:has(:disabled) {
  color: var(--color-subtle);
  cursor: default;
}

.choice-group__answer input {
  margin-top: 0.125rem;
}

.choice-group__text {
  display: flex;
  flex: 1;
  flex-direction: column;
  min-width: 0;
}

.choice-group__label--mono {
  overflow-wrap: anywhere;
  font-family: var(--font-mono);
}

.choice-group__hint {
  font-size: var(--text-small);
  color: var(--color-muted);
}

/* Sous le libellé, à son bord gauche. */
.choice-group__more {
  display: flex;
  flex-direction: column;
  gap: 0.375rem;
  margin: 0.25rem 0 0.25rem 1.5rem;
}

.choice-group__more:empty {
  display: none;
}

.choice-group--cards .choice-group__options {
  flex-flow: row wrap;
}

.choice-group--cards .choice-group__option {
  flex: 1 1 9rem;
}

.choice-group--cards .choice-group__answer {
  box-sizing: border-box;
  height: 100%;
  padding: 0.5rem 0.75rem;
  border: 1px solid var(--color-border-strong);
  border-radius: var(--radius-md);
}

.choice-group--cards .choice-group__answer:hover {
  border-color: var(--color-border-control);
}

.choice-group--cards .choice-group__answer:has(:checked) {
  border-color: var(--color-accent);
  background-color: var(--color-accent-soft);
}

.choice-group--cards .choice-group__label {
  font-weight: 600;
}
</style>
