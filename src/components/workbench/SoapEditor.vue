<script setup lang="ts">
/**
 * Requête SOAP (docs/plan-v5.md, lot A, écran 4.3-f) : l'enveloppe XML (le corps `xml`, avec
 * variables), qui prend la hauteur du volet, puis les options SOAP : version, action,
 * WS-Addressing, pièces jointes MTOM ; WS-Security se règle dans l'onglet Auth. Les valeurs à
 * extraire en XPath sont dans « Variables », à côté de la réponse qu'elles lisent. Le cœur ajoute
 * les en-têtes, l'adressage et les pièces jointes à l'envoi (R3, R5, R6) ; ce composant ne fait
 * qu'éditer le brouillon.
 */
import { computed, useId } from "vue";

import BaseButton from "@/components/ui/BaseButton.vue";
import RowRemoveButton from "@/components/ui/RowRemoveButton.vue";
import { useKnownVariables, vVariables } from "@/lib/variables";
import { useToastStore } from "@/stores/toasts";
import { useUploadsStore } from "@/stores/uploads";
import type { Body, SoapSpec } from "@/types/ipc";

const spec = defineModel<SoapSpec>({ required: true });
const body = defineModel<Body>("body", { required: true });
const props = defineProps<{ projectId?: string }>();
const emit = defineEmits<{ auth: [] }>();

const known = useKnownVariables();
const uploads = useUploadsStore();
const toasts = useToastStore();
const ids = { version: useId(), action: useId() };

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
    <textarea
      v-model="envelope"
      v-variables="known"
      class="soap__envelope"
      spellcheck="false"
      aria-label="Enveloppe"
    />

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
          class="soap__action"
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
/* L'enveloppe prend la hauteur du volet, qui défile s'il manque de place. */
.soap {
  display: flex;
  flex: 1 0 auto;
  flex-direction: column;
  gap: 0.75rem;
  min-width: 0;
}

.soap__envelope {
  flex: 1 0 auto;
  min-height: 12rem;
  padding: 0.5rem 0.625rem;
  font: var(--editor-font-size) / 1.55 var(--editor-font);
  resize: none;
}

.soap__label {
  margin-bottom: 0.375rem;
  padding: 0;
  font-size: var(--text-small);
  font-weight: 600;
  line-height: 1.4;
  color: var(--color-muted);
}

.soap__file {
  display: inline-flex;
  align-items: center;
  gap: 0.25rem;
}

.soap__options {
  display: flex;
  flex-direction: column;
  gap: 0.375rem;
  margin: 0;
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
  min-height: var(--control-sm);
}

.soap__action {
  flex: 1 1 12rem;
  min-width: 0;
  min-height: var(--control-sm);
  font-family: var(--font-mono);
}

.soap__muted {
  color: var(--color-muted);
}
</style>
