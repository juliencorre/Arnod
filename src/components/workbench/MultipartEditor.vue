<script setup lang="ts">
/**
 * Formulaire multipart (docs/plan-v3.md, lot B, 4.5-b) : Champ, Type (texte ou fichier),
 * Valeur ; « + Champ » met le curseur dans le nom de la ligne ajoutée (X4). Un fichier glissé
 * sur le formulaire ajoute une partie fichier ; il est copié dans `fichiers/` du projet (R2).
 */
import { nextTick, onBeforeUnmount, ref, toRaw, useTemplateRef } from "vue";

import BaseButton from "@/components/ui/BaseButton.vue";
import RowRemoveButton from "@/components/ui/RowRemoveButton.vue";
import BodyFileCell from "@/components/workbench/BodyFileCell.vue";
import { useGuard } from "@/composables/useGuard";
import { useKnownVariables, vVariables } from "@/lib/variables";
import { useUploadsStore } from "@/stores/uploads";
import type { FormPart } from "@/types/ipc";

const props = defineProps<{ projectId: string }>();
const parts = defineModel<FormPart[]>({ required: true });

const known = useKnownVariables();
const uploads = useUploadsStore();
const guard = useGuard();
const root = useTemplateRef<HTMLElement>("root");
const over = ref(false);
/** Un dépôt fini après la disparition du formulaire n'est posé nulle part. */
let alive = true;
onBeforeUnmount(() => {
  alive = false;
});

/** Identité de chaque ligne, propre à l'interface (jamais écrite) : supprimer une ligne ne
 * fait pas passer sa cellule, ni un dépôt en cours, à la suivante. */
const ids = new WeakMap<FormPart, number>();
let nextId = 0;
function keyOf(row: FormPart): number {
  const raw = toRaw(row);
  let id = ids.get(raw);
  if (id === undefined) {
    nextId += 1;
    id = nextId;
    ids.set(raw, id);
  }
  return id;
}

function part(file: boolean, name = "", value = ""): FormPart {
  return { name, value, file, contentType: "", enabled: true, description: "" };
}

async function add(): Promise<void> {
  parts.value = [...parts.value, part(false)];
  await nextTick();
  const names = root.value?.querySelectorAll<HTMLInputElement>(".multipart__name");
  names?.[names.length - 1]?.focus();
}

function remove(index: number): void {
  parts.value = parts.value.filter((_, i) => i !== index);
}

function setKind(row: FormPart, kind: string): void {
  const file = kind === "file";
  if (row.file === file) return;
  row.file = file;
  row.value = "";
  row.contentType = "";
}

function labelOf(row: FormPart, index: number): string {
  return row.name.trim() === "" ? `ligne ${String(index + 1)}` : `champ ${row.name}`;
}

function onDragOver(event: DragEvent): void {
  if (event.dataTransfer?.types.includes("Files")) {
    event.preventDefault();
    over.value = true;
  }
}

function onDrop(event: DragEvent): void {
  over.value = false;
  const dropped = Array.from(event.dataTransfer?.files ?? []);
  if (dropped.length === 0) return;
  event.preventDefault();
  guard(async () => {
    for (const file of dropped) {
      const stored = await uploads.drop(props.projectId, file);
      if (!alive) return;
      const base = file.name.replace(/\.[^.]*$/, "");
      parts.value = [...parts.value, part(true, base, stored.path)];
    }
  });
}
</script>

<template>
  <div
    ref="root"
    class="multipart"
    :class="{ 'multipart--over': over }"
    role="group"
    aria-label="Champs du formulaire multipart"
    @dragover="onDragOver"
    @dragleave.self="over = false"
    @drop="onDrop"
  >
    <div v-if="parts.length > 0" class="multipart__head" aria-hidden="true">
      <span />
      <span>Champ</span>
      <span>Type</span>
      <span>Valeur</span>
      <span />
    </div>
    <div
      v-for="(row, index) in parts"
      :key="keyOf(row)"
      class="multipart__row"
      :class="{ 'multipart__row--off': !row.enabled }"
    >
      <input
        v-model="row.enabled"
        type="checkbox"
        class="multipart__check"
        :aria-label="`${row.enabled ? 'Désactiver' : 'Activer'} ${labelOf(row, index)}`"
      />
      <input
        v-model="row.name"
        v-variables="known"
        class="multipart__input multipart__name"
        type="text"
        autocomplete="off"
        spellcheck="false"
        placeholder="Nom"
        :aria-label="`Nom, ligne ${String(index + 1)}`"
      />
      <select
        class="multipart__kind"
        :value="row.file ? 'file' : 'text'"
        :aria-label="`Type, ${labelOf(row, index)}`"
        @change="setKind(row, ($event.target as HTMLSelectElement).value)"
      >
        <option value="text">texte</option>
        <option value="file">fichier</option>
      </select>
      <div v-if="row.file" class="multipart__value">
        <BodyFileCell v-model="row.value" :project-id="projectId" :label="labelOf(row, index)" />
      </div>
      <div v-else class="multipart__value">
        <input
          v-model="row.value"
          v-variables="known"
          class="multipart__input"
          type="text"
          autocomplete="off"
          spellcheck="false"
          placeholder="Valeur"
          :aria-label="`Valeur, ${labelOf(row, index)}`"
        />
      </div>
      <RowRemoveButton :label="`Supprimer le ${labelOf(row, index)}`" @click="remove(index)" />
    </div>
    <div class="multipart__foot">
      <BaseButton @click="add">+ Champ</BaseButton>
    </div>
    <p class="multipart__hint">
      Glisser un fichier depuis l'explorateur l'ajoute. Il est copié dans le dossier « fichiers » du
      projet et partagé avec l'équipe, comme les tests ; un fichier hors du projet est signalé.
    </p>
  </div>
</template>

<style scoped>
.multipart {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
  border-radius: var(--radius-md);
}

.multipart--over {
  outline: 2px dashed var(--color-accent);
  outline-offset: 4px;
}

.multipart__head,
.multipart__row {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) 6.5rem minmax(0, 1.6fr) auto;
  gap: 0.25rem 0.5rem;
  align-items: center;
}

.multipart__head {
  font-size: var(--text-caption);
  font-weight: 600;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  color: var(--color-muted);
}

.multipart__row {
  padding-bottom: 0.5rem;
  border-bottom: 1px solid var(--color-border);
}

.multipart__row--off .multipart__input {
  color: var(--color-muted);
}

.multipart__input,
.multipart__kind {
  min-width: 0;
  box-sizing: border-box;
  min-height: var(--control-sm);
  padding: 0.1875rem 0.5rem;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-md);
  font: inherit;
  font-size: var(--text-body);
  color: var(--color-text);
  background-color: var(--color-surface);
}

.multipart__value {
  display: grid;
  min-width: 0;
}

.multipart__name {
  font-family: var(--font-mono);
}

.multipart__foot {
  display: flex;
}

.multipart__hint {
  margin: 0;
  font-size: var(--text-small);
  color: var(--color-muted);
}
</style>
