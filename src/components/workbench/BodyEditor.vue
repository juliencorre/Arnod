<script setup lang="ts">
/**
 * Corps d'une requête (EP3 ; docs/plan-requete-allegee.md, RA4 ; écrans 5.1-b et 3.2-a3) : son type,
 * ses variantes nommées, puis son contenu, qui prend la place du volet. La variante choisie part à
 * l'envoi (R2) : « + Variante » la copie, un clic dessus propose de la renommer ou de la supprimer.
 */
import { computed, nextTick, ref, useId } from "vue";

import BaseMenu from "@/components/ui/BaseMenu.vue";
import type { MenuItem } from "@/components/ui/menu";
import BodyFileCell from "@/components/workbench/BodyFileCell.vue";
import MultipartEditor from "@/components/workbench/MultipartEditor.vue";
import PairsEditor from "@/components/workbench/PairsEditor.vue";
import { emptyVariant } from "@/lib/body";
import { useKnownVariables, vVariables } from "@/lib/variables";
import { useToastStore } from "@/stores/toasts";
import type { Body, BodyKind, BodyVariant } from "@/types/ipc";

/** Projet de la requête : les fichiers d'un corps sont rangés dans son dossier (V3, lot B). */
const props = defineProps<{ projectId?: string }>();
const body = defineModel<Body>({ required: true });

const KINDS: { id: BodyKind; label: string }[] = [
  { id: "none", label: "Aucun" },
  { id: "json", label: "JSON" },
  { id: "xml", label: "XML" },
  { id: "text", label: "Texte" },
  { id: "form", label: "Formulaire" },
  { id: "multipart", label: "Formulaire multipart" },
  { id: "file", label: "Fichier" },
];

const known = useKnownVariables();
const toasts = useToastStore();
const typeId = useId();

const current = computed<BodyVariant | null>(
  () => body.value.variants[body.value.selected] ?? body.value.variants[0] ?? null,
);
/** Variantes montrées dès qu'il y en a plusieurs, ou une nommée. */
const named = computed(
  () => body.value.variants.length > 1 || body.value.variants.some((v) => v.title !== ""),
);
const editable = computed(() => body.value.kind !== "none" && body.value.kind !== "other");

function setKind(kind: BodyKind): void {
  const value = body.value;
  value.kind = kind;
  if (kind !== "none" && value.variants.length === 0) {
    value.variants.push(emptyVariant());
  }
  if (value.selected >= value.variants.length) value.selected = 0;
}

// --- Variantes ------------------------------------------------------------------------

function titleOf(variant: BodyVariant, index: number): string {
  return variant.title || `Variante ${String(index + 1)}`;
}

/** « + Variante » : copie la variante choisie, le curseur dans son nom (X4). */
function addVariant(): void {
  const value = body.value;
  const base = current.value ?? emptyVariant();
  const first = value.variants[0];
  if (!named.value && first) first.title = "Variante 1";
  value.variants.push({
    title: `Variante ${String(value.variants.length + 1)}`,
    content: base.content,
    form: base.form.map((pair) => ({ ...pair })),
    parts: base.parts.map((part) => ({ ...part })),
    file: base.file,
    contentType: base.contentType,
  });
  value.selected = value.variants.length - 1;
  void startRename();
}

const RENAME = "rename";
const REMOVE = "remove";
const variantItems = computed<MenuItem[]>(() => [
  { id: RENAME, label: "Renommer" },
  {
    id: REMOVE,
    label: "Supprimer la variante",
    tone: "danger",
    disabled: body.value.variants.length < 2,
  },
]);

function onVariant(id: string): void {
  if (id === RENAME) void startRename();
  else if (id === REMOVE) removeVariant();
}

/** Supprime sans confirmation : la notification propose « Annuler », dans le même corps. */
function removeVariant(): void {
  const value = body.value;
  const index = value.selected;
  const [removed] = value.variants.splice(index, 1);
  value.selected = Math.max(0, index - 1);
  if (!removed) return;
  toasts.show(`Variante « ${titleOf(removed, index)} » supprimée.`, {
    action: {
      label: "Annuler",
      run: () => {
        const back = Math.min(index, value.variants.length);
        value.variants.splice(back, 0, removed);
        value.selected = back;
      },
    },
  });
}

/** Nom en cours de saisie de la variante choisie ; `null` : pas de renommage. */
const renaming = ref<string | null>(null);
const nameField = ref<HTMLInputElement[]>([]);

async function startRename(): Promise<void> {
  const variant = current.value;
  if (!variant) return;
  renaming.value = titleOf(variant, body.value.selected);
  await nextTick();
  nameField.value[0]?.focus();
  nameField.value[0]?.select();
}

function endRename(keep: boolean): void {
  const name = renaming.value?.trim() ?? "";
  renaming.value = null;
  if (keep && name !== "" && current.value) current.value.title = name;
}
</script>

