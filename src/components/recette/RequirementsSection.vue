<script setup lang="ts">
/**
 * Section « Exigences » d'un projet dans la barre latérale (6.2, V7 lot B1) : « Toutes les
 * exigences » ouvre le référentiel (6.2-a), puis les dossiers, sans limite de profondeur, et les
 * exigences qu'ils rangent. Un clic ouvre un dossier (6.2-a bis) ou une exigence (6.2-b) ; glisser
 * une exigence ou un dossier sur un dossier l'y range (au clavier : « Déplacer vers… » de son
 * menu). Un test glissé sur une exigence la couvre (docs/plan-glisser-partout.md, GP3 ; sans
 * glisser : « Couvrir une exigence… » de son « ⋯ »). Dépliable comme toutes les sections (1.2-h) ;
 * elle s'affiche dès la première exigence, ou depuis « Plus ».
 */
import { computed, onMounted, ref } from "vue";

import SectionHeading from "@/components/ui/SectionHeading.vue";
import { useGuard } from "@/composables/useGuard";
import { useRecetteDrop } from "@/composables/useRecetteDrop";
import { useRequirementDrop } from "@/composables/useRequirementDrop";
import { vSpring } from "@/composables/useSpringOpen";
import type { RecetteTarget } from "@/lib/recetteTargets";
import { startRequirementDrag } from "@/lib/requirementDrag";
import { childFolders, folderName } from "@/lib/requirements";
import { useRequirementsStore } from "@/stores/requirements";
import type { RequirementRow } from "@/types/ipc";

const props = defineProps<{ projectId: string; projectName: string }>();

const requirements = useRequirementsStore();
const guard = useGuard();
const expanded = ref(true);
/** Dossiers dépliés (les autres sont repliés). */
const opened = ref<Set<string>>(new Set());

const view = computed(() => requirements.lists[props.projectId] ?? null);
const live = computed(
  () => (view.value?.requirements ?? []).filter((r) => r.status !== "ended").length,
);

onMounted(() => {
  if (!view.value) guard(() => requirements.load(props.projectId));
});

type Line =
  | { kind: "folder"; path: string; depth: number }
  | { kind: "requirement"; row: RequirementRow; depth: number };

const lines = computed<Line[]>(() => {
  const folders = view.value?.folders ?? [];
  const rows = view.value?.requirements ?? [];
  const out: Line[] = [];
  const visit = (folder: string, depth: number): void => {
    for (const child of childFolders(folders, folder)) {
      out.push({ kind: "folder", path: child, depth });
      if (opened.value.has(child)) visit(child, depth + 1);
    }
    for (const row of rows.filter((r) => r.folder === folder)) {
      out.push({ kind: "requirement", row, depth });
    }
  };
  visit("", 0);
  return out;
});

function toggle(path: string): void {
  const next = new Set(opened.value);
  if (next.has(path)) next.delete(path);
  else next.add(path);
  opened.value = next;
}

// --- Glisser une exigence ou un dossier sur un dossier ---------------------------------

const { over, onDragOver, onDragLeave, onDrop } = useRequirementDrop(() => props.projectId);

/** Des tests glissés sur une exigence. */
const covering = useRecetteDrop(() => props.projectId);
const whole = (id: string): RecetteTarget => ({ kind: "requirement", id, criterion: null });

function openNew(): void {
  expanded.value = true;
  guard(() => requirements.openNew(props.projectId, ""));
}
</script>

