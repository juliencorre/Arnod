<script setup lang="ts">
/**
 * Exigences d'une page, à gauche (docs/plan-recette-courte.md, RE8 ; 6.2-a, 6.2-a bis) : sous chaque
 * dossier, une ligne par exigence, avec sa couverture ou son dernier échec.
 * - Le titre d'un dossier ouvre sa page. Une ligne déposée sur un autre dossier y est rangée ; sans la
 *   glisser, « Déplacer vers… » est dans son « ⋯ ».
 * - Un test déposé sur une ligne couvre son exigence (docs/plan-glisser-partout.md, GP3).
 * - ↑ ↓, Début et Fin passent d'une ligne à l'autre.
 * Affichage seulement : `lib/requirementList` donne les lignes.
 */
import { computed, useId, useTemplateRef } from "vue";

import ItemRow from "@/components/ui/ItemRow.vue";
import { useRecetteDrop } from "@/composables/useRecetteDrop";
import { useRequirementDrop } from "@/composables/useRequirementDrop";
import { useRowKeys } from "@/composables/useRowKeys";
import type { RecetteTarget } from "@/lib/recetteTargets";
import { draggedRequirement, startRequirementDrag } from "@/lib/requirementDrag";
import type { RequirementGroup, RequirementItem } from "@/lib/requirementList";
import { within } from "@/lib/requirements";

const props = defineProps<{
  projectId: string;
  groups: readonly RequirementGroup[];
  /** Ligne montrée à droite. */
  shown: string | null;
}>();
const emit = defineEmits<{ choose: [id: string]; openFolder: [folder: string] }>();

const uid = useId();
const list = useTemplateRef<HTMLElement>("list");
const ids = computed(() => props.groups.flatMap((group) => group.items.map((item) => item.id)));
const { stop, onKeydown, focusShown } = useRowKeys({
  list: () => list.value,
  ids: () => ids.value,
  shown: () => props.shown,
  choose: (id) => {
    emit("choose", id);
  },
});

defineExpose({ focusShown });

// --- Ranger une ligne dans un autre dossier -----------------------------------------------------

const { over, onDragOver, onDragLeave, onDrop } = useRequirementDrop(() => props.projectId);

function onDragStart(event: DragEvent, { id, folder }: RequirementItem): void {
  if (folder === null) return;
  startRequirementDrag(event, { kind: "requirement", projectId: props.projectId, id, folder });
}

/** Un groupe montre aussi ses sous-dossiers : ce qui s'y trouve déjà ne remonte pas d'un niveau. */
function isInside(group: RequirementGroup): boolean {
  const item = draggedRequirement();
  if (item === null || !group.opens) return false;
  return within(item.kind === "folder" ? item.path : item.folder, group.folder);
}

// --- Un test déposé sur une ligne ---------------------------------------------------------------

const covering = useRecetteDrop(() => props.projectId);
const whole = ({ id }: RequirementItem): RecetteTarget => ({
  kind: "requirement",
  id,
  criterion: null,
});
/** Une exigence en cours d'écriture ne se couvre pas encore. */
const isCreated = (item: RequirementItem): boolean => item.folder !== null;
</script>

<template>
  <div ref="list" class="reqlist">
    <section
      v-for="(group, at) in groups"
      :key="group.folder"
      class="reqlist__group"
      :class="{ 'reqlist__group--over': over === group.folder }"
      @dragover="!isInside(group) && onDragOver($event, group.folder)"
      @dragleave="onDragLeave"
      @drop="!isInside(group) && onDrop($event, group.folder)"
    >
      <h3 v-if="group.title" :id="`${uid}-${at}`" class="caption reqlist__title">
        <button
          v-if="group.opens"
          type="button"
          class="reqlist__folder"
          :title="`Ouvrir le dossier ${group.title}`"
          @click="emit('openFolder', group.folder)"
        >
          {{ group.title }}
        </button>
        <template v-else>{{ group.title }}</template>
      </h3>
      <ul
        v-if="group.items.length > 0"
        class="reqlist__rows"
        :aria-labelledby="group.title ? `${uid}-${at}` : undefined"
        :aria-label="group.title ? undefined : 'Exigences'"
      >
        <li v-for="item in group.items" :key="item.id">
          <ItemRow
            class="reqlist__row"
            :class="{ 'reqlist__row--drop': covering.isOver(whole(item)) }"
            :title="item.title"
            :code="item.code"
            :note="item.note"
            :shown="shown === item.id"
            :muted="item.ended"
            :data-item="item.id"
            :tabindex="stop === item.id ? 0 : -1"
            :draggable="isCreated(item)"
            @click="emit('choose', item.id)"
            @keydown="onKeydown($event, item.id)"
            @dragstart="onDragStart($event, item)"
            @dragover="isCreated(item) && covering.onDragOver($event, whole(item))"
            @dragleave="covering.onDragLeave"
            @drop="isCreated(item) && covering.onDrop($event, whole(item))"
          >
            <template #end>
              <span v-if="item.critical" class="reqlist__critical">Critique</span>
              {{ " " }}
              <span
                v-if="item.mark"
                class="reqlist__mark"
                :class="`reqlist__mark--${item.mark.tone}`"
                :title="item.mark.text"
                ><span aria-hidden="true">{{ item.mark.mark }}</span
                ><span class="visually-hidden">{{ item.mark.text }}</span></span
              >
              <span v-else-if="item.ended" class="reqlist__ended">Terminée</span>
            </template>
          </ItemRow>
        </li>
      </ul>
      <p v-else class="reqlist__none">Aucune exigence</p>
    </section>
  </div>
</template>

<style scoped>
.reqlist {
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
}

.reqlist__group {
  border-radius: var(--radius-md);
}

.reqlist__group--over {
  background-color: var(--color-accent-soft);
}

.reqlist__title {
  display: flex;
  align-items: center;
  min-height: var(--control-xs);
  margin: 0 0 0.125rem;
  padding: 0 0.625rem;
}

.reqlist__folder {
  min-height: var(--control-xs);
  padding: 0;
  border: 0;
  border-radius: var(--radius-sm);
  font: inherit;
  text-align: left;
  color: inherit;
  background: none;
  cursor: pointer;
}

.reqlist__folder:hover {
  text-decoration: underline;
}

.reqlist__folder:focus-visible {
  outline: 2px solid var(--color-focus);
}

.reqlist__rows {
  display: flex;
  flex-direction: column;
  gap: 0.125rem;
  margin: 0;
  padding: 0;
  list-style: none;
}

/* La première ligne d'un dossier revient dans la vue avec son titre. */
.reqlist__rows > :first-child > .reqlist__row {
  scroll-margin-top: calc(var(--control-xs) + 0.125rem);
}

.reqlist__row--drop {
  box-shadow: inset 0 0 0 1px var(--color-accent);
}

.reqlist__critical {
  flex: none;
  font-size: var(--text-small);
  font-weight: 600;
  color: var(--color-danger);
}

.reqlist__mark {
  flex: none;
  width: 0.875rem;
  text-align: center;
}

.reqlist__mark--success {
  color: var(--color-success);
}

.reqlist__mark--danger {
  color: var(--color-danger);
}

.reqlist__mark--link {
  color: var(--color-link);
}

.reqlist__mark--muted {
  color: var(--color-muted);
}

.reqlist__ended,
.reqlist__none {
  font-size: var(--text-small);
  color: var(--color-muted);
}

.reqlist__ended {
  flex: none;
}

.reqlist__none {
  margin: 0;
  padding: 0 0.625rem;
}
</style>