<template>
  <div class="body">
    <div class="body__bar">
      <label :for="typeId" class="visually-hidden">Type de corps</label>
      <select
        :id="typeId"
        class="body__type"
        :value="body.kind"
        @change="setKind(($event.target as HTMLSelectElement).value as BodyKind)"
      >
        <option v-for="k in KINDS" :key="k.id" :value="k.id">{{ k.label }}</option>
        <option v-if="body.kind === 'other'" value="other">Autre ({{ body.other }})</option>
      </select>
      <template v-if="editable">
        <div v-if="named" class="body__variants" role="group" aria-label="Variantes du corps">
          <template v-for="(variant, index) in body.variants" :key="index">
            <button
              v-if="index !== body.selected"
              type="button"
              class="body__variant"
              aria-pressed="false"
              @click="body.selected = index"
            >
              {{ titleOf(variant, index) }}
            </button>
            <input
              v-else-if="renaming !== null"
              ref="nameField"
              v-model="renaming"
              class="body__variant-name"
              type="text"
              autocomplete="off"
              spellcheck="false"
              aria-label="Nom de la variante"
              @keydown.enter.prevent="endRename(true)"
              @keydown.esc.stop.prevent="endRename(false)"
              @blur="endRename(true)"
            />
            <BaseMenu
              v-else
              :items="variantItems"
              :label="`Variante « ${titleOf(variant, index)} »`"
              @select="onVariant"
            >
              <template #trigger="{ attrs }">
                <button v-bind="attrs" type="button" class="body__variant" aria-pressed="true">
                  {{ titleOf(variant, index) }}
                  <span class="body__variant-arrow" aria-hidden="true">▾</span>
                </button>
              </template>
            </BaseMenu>
          </template>
        </div>
        <button type="button" class="body__add" @click="addVariant">+ Variante</button>
      </template>
    </div>

    <p v-if="body.kind === 'other'" class="body__kept">
      Corps « {{ body.other }} » conservé dans le fichier ; Arnod ne l'envoie pas.
    </p>
    <!-- Une clé par type et par variante : le calque des variables d'une zone de texte ne gêne pas
         le changement, et un dépôt en cours ne se pose jamais sur une autre variante. -->
    <div
      v-else-if="editable && current"
      :key="`${body.kind}-${String(body.selected)}`"
      class="body__editor"
    >
      <MultipartEditor
        v-if="body.kind === 'multipart' && props.projectId"
        v-model="current.parts"
        :project-id="props.projectId"
      />
      <div v-else-if="body.kind === 'file' && props.projectId" class="body__file">
        <BodyFileCell v-model="current.file" :project-id="props.projectId" label="corps" />
        <label class="body__file-type">
          <span>Type</span>
          <input
            v-model="current.contentType"
            type="text"
            autocomplete="off"
            spellcheck="false"
            placeholder="déduit du nom"
          />
        </label>
      </div>
      <PairsEditor
        v-else-if="body.kind === 'form'"
        v-model="current.form"
        label="Champs du formulaire"
      />
      <textarea
        v-else
        v-model="current.content"
        v-variables="known"
        class="body__content"
        spellcheck="false"
        aria-label="Contenu du corps"
      />
    </div>
  </div>
</template>

<style scoped>
/* Le contenu prend la hauteur du volet, qui défile s'il manque de place. */
.body {
  display: flex;
  flex: 1 0 auto;
  flex-direction: column;
  gap: 0.625rem;
  min-width: 0;
}

.body__bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.375rem 0.5rem;
}

.body__type {
  min-width: 7rem;
}

.body__variants {
  display: flex;
  flex: 1 1 0;
  flex-wrap: wrap;
  gap: 0.375rem;
}

.body__variant {
  min-height: var(--control-sm);
  padding: 0 0.625rem;
  border: 1px solid var(--color-border-strong);
  border-radius: var(--radius-pill);
  font: inherit;
  font-size: var(--text-small);
  white-space: nowrap;
  color: var(--color-text);
  background: var(--color-surface);
  cursor: pointer;
}

.body__variant:hover {
  background: var(--color-chip);
}

.body__variant[aria-pressed="true"] {
  border-color: var(--color-text);
  font-weight: 600;
  background: var(--color-chip);
}

.body__variant-arrow {
  font-weight: 400;
  color: var(--color-muted);
}

.body__variant-name {
  width: 10rem;
  min-height: var(--control-sm);
  padding: 0 0.625rem;
  border-radius: var(--radius-pill);
  font-size: var(--text-small);
}

.body__add {
  min-height: var(--control-sm);
  margin-left: auto;
  padding: 0;
  border: 0;
  font: inherit;
  font-size: var(--text-body);
  font-weight: 600;
  white-space: nowrap;
  color: var(--color-link);
  background: none;
  cursor: pointer;
}

.body__add:hover {
  text-decoration: underline;
}

.body__editor {
  display: flex;
  flex: 1 0 auto;
  flex-direction: column;
  min-width: 0;
}

.body__content {
  flex: 1 0 auto;
  min-height: 11rem;
  font: var(--editor-font-size) / 1.55 var(--editor-font);
  resize: none;
}

.body__file {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  gap: 0.5rem;
  align-items: center;
}

.body__file-type {
  display: flex;
  align-items: center;
  gap: 0.375rem;
  font-size: var(--text-body);
  color: var(--color-muted);
}

.body__file-type input {
  width: 12rem;
  min-height: var(--control-sm);
  font-family: var(--font-mono);
}

.body__kept {
  margin: 0;
  font-size: var(--text-body);
  color: var(--color-muted);
}

:is(.body__type, .body__content, .body__variant, .body__variant-name, .body__add):focus-visible {
  outline: 2px solid var(--color-focus);
  outline-offset: 1px;
}
</style>
