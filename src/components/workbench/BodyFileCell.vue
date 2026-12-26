<script setup lang="ts">
/**
 * Fichier d'un corps (docs/plan-v3.md, lot B, 4.5-b) : type, nom et taille du fichier, signalé
 * s'il est introuvable (l'envoi serait refusé, R3) ou hors du projet (R2) ; « Choisir… » ouvre
 * le sélecteur du système, un fichier glissé sur la cellule le remplace.
 */
import { computed, onBeforeUnmount, ref, watch } from "vue";

import { useGuard } from "@/composables/useGuard";
import { useUploadsStore } from "@/stores/uploads";

const props = defineProps<{ projectId: string; label: string }>();
const path = defineModel<string>({ required: true });

const uploads = useUploadsStore();
const guard = useGuard();
const over = ref(false);
/** Un choix ou un dépôt fini après la disparition de la cellule n'est posé nulle part. */
let alive = true;
onBeforeUnmount(() => {
  alive = false;
});

const file = computed(() => uploads.get(props.projectId, path.value));
/** Extension en capitales (« PDF »), pastille du type de fichier. */
const badge = computed(() => {
  const name = path.value.split(/[\\/]/).pop() ?? "";
  const dot = name.lastIndexOf(".");
  return dot > 0 ? name.slice(dot + 1, dot + 5).toUpperCase() : "";
});
const name = computed(() => file.value?.name ?? path.value.split(/[\\/]/).pop() ?? "");
const missing = computed(
  () => path.value !== "" && file.value !== undefined && file.value.size === undefined,
);

watch(
  () => [props.projectId, path.value] as const,
  ([projectId, current]) => {
    // Relu à chaque affichage : un fichier supprimé ou rétabli hors d'Arnod est vu tel qu'il est.
    if (current !== "") {
      void uploads.describe(projectId, [current]).catch(() => undefined);
    }
  },
  { immediate: true },
);

function choose(): void {
  guard(async () => {
    const picked = await uploads.pick(props.projectId);
    if (picked && alive) path.value = picked.path;
  });
}

function onDrop(event: DragEvent): void {
  over.value = false;
  const dropped = event.dataTransfer?.files[0];
  if (!dropped) return;
  event.preventDefault();
  event.stopPropagation();
  guard(async () => {
    const stored = await uploads.drop(props.projectId, dropped);
    uploads.announce([stored.name]);
    if (alive) path.value = stored.path;
  });
}

function onDragOver(event: DragEvent): void {
  if (event.dataTransfer?.types.includes("Files")) {
    event.preventDefault();
    over.value = true;
  }
}
</script>

<template>
  <div
    class="file"
    :class="{ 'file--over': over, 'file--filled': path !== '' }"
    @dragover="onDragOver"
    @dragleave="over = false"
    @drop="onDrop"
  >
    <template v-if="path !== ''">
      <span v-if="badge" class="file__badge" aria-hidden="true">{{ badge }}</span>
      <span class="file__name" :title="path">{{ name }}</span>
      <span v-if="missing" class="file__warn">introuvable</span>
      <span v-else-if="file" class="file__size">{{ file.sizeLabel }}</span>
      <span v-if="file?.outside" class="file__warn" :title="path">hors du projet</span>
    </template>
    <span v-else class="file__empty">Aucun fichier</span>
    <button
      type="button"
      class="file__choose"
      :aria-label="path === '' ? `Choisir le fichier, ${label}` : `Changer le fichier, ${label}`"
      @click="choose"
    >
      Choisir…
    </button>
  </div>
</template>

<style scoped>
.file {
  position: relative;
  display: flex;
  align-items: center;
  gap: 0.5rem;
  min-width: 0;
  min-height: var(--control-sm);
  padding: 0 0.25rem 0 0.5rem;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-md);
  background-color: var(--color-surface);
}

.file--over {
  border-color: var(--color-accent);
  background-color: var(--color-accent-soft);
}

.file__badge {
  flex: none;
  padding: 0 0.3125rem;
  border-radius: var(--radius-sm);
  font-family: var(--font-mono);
  font-size: var(--text-caption);
  font-weight: 600;
  color: var(--color-muted);
  background-color: var(--color-chip);
}

.file__name {
  min-width: 0;
  overflow: hidden;
  font-size: var(--text-body);
  text-overflow: ellipsis;
  white-space: nowrap;
  color: var(--color-text);
}

.file__size,
.file__empty {
  flex: none;
  font-size: var(--text-small);
  color: var(--color-muted);
}

.file__warn {
  flex: none;
  font-size: var(--text-small);
  font-weight: 600;
  color: var(--color-danger);
}

.file__choose {
  flex: none;
  min-height: var(--control-xs);
  margin-left: auto;
  padding: 0 0.5rem;
  border: 0;
  border-radius: var(--radius-sm);
  font: inherit;
  font-size: var(--text-small);
  color: var(--color-muted);
  background: none;
  cursor: pointer;
}

/* Fichier choisi : « Choisir… » ne prend sa place qu'au survol ou au focus (le nom d'abord). */
.file--filled:not(:hover, :focus-within) .file__choose {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip-path: inset(50%);
  white-space: nowrap;
}

.file__choose:hover,
.file__choose:focus-visible {
  color: var(--color-text);
  background-color: var(--color-chip);
}
</style>
