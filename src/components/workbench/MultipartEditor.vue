<script setup lang="ts">
/**
 * Formulaire multipart (docs/plan-v3.md, lot B, 4.5-b) : Champ, Type (texte ou fichier), Valeur,
 * et une ligne prête à la saisie au bout (docs/plan-requete-allegee.md, R5). Un fichier glissé sur
 * le formulaire ajoute une partie fichier ; il est copié dans `fichiers/` du projet (R2).
 */
import { onBeforeUnmount, ref, toRaw } from "vue";

import RowRemoveButton from "@/components/ui/RowRemoveButton.vue";
import BodyFileCell from "@/components/workbench/BodyFileCell.vue";
import { useGuard } from "@/composables/useGuard";
import { useReadyRow, type TableRow } from "@/composables/useReadyRow";
import { useKnownVariables, vVariables } from "@/lib/variables";
import { useUploadsStore } from "@/stores/uploads";
import type { FormPart } from "@/types/ipc";

const props = defineProps<{ projectId: string }>();
const parts = defineModel<FormPart[]>({ required: true });

const known = useKnownVariables();
const uploads = useUploadsStore();
const guard = useGuard();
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

const { rows, edit, onFocusout, onMousedown } = useReadyRow(parts, {
  blank: () => part(false),
  isBlank: (row) => row.name === "" && row.value === "",
});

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

function labelOf(row: TableRow<FormPart>): string {
  if (row.item.name.trim() !== "") return `champ ${row.item.name}`;
  return row.ready ? "nouvelle ligne" : `ligne ${String(row.index + 1)}`;
}

function textOf(event: Event): string {
  return (event.target as HTMLInputElement).value;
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
    class="multipart"
    :class="{ 'multipart--over': over }"
    role="group"
    aria-label="Champs du formulaire multipart"
    @focusout="onFocusout"
    @mousedown="onMousedown"
    @dragover="onDragOver"
    @dragleave.self="over = false"
    @drop="onDrop"
  >
    <div class="multipart__head" aria-hidden="true">
      <span class="multipart__title">Champ</span>
      <span>Type</span>
      <span>Valeur</span>
    </div>
    <!-- La clé est l'objet de la ligne : la ligne prête garde son champ en entrant dans la liste. -->
    <div
      v-for="row in rows"
      :key="keyOf(row.item)"
      class="multipart__row"
      :class="{ 'multipart__row--off': !row.item.enabled }"
    >
      <input
        v-if="!row.ready"
        v-model="row.item.enabled"
        type="checkbox"
        class="multipart__check"
        :aria-label="`${row.item.enabled ? 'Désactiver' : 'Activer'} ${labelOf(row)}`"
      />
      <input
        v-variables="known"
        :value="row.item.name"
        class="multipart__input multipart__name"
        type="text"
        autocomplete="off"
        spellcheck="false"
        placeholder="Champ"
        :aria-label="row.ready ? 'Nom, nouvelle ligne' : `Nom, ligne ${String(row.index + 1)}`"
        @input="edit(row, 'name', textOf($event))"
      />
      <select
        v-if="!row.ready"
        class="multipart__kind"
        :value="row.item.file ? 'file' : 'text'"
        :aria-label="`Type, ${labelOf(row)}`"
        @change="setKind(row.item, ($event.target as HTMLSelectElement).value)"
      >
        <option value="text">texte</option>
        <option value="file">fichier</option>
      </select>
      <div class="multipart__value">
        <BodyFileCell
          v-if="row.item.file"
          v-model="row.item.value"
          :project-id="projectId"
          :label="labelOf(row)"
        />
        <input
          v-else
          v-variables="known"
          :value="row.item.value"
          class="multipart__input"
          type="text"
          autocomplete="off"
          spellcheck="false"
          :placeholder="row.ready ? 'Valeur, ou un fichier glissé' : 'Valeur'"
          :aria-label="`Valeur, ${labelOf(row)}`"
          @input="edit(row, 'value', textOf($event))"
        />
      </div>
      <RowRemoveButton
        v-if="!row.ready"
        class="multipart__remove"
        :label="`Supprimer le ${labelOf(row)}`"
        @click="remove(row.index)"
      />
    </div>
    <p class="multipart__hint">
      Un fichier glissé ici est copié dans le dossier « fichiers » du projet, partagé avec l'équipe.
    </p>
  </div>
</template>

<style scoped>
.multipart {
  display: flex;
  flex-direction: column;
  gap: 0.375rem;
  border-radius: var(--radius-md);
}

.multipart--over {
  outline: 2px dashed var(--color-accent);
  outline-offset: 4px;
}

/* Case, champ, type, valeur, retrait : les mêmes bords que `PairsEditor`. */
.multipart__head,
.multipart__row {
  display: grid;
  grid-template-columns: 1rem minmax(0, 1fr) 5.5rem minmax(0, 1.6fr) 1.5rem;
  gap: 0.25rem 0.5rem;
  align-items: center;
}

.multipart__head {
  min-height: 1.5rem;
  font-size: var(--text-small);
  font-weight: 600;
  color: var(--color-muted);
}

.multipart__title,
.multipart__name {
  grid-column: 2;
}

.multipart__value {
  display: grid;
  grid-column: 4;
  min-width: 0;
}

.multipart__remove {
  grid-column: 5;
}

.multipart__row--off .multipart__input {
  color: var(--color-muted);
}

.multipart__input {
  min-width: 0;
  min-height: var(--control-sm);
  padding: 0.1875rem 0.5rem;
  border-color: var(--color-border);
  font-family: var(--font-mono);
}

.multipart__kind {
  min-width: 0;
  min-height: var(--control-sm);
  padding-left: 0.5rem;
}

.multipart__hint {
  margin: 0.25rem 0 0;
  font-size: var(--text-small);
  color: var(--color-muted);
}
</style>