<template>
  <section
    class="reqs"
    :class="{ 'band--open': expanded }"
    :aria-label="`Exigences de ${projectName}`"
  >
    <SectionHeading
      icon="requirements"
      title="Exigences"
      :count="live"
      :expanded="expanded"
      @toggle="expanded = !expanded"
    >
      <button
        type="button"
        class="reqs__tool"
        :aria-label="`Nouvelle exigence dans ${projectName}`"
        :title="`Nouvelle exigence dans ${projectName}`"
        @click="openNew"
      >
        <svg width="14" height="14" viewBox="0 0 12 12" aria-hidden="true">
          <path d="M6 2.5v7M2.5 6h7" />
        </svg>
      </button>
    </SectionHeading>
    <ul v-if="expanded" class="reqs__list">
      <li>
        <button
          type="button"
          class="reqs__row reqs__row--all"
          :class="{ 'reqs__row--over': over === '' }"
          @click="guard(() => requirements.openList(projectId, '', true))"
          @dblclick="guard(() => requirements.openList(projectId, ''))"
          @dragover="onDragOver($event, '')"
          @dragleave="onDragLeave"
          @drop="onDrop($event, '')"
        >
          <span class="reqs__name">Toutes les exigences</span>
          <span class="reqs__count">{{ view?.requirements.length ?? 0 }}</span>
        </button>
      </li>
      <li
        v-for="problem in view?.problems ?? []"
        :key="problem.path"
        class="reqs__error"
        role="alert"
      >
        {{ problem.message }}
      </li>
      <li
        v-for="line in lines"
        :key="line.kind === 'folder' ? `d:${line.path}` : `e:${line.row.id}`"
        v-spring="
          line.kind === 'folder' && !opened.has(line.path)
            ? () => {
                toggle(line.path);
              }
            : null
        "
        class="reqs__item"
        :style="{ '--depth': line.depth }"
      >
        <template v-if="line.kind === 'folder'">
          <button
            type="button"
            class="reqs__chevron"
            :aria-expanded="opened.has(line.path)"
            :aria-label="`${opened.has(line.path) ? 'Replier' : 'Déplier'} ${folderName(line.path)}`"
            @click="toggle(line.path)"
          >
            <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true">
              <path :d="opened.has(line.path) ? 'M2 3.5 5 6.5 8 3.5' : 'M3.5 2 6.5 5 3.5 8'" />
            </svg>
          </button>
          <button
            type="button"
            class="reqs__row reqs__row--folder"
            :class="{ 'reqs__row--over': over === line.path }"
            draggable="true"
            @click="guard(() => requirements.openList(projectId, line.path, true))"
            @dblclick="guard(() => requirements.openList(projectId, line.path))"
            @dragstart="
              startRequirementDrag($event, { kind: 'folder', projectId, path: line.path })
            "
            @dragover="onDragOver($event, line.path)"
            @dragleave="onDragLeave"
            @drop="onDrop($event, line.path)"
          >
            <span class="reqs__name">{{ folderName(line.path) }}</span>
          </button>
        </template>
        <button
          v-else
          type="button"
          class="reqs__row reqs__row--requirement"
          :class="{
            'reqs__row--ended': line.row.status === 'ended',
            'reqs__row--drop': covering.isOver(whole(line.row.id)),
          }"
          draggable="true"
          :title="line.row.title"
          @click="guard(() => requirements.openRequirement(projectId, line.row.id, true))"
          @dblclick="guard(() => requirements.openRequirement(projectId, line.row.id))"
          @dragstart="
            startRequirementDrag($event, {
              kind: 'requirement',
              projectId,
              id: line.row.id,
              folder: line.row.folder,
            })
          "
          @dragover="covering.onDragOver($event, whole(line.row.id))"
          @dragleave="covering.onDragLeave"
          @drop="covering.onDrop($event, whole(line.row.id))"
        >
          <span class="reqs__id">{{ line.row.id }}</span>
          <span class="reqs__name">{{ line.row.title }}</span>
          <span v-if="line.row.status === 'ended'" class="reqs__count">terminée</span>
        </button>
      </li>
      <li v-if="(view?.requirements.length ?? 0) === 0 && (view?.folders.length ?? 0) === 0">
        <button type="button" class="reqs__add" @click="openNew">+ Nouvelle exigence</button>
      </li>
    </ul>
  </section>
</template>

<style scoped>
.reqs__tool {
  display: grid;
  place-items: center;
  width: var(--control-xs);
  height: var(--control-xs);
  padding: 0;
  border: none;
  border-radius: var(--radius-md);
  background: none;
  cursor: pointer;
}

.reqs__tool path,
.reqs__chevron path {
  fill: none;
  stroke: var(--color-muted);
  stroke-width: 1.6;
  stroke-linecap: round;
  stroke-linejoin: round;
}

.reqs__tool:hover,
.reqs__chevron:hover {
  background: var(--tree-hover);
}

/* 1.2-h : contenu de la bande, trait sous l'icône de la section ; 2 px entre deux lignes. */
.reqs__list {
  position: relative;
  display: flex;
  flex-direction: column;
  gap: 0.125rem;
  margin: 0;
  padding: 0;
  list-style: none;
}

.reqs__list::before {
  content: "";
  position: absolute;
  top: 0;
  bottom: 0;
  left: calc(var(--tree-pad) + var(--tree-indent) + 0.5rem);
  width: 1px;
  background-color: var(--tree-line);
  pointer-events: none;
}

.reqs__item {
  --depth: 0;

  position: relative;
}

.reqs__chevron {
  position: absolute;
  top: 0.125rem;
  left: calc(var(--tree-pad) + var(--tree-indent) * (2 + var(--depth)));
  z-index: 1;
  display: grid;
  place-items: center;
  width: var(--control-xs);
  height: var(--control-xs);
  margin-left: calc((var(--tree-lead) - 1.5rem) / 2);
  padding: 0;
  border: 0;
  border-radius: var(--radius-md);
  background: none;
  cursor: pointer;
}

.reqs__row,
.reqs__add {
  display: flex;
  align-items: center;
  gap: var(--tree-gap);
  width: 100%;
  min-height: var(--control-sm);
  padding: 0 var(--tree-pad) 0
    calc(
      var(--tree-pad) + var(--tree-indent) * (2 + var(--depth, 0)) + var(--tree-lead) +
        var(--tree-gap)
    );
  border: 0;
  border-radius: var(--radius-md);
  font: inherit;
  text-align: left;
  color: var(--color-text);
  background: none;
  cursor: pointer;
}

.reqs__row--folder {
  font-weight: 600;
}

.reqs__row--ended {
  color: var(--color-subtle);
}

.reqs__row--over {
  background-color: var(--color-accent-soft);
}

.reqs__row--drop {
  box-shadow: inset 0 0 0 1px var(--color-accent);
}

.reqs__add {
  color: var(--color-link);
}

.reqs__row:hover,
.reqs__add:hover {
  background: var(--tree-hover);
}

.reqs__row:focus-visible,
.reqs__add:focus-visible,
.reqs__tool:focus-visible,
.reqs__chevron:focus-visible {
  outline: 2px solid var(--color-focus);
  outline-offset: -2px;
}

.reqs__name {
  overflow: hidden;
  flex: 1;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.reqs__id {
  flex: none;
  font: var(--text-caption) var(--font-mono);
  color: var(--color-muted);
}

.reqs__count {
  font-size: var(--text-small);
  color: var(--color-muted);
}

.reqs__error {
  padding: 0.25rem var(--tree-pad) 0.25rem calc(var(--tree-pad) + var(--tree-indent) * 2);
  font-size: var(--text-small);
  color: var(--color-danger);
}
</style>
