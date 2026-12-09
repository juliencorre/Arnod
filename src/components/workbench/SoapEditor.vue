<script setup lang="ts">
/**
 * Requête SOAP (docs/plan-v5.md, lot A, écran 4.3-f) : l'enveloppe XML (le corps `xml`, avec
 * variables), les valeurs à extraire en XPath, puis les options SOAP : version, action,
 * WS-Addressing, pièces jointes MTOM ; WS-Security se règle dans l'onglet Auth. Le cœur ajoute
 * les en-têtes, l'adressage et les pièces jointes à l'envoi (R3, R5, R6) ; ce composant ne fait
 * qu'éditer le brouillon.
 */
import { computed, useId } from "vue";

import BaseButton from "@/components/ui/BaseButton.vue";
import RowRemoveButton from "@/components/ui/RowRemoveButton.vue";
import { useKnownVariables, vVariables } from "@/lib/variables";
import { useToastStore } from "@/stores/toasts";
import { useUploadsStore } from "@/stores/uploads";
import type { Body, Extraction, SoapSpec } from "@/types/ipc";

const spec = defineModel<SoapSpec>({ required: true });
const body = defineModel<Body>("body", { required: true });
const extractions = defineModel<Extraction[]>("extractions", { required: true });
const props = defineProps<{ projectId?: string }>();
const emit = defineEmits<{ auth: [] }>();

const known = useKnownVariables();
const uploads = useUploadsStore();
const toasts = useToastStore();
const ids = { envelope: useId(), version: useId(), action: useId() };

/** Enveloppe : la variante du corps qui part à l'envoi. */
const envelope = computed({
  get: () => body.value.variants[body.value.selected]?.content ?? "",
  set: (value: string) => {
    const variant = body.value.variants[body.value.selected];
    if (variant) variant.content = value;
    else
      body.value.variants.push({
        title: "",
        content: value,
        form: [],
        parts: [],
        file: "",
        contentType: "",
      });
    body.value.kind = "xml";
  },
});

function addExtraction(): void {
  extractions.value.push({ name: "", source: "//", enabled: true, scope: "runtime" });
}

function removeExtraction(index: number): void {
  extractions.value.splice(index, 1);
}

/** Nom de fichier d'un chemin : l'identifiant `cid:` de la pièce jointe (R6). */
function fileName(path: string): string {
  return path.split(/[\\/]/).at(-1) ?? path;
}

async function addAttachment(): Promise<void> {
  if (props.projectId === undefined) return;
  try {
    const picked = await uploads.pick(props.projectId);
    if (picked && !spec.value.attachments.includes(picked.path))
      spec.value.attachments.push(picked.path);
  } catch (caught) {
    toasts.show(caught instanceof Error ? caught.message : String(caught), { tone: "error" });
  }
}

function removeAttachment(index: number): void {
  spec.value.attachments.splice(index, 1);
}
</script>

