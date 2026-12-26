<script setup lang="ts">
/**
 * Formulaire d'une nature d'étape, rendu d'après ses champs déclaratifs
 * (docs/etude-catalogue-etapes.md, § 2) : une nature nouvelle n'a besoin
 * d'aucun écran nouveau. Choix segmenté, texte, plusieurs lignes ; un choix qui n'a
 * qu'une réponse n'est pas demandé. Le cœur revérifie les valeurs à l'envoi (R3).
 */
import { computed, useId } from "vue";

import SegmentedControl from "@/components/ui/SegmentedControl.vue";
import { fieldValue, isVisible } from "@/lib/steps";
import type { StepField, StepNature } from "@/types/ipc";

/**
 * `inStep` : formulaire de l'étape d'un test (V6 lot B2) ; un champ secret gardé au coffre vaut
 * `coffre:`.
 */
const props = defineProps<{ nature: StepNature; inStep?: boolean }>();
const values = defineModel<Record<string, string>>({ required: true });
defineSlots<{ /** Ce qui se dit de l'essai, sous les champs. */ default?(): unknown }>();

const baseId = useId();
const visible = computed(() =>
  props.nature.form.filter(
    (field) =>
      isVisible(props.nature, field, values.value) &&
      (field.kind !== "choice" || field.options.length > 1),
  ),
);

function set(key: string, value: string): void {
  values.value = { ...values.value, [key]: value };
}

/** Un texte long et un choix de plus de quatre réponses prennent toute la largeur. */
function isWide(field: StepField): boolean {
  return field.kind === "multiline" || (field.kind === "choice" && field.options.length > 4);
}

/** Valeur d'un secret d'une étape rangée au coffre du poste (R6). */
const VAULT = "coffre:";

function vaulted(field: StepField): boolean {
  return field.kind === "secret" && fieldValue(field, values.value) === VAULT;
}

function shown(field: StepField): string {
  return vaulted(field) ? "" : fieldValue(field, values.value);
}

function placeholder(field: StepField): string {
  return vaulted(field) ? "Gardé au coffre de ce poste" : (field.placeholder ?? "");
}

function fieldId(field: StepField): string {
  return `${baseId}-${field.key}`;
}
</script>

<template>
  <div
    class="nature-form"
    :class="{ 'nature-form--step': inStep }"
    role="group"
    :aria-label="`Formulaire de la nature ${nature.name}`"
  >
    <div class="nature-form__fields">
      <div
        v-for="field in visible"
        :key="field.key"
        class="nature-form__field"
        :class="{ 'nature-form__field--wide': isWide(field) }"
      >
        <template v-if="field.kind === 'choice'">
          <span class="field-label nature-form__label" aria-hidden="true">{{ field.label }}</span>
          <SegmentedControl
            :label="field.label"
            :options="field.options.map((option) => ({ id: option, label: option }))"
            :model-value="fieldValue(field, values)"
            @update:model-value="set(field.key, $event)"
          />
        </template>
        <template v-else>
          <label :for="fieldId(field)" class="nature-form__label">{{ field.label }}</label>
          <textarea
            v-if="field.kind === 'multiline'"
            :id="fieldId(field)"
            class="nature-form__input nature-form__input--multiline"
            :data-variables="inStep ? '' : undefined"
            rows="4"
            spellcheck="false"
            :placeholder="field.placeholder ?? ''"
            :value="fieldValue(field, values)"
            @input="set(field.key, ($event.target as HTMLTextAreaElement).value)"
          />
          <input
            v-else
            :id="fieldId(field)"
            class="nature-form__input"
            :data-variables="inStep ? '' : undefined"
            :type="field.kind === 'secret' ? 'password' : 'text'"
            :autocomplete="field.kind === 'secret' ? 'off' : undefined"
            spellcheck="false"
            :placeholder="placeholder(field)"
            :value="shown(field)"
            @input="set(field.key, ($event.target as HTMLInputElement).value)"
          />
        </template>
        <span v-if="field.hint" class="nature-form__hint">{{ field.hint }}</span>
      </div>
    </div>
    <slot />
  </div>
</template>

<style scoped>
.nature-form {
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
  padding: 0.875rem 1rem;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-lg);
  background: var(--color-surface);
}

.nature-form__fields {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0.75rem 0.875rem;
}

/* Le choix segmenté garde la largeur de ses réponses. */
.nature-form__field {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 0.3125rem;
  min-width: 0;
}

.nature-form__field--wide {
  grid-column: 1 / -1;
}

.nature-form__hint {
  font-size: var(--text-small);
  color: var(--color-muted);
}

.nature-form__input {
  width: 100%;
  font-family: var(--font-mono);
}

.nature-form__input--multiline {
  resize: vertical;
}

/* Dans une étape : ni carte ni tête, un réglage par ligne (la grille de `StepDefinition`). */
.nature-form--step {
  gap: 0.375rem;
  padding: 0;
  border: 0;
  border-radius: 0;
}

.nature-form--step .nature-form__fields {
  grid-template-columns: minmax(0, 1fr);
  gap: 0.375rem;
}

.nature-form--step .nature-form__field {
  display: grid;
  grid-template-columns: 10rem minmax(0, 1fr);
  gap: 0.25rem 0.5rem;
  align-items: center;
  justify-items: start;
}

.nature-form--step .nature-form__label:has(+ textarea) {
  align-self: start;
  padding-top: 0.375rem;
}

.nature-form--step .nature-form__hint {
  grid-column: 2;
}

@container (max-width: 24rem) {
  .nature-form--step .nature-form__field {
    grid-template-columns: minmax(0, 1fr);
  }

  .nature-form--step .nature-form__hint {
    grid-column: 1;
  }
}
</style>
