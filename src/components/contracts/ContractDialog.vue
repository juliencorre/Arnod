<script setup lang="ts">
/**
 * Ajout d'un contrat (C1 à C4), en une seule fenêtre (étude des parcours, S1 ; écran 1.2-a ter) :
 * on colle le texte d'un contrat OpenAPI ou Swagger, ou son adresse, que le cœur reconnaît et lit ;
 * « Fichier… » ouvre le sélecteur natif, « Contrat vide » demande le nom du service (3.1-f).
 * Ctrl+Entrée ajoute. Le texte collé reste si la fenêtre se ferme sans ajout (un clic sur le fond
 * ne le vide plus) : il est gardé par `useContractAdd`. L'erreur du cœur (texte qui n'est pas un
 * contrat, adresse injoignable) s'affiche dans la fenêtre.
 */
import { computed, nextTick, ref, useId, useTemplateRef, watch } from "vue";

import BaseButton from "@/components/ui/BaseButton.vue";
import BaseDialog from "@/components/ui/BaseDialog.vue";
import type { ContractDialogMode } from "@/stores/contracts";
import type { ContractSource } from "@/types/ipc";

const props = defineProps<{
  mode: ContractDialogMode | null;
  /** Erreur renvoyée par le cœur. */
  error: string | null;
  busy: boolean;
}>();
const emit = defineEmits<{
  close: [];
  submit: [source: ContractSource];
  /** « Fichier… » : le sélecteur natif. */
  file: [];
  /** « Contrat vide » ou retour au collage. */
  mode: [mode: ContractDialogMode];
}>();
/** Texte collé (contrat ou adresse), gardé d'une ouverture à l'autre jusqu'à l'ajout. */
const text = defineModel<string>("text", { required: true });

const fieldId = useId();
const errorId = useId();
const hintId = useId();
/** Nom du service d'un contrat vide. */
const name = ref("");
const nameField = useTemplateRef<HTMLInputElement>("nameField");
const textField = useTemplateRef<HTMLTextAreaElement>("textField");

watch(
  () => props.mode,
  (mode, previous) => {
    if (mode === "template") name.value = "";
    // Changement de façon dans la fenêtre ouverte : le focus suit le champ.
    if (mode !== null && previous !== null) {
      void nextTick(() => (mode === "template" ? nameField.value : textField.value)?.focus());
    }
  },
);

const template = computed(() => props.mode === "template");
const value = computed(() => (template.value ? name.value : text.value));

function submit(): void {
  if (value.value.trim() === "" || props.busy) return;
  if (template.value) emit("submit", { kind: "template", name: name.value });
  else emit("submit", { kind: "text", text: text.value });
}

/** Ctrl+Entrée dans le texte collé : ajoute (S1). */
function onTextKeydown(event: KeyboardEvent): void {
  if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) {
    event.preventDefault();
    submit();
  }
}
</script>

<template>
  <!-- Un contrat collé se lit mieux en large ; le formulaire suit la largeur de la fenêtre. -->
  <BaseDialog
    :open="mode !== null"
    :title="template ? 'Nouveau contrat de service' : 'Ajouter un contrat'"
    :wide="!template"
    @close="emit('close')"
  >
    <form class="contract-form" novalidate @submit.prevent="submit">
      <template v-if="template">
        <label :for="fieldId" class="contract-form__label">Nom du service</label>
        <input
          :id="fieldId"
          ref="nameField"
          v-model="name"
          class="contract-form__input"
          type="text"
          autocomplete="off"
          spellcheck="false"
          :aria-invalid="error !== null"
          :aria-describedby="error ? `${hintId} ${errorId}` : hintId"
        />
        <p :id="hintId" class="contract-form__hint">
          Un contrat OpenAPI 3.0 minimal est créé, avec une opération d'exemple à compléter.
        </p>
      </template>
      <template v-else>
        <label :for="fieldId" class="contract-form__label">Contrat OpenAPI ou Swagger</label>
        <textarea
          :id="fieldId"
          ref="textField"
          v-model="text"
          class="contract-form__text"
          spellcheck="false"
          aria-keyshortcuts="Control+Enter"
          :aria-invalid="error !== null"
          :aria-describedby="error ? `${hintId} ${errorId}` : hintId"
          placeholder="openapi: 3.0.3"
          @keydown="onTextKeydown"
        />
        <p :id="hintId" class="contract-form__hint">
          Le texte JSON ou YAML, ou l'adresse du contrat. Ctrl+Entrée ajoute.
        </p>
      </template>
      <p v-if="error" :id="errorId" class="contract-form__error" role="alert">{{ error }}</p>
      <div class="contract-form__actions">
        <div class="contract-form__ways">
          <template v-if="template">
            <BaseButton @click="emit('mode', 'text')">Coller un contrat…</BaseButton>
          </template>
          <template v-else>
            <BaseButton :disabled="busy" @click="emit('file')">Fichier…</BaseButton>
            <BaseButton @click="emit('mode', 'template')">Contrat vide</BaseButton>
          </template>
        </div>
        <BaseButton @click="emit('close')">Annuler</BaseButton>
        <BaseButton variant="primary" type="submit" :disabled="value.trim() === '' || busy">
          {{ template ? "Créer le contrat" : "Ajouter" }}
        </BaseButton>
      </div>
    </form>
  </BaseDialog>
</template>

<style scoped>
.contract-form {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
}

.contract-form__label {
  font-weight: 600;
}

.contract-form__input,
.contract-form__text {
  box-sizing: border-box;
  min-height: var(--control-md);
  padding: 0.3125rem 0.625rem;
  border: 1px solid var(--color-border-strong);
  border-radius: var(--radius-md);
  font: inherit;
  color: var(--color-text);
  background: var(--color-surface);
}

.contract-form__text {
  min-height: 16rem;
  font: var(--text-body) / 1.5 var(--font-mono);
  resize: vertical;
}

.contract-form__input:focus-visible,
.contract-form__text:focus-visible {
  outline: 2px solid var(--color-focus);
  outline-offset: 1px;
}

.contract-form__hint {
  margin: 0;
  font-size: var(--text-body);
  color: var(--color-muted);
}

.contract-form__error {
  margin: 0;
  color: var(--color-danger);
  overflow-wrap: anywhere;
}

.contract-form__actions {
  display: flex;
  flex-wrap: wrap;
  justify-content: flex-end;
  gap: 0.5rem;
  margin-top: 0.5rem;
}

/* Les autres façons d'ajouter, à gauche des boutons de fin. */
.contract-form__ways {
  display: flex;
  gap: 0.5rem;
  margin-right: auto;
}
</style>
