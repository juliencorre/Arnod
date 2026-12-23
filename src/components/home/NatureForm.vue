<script setup lang="ts">
/**
 * Formulaire d'une nature d'étape, rendu d'après ses champs déclaratifs
 * (docs/etude-catalogue-etapes.md, § 2) : une nature nouvelle n'a besoin
 * d'aucun écran nouveau. Choix en groupe radio (flèches), texte, plusieurs
 * lignes. Le cœur revérifie les valeurs à l'envoi (R3).
 */
import { computed, useId } from "vue";

import NaturePill from "@/components/steps/NaturePill.vue";
import { engineLabel, fieldValue, isVisible } from "@/lib/steps";
import type { StepField, StepNature } from "@/types/ipc";

/**
 * `imported` : le formulaire reprend une commande collée (cURL). `inStep` : formulaire de
 * l'étape d'un test (V6 lot B2) ; un champ secret gardé au coffre vaut `coffre:`.
 */
const props = defineProps<{ nature: StepNature; imported?: boolean; inStep?: boolean }>();
const values = defineModel<Record<string, string>>({ required: true });

const baseId = useId();
const visible = computed(() =>
  props.nature.form.filter((field) => isVisible(props.nature, field, values.value)),
);

function set(key: string, value: string): void {
  values.value = { ...values.value, [key]: value };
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

/** Flèches dans un groupe radio : la sélection suit le focus. */
function onRadioKey(event: KeyboardEvent, field: StepField): void {
  const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[event.key];
  if (step === undefined) return;
  event.preventDefault();
  const options = field.options;
  const current = options.indexOf(fieldValue(field, values.value));
  const next = options[(current + step + options.length) % options.length];
  if (next === undefined) return;
  set(field.key, next);
  const group = (event.currentTarget as HTMLElement).closest('[role="radiogroup"]');
  void Promise.resolve().then(() => {
    group?.querySelector<HTMLElement>('[aria-checked="true"]')?.focus();
  });
}

const origin = computed(() => {
  const n = props.nature;
  // Dans une étape, la nature est déjà au projet : reste ce que devient un mot de passe (R6).
  if (props.inStep)
    return n.form.some((f) => f.kind === "secret")
      ? "Un mot de passe va au coffre de ce poste, jamais dans le projet."
      : "";
  // Nature du catalogue, jouée par son module (V6 lot B, 2.1-a ter) : l'essai n'est pas gardé.
  if (n.engine.kind === "wasm") {
    return `Vient du catalogue des étapes (${n.publisher}, ${n.version}, moteur WASM isolé). L'essai n'est pas gardé : ajoutez la nature à un projet pour en faire une étape.`;
  }
  const kept = "l'essai n'est pas gardé : ajoutez la nature à un projet pour en faire une étape.";
  // SSH (V6 lot G) : la clé du serveur est vérifiée, celle d'un serveur inconnu retenue.
  const hostKey = "la clé du serveur est vérifiée, et retenue à la première connexion";
  if (n.engine.id === "batch") {
    const field = n.form.find((f) => f.key === "where");
    const remote = field !== undefined && fieldValue(field, values.value) === "Un serveur SSH";
    const where = remote
      ? `La commande part sur le serveur par SSH, ${hostKey}`
      : "La commande est lancée sur ce poste";
    return `Vient du catalogue des étapes (${n.publisher}, ${n.version}). ${where} ; ${kept}`;
  }
  if (n.engine.id === "ssh") {
    return `Vient du catalogue des étapes (${n.publisher}, ${n.version}). Le fichier est lu ou déposé par SFTP, ${hostKey} ; ${kept}`;
  }
  const engine = `moteur ${engineLabel(n.engine)} ${n.engine.id}`;
  return `Intégrée à Arnod · ${engine} · version ${n.version}. Les assertions sont proposées d'après la réponse reçue.`;
});
</script>

<template>
  <div
    class="nature-form"
    :class="{ 'nature-form--step': inStep }"
    role="group"
    :aria-label="`Formulaire de la nature ${nature.name}`"
  >
    <div v-if="!inStep" class="nature-form__head">
      <NaturePill :name="nature.name" :family="nature.family" />
      <span class="nature-form__noun">· {{ nature.noun }}</span>
      <span class="nature-form__title">
        {{
          imported
            ? "repris de la commande, à vérifier avant l'envoi"
            : "ce qu'il faut pour l'exécuter"
        }}
      </span>
    </div>
    <div class="nature-form__fields">
      <div
        v-for="field in visible"
        :key="field.key"
        class="nature-form__field"
        :class="{ 'nature-form__field--wide': field.kind === 'multiline' }"
      >
        <template v-if="field.kind === 'choice'">
          <span :id="fieldId(field)" class="nature-form__label">{{ field.label }}</span>
          <div role="radiogroup" class="segmented" :aria-labelledby="fieldId(field)">
            <button
              v-for="option in field.options"
              :key="option"
              type="button"
              role="radio"
              class="segmented__option"
              :aria-checked="fieldValue(field, values) === option"
              :tabindex="fieldValue(field, values) === option ? 0 : -1"
              @click="set(field.key, option)"
              @keydown="onRadioKey($event, field)"
            >
              {{ option }}
            </button>
          </div>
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
    <p v-if="origin !== ''" class="nature-form__origin">{{ origin }}</p>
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

.nature-form__head {
  display: flex;
  align-items: center;
  gap: 0.625rem;
}

.nature-form__noun {
  margin-left: -0.375rem;
  font-weight: 600;
}

.nature-form__title {
  font-size: var(--text-body);
  color: var(--color-muted);
}

.nature-form__fields {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0.75rem 0.875rem;
}

.nature-form__field {
  display: flex;
  flex-direction: column;
  gap: 0.3125rem;
  min-width: 0;
}

.nature-form__field--wide {
  grid-column: 1 / -1;
}

.nature-form__label {
  font-size: var(--text-small);
  color: var(--color-muted);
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

.nature-form__input:focus-visible {
  outline: 2px solid var(--color-focus);
  outline-offset: 1px;
}

.nature-form__origin {
  margin: 0;
  padding-top: 0.625rem;
  border-top: 1px solid var(--color-border);
  font-size: var(--text-small);
  color: var(--color-muted);
}

.segmented {
  display: inline-flex;
  flex-wrap: wrap;
  width: max-content;
  max-width: 100%;
  border: 1px solid var(--color-border-strong);
  border-radius: var(--radius-md);
  overflow: hidden;
  background: var(--color-surface);
}

.segmented__option {
  padding: 0.375rem 0.75rem;
  border: 0;
  font: inherit;
  font-size: var(--text-body);
  color: var(--color-text);
  background: none;
  cursor: pointer;
}

.segmented__option[aria-checked="true"] {
  font-weight: 600;
  color: var(--color-bg);
  background: var(--color-text);
}

.segmented__option:focus-visible {
  outline: 2px solid var(--color-focus);
  outline-offset: -2px;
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
}

.nature-form--step .nature-form__label {
  font-size: var(--text-body);
}

.nature-form--step .nature-form__field--wide > .nature-form__label {
  align-self: start;
  padding-top: 0.375rem;
}

.nature-form--step .nature-form__hint {
  grid-column: 2;
}

.nature-form--step .nature-form__origin {
  padding-top: 0;
  border-top: 0;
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