<template>
  <div class="soap">
    <label :for="ids.envelope" class="soap__label">Enveloppe</label>
    <textarea
      :id="ids.envelope"
      v-model="envelope"
      v-variables="known"
      class="soap__envelope"
      spellcheck="false"
    />

    <div class="soap__sentence">
      <span class="soap__keyword">Extraire</span>
      <span v-for="(extraction, index) in extractions" :key="index" class="soap__extraction">
        <input
          v-model="extraction.name"
          class="soap__input soap__input--mono"
          type="text"
          spellcheck="false"
          :aria-label="`Variable extraite ${index + 1}`"
          placeholder="variable"
        />
        <span aria-hidden="true">←</span>
        <input
          v-model="extraction.source"
          class="soap__input soap__input--mono"
          type="text"
          spellcheck="false"
          :aria-label="`XPath extrait ${index + 1}`"
          placeholder="//creditOk"
        />
        <RowRemoveButton
          :label="`Retirer l'extraction ${extraction.name || index + 1}`"
          @click="removeExtraction(index)"
        />
      </span>
      <BaseButton @click="addExtraction">+ Extraire</BaseButton>
    </div>

    <fieldset class="soap__options">
      <legend class="soap__label">Options SOAP</legend>
      <div class="soap__row">
        <label :for="ids.version" class="soap__name">Version</label>
        <select :id="ids.version" v-model="spec.version" class="soap__select">
          <option value="1.1">SOAP 1.1</option>
          <option value="1.2">SOAP 1.2</option>
        </select>
      </div>
      <div class="soap__row">
        <label :for="ids.action" class="soap__name">Action</label>
        <input
          :id="ids.action"
          v-model="spec.action"
          v-variables="known"
          class="soap__input soap__input--mono soap__input--wide"
          type="text"
          spellcheck="false"
          placeholder="urn:service#Operation"
        />
      </div>
      <label class="soap__row soap__check">
        <input v-model="spec.addressing" type="checkbox" />
        <span class="soap__name">WS-Addressing</span>
        <span class="soap__muted">Action, MessageID et To ajoutés à l'en-tête</span>
      </label>
      <div class="soap__row soap__row--top">
        <span class="soap__name">Pièces jointes</span>
        <div class="soap__files">
          <span v-if="spec.attachments.length > 0" class="soap__muted"
            >MTOM · {{ spec.attachments.length }} fichier{{
              spec.attachments.length > 1 ? "s" : ""
            }}
            · <code>cid:nom</code> dans l'enveloppe</span
          >
          <span v-for="(path, index) in spec.attachments" :key="path" class="soap__file">
            <code :title="path">{{ fileName(path) }}</code>
            <RowRemoveButton
              :label="`Retirer la pièce jointe ${fileName(path)}`"
              @click="removeAttachment(index)"
            />
          </span>
          <BaseButton @click="addAttachment">+ Pièce jointe</BaseButton>
        </div>
      </div>
      <div class="soap__row">
        <span class="soap__name">WS-Security</span>
        <BaseButton variant="link" @click="emit('auth')">réglée dans Authentification</BaseButton>
      </div>
    </fieldset>
  </div>
</template>

<style scoped>
.soap {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
}

.soap__label {
  margin-top: 0.25rem;
  padding: 0;
  font: 600 var(--text-caption) / 1.4 var(--font-mono);
  letter-spacing: 0.05em;
  text-transform: uppercase;
  color: var(--color-muted);
}

.soap__envelope {
  box-sizing: border-box;
  width: 100%;
  min-height: 12rem;
  padding: 0.5rem 0.625rem;
  border: 1px solid var(--color-border-strong);
  border-radius: var(--radius-md);
  font: var(--editor-font-size) var(--editor-font);
  color: var(--color-text);
  background-color: var(--color-surface);
  resize: vertical;
}

.soap__envelope:focus-visible {
  outline: 2px solid var(--color-focus);
  outline-offset: 1px;
}

.soap__sentence {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.375rem;
  font-size: var(--text-body);
}

.soap__keyword {
  font: 600 var(--text-caption) / 1.4 var(--font-mono);
  letter-spacing: 0.05em;
  text-transform: uppercase;
  color: var(--color-muted);
}

.soap__extraction,
.soap__file {
  display: inline-flex;
  align-items: center;
  gap: 0.25rem;
}

.soap__options {
  display: flex;
  flex-direction: column;
  gap: 0.375rem;
  margin: 0.25rem 0 0;
  padding: 0;
  border: 0;
}

.soap__row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.5rem;
  font-size: var(--text-body);
}

.soap__row--top {
  align-items: flex-start;
}

.soap__name {
  min-width: 8rem;
  font-weight: 600;
}

.soap__check {
  cursor: pointer;
}

.soap__files {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.375rem;
}

.soap__select {
  width: auto;
}

.soap__input {
  box-sizing: border-box;
  width: 9rem;
  height: var(--control-sm);
  padding: 0 0.5rem;
  border: 1px solid var(--color-border-strong);
  border-radius: var(--radius-md);
  font-size: var(--text-body);
  color: var(--color-text);
  background-color: var(--color-surface);
}

.soap__input--mono {
  font-family: var(--font-mono);
}

.soap__input--wide {
  width: 22rem;
  max-width: 100%;
}

.soap__muted {
  color: var(--color-muted);
}
</style>
