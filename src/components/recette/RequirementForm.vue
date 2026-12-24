<script setup lang="ts">
/**
 * Fiche d'une exigence (V7 lot B1), sous la barre qui porte son intitulé : description, critères
 * d'acceptation (⋮⋮ réordonne, glisser ou ↑ ↓ sur la poignée ; × retire ; « + Critère »), dossier,
 * type, criticité, source et endpoints concernés. Sert à « Nouvelle exigence » (6.2-a ter) et à
 * « Modifier » (6.2-b ter) ; l'identifiant d'un critère gardé ne change jamais, un nouveau prend le
 * suivant (R5), calculé par le cœur à l'enregistrement. `side` : ce que demande la modification ;
 * `aside` : ce qui se fixe à la création, à côté du dossier. Les champs courts vont par deux quand la
 * place le permet.
 */
import { computed, nextTick, useId, useTemplateRef } from "vue";

import BaseButton from "@/components/ui/BaseButton.vue";
import RowRemoveButton from "@/components/ui/RowRemoveButton.vue";
import SegmentedControl from "@/components/ui/SegmentedControl.vue";
import {
  CRITICALITIES,
  CRITICALITY_LABELS,
  KINDS,
  KIND_LABELS,
  criterionLabels,
  folderLabel,
} from "@/lib/requirements";
import type { Requirement, RequirementDraft } from "@/types/ipc";

const props = withDefaults(
  defineProps<{
    requirement: Requirement | null;
    folders: string[];
    /** Niveau des titres : `h4` sous la barre d'un détail. */
    level?: "h3" | "h4";
  }>(),
  { level: "h3" },
);
const draft = defineModel<RequirementDraft>({ required: true });
defineSlots<{ side?(): unknown; aside?(): unknown }>();

const ids = {
  description: useId(),
  criteria: useId(),
  handleHint: useId(),
  folder: useId(),
  source: useId(),
  endpoints: useId(),
};
const TYPES = KINDS.map((id) => ({ id, label: KIND_LABELS[id] }));
const LEVELS = CRITICALITIES.map((id) => ({ id, label: CRITICALITY_LABELS[id] }));
const labels = computed(() => criterionLabels(props.requirement, draft.value));
const list = useTemplateRef<HTMLElement>("list");

function update(change: Partial<RequirementDraft>): void {
  draft.value = { ...draft.value, ...change };
}

function setCriterion(index: number, text: string): void {
  update({ criteria: draft.value.criteria.map((c, i) => (i === index ? { ...c, text } : c)) });
}

async function addCriterion(): Promise<void> {
  update({ criteria: [...draft.value.criteria, { id: null, text: "" }] });
  await nextTick();
  const inputs = list.value?.querySelectorAll<HTMLInputElement>("input");
  inputs?.[inputs.length - 1]?.focus();
}

function removeCriterion(index: number): void {
  update({ criteria: draft.value.criteria.filter((_, i) => i !== index) });
}

function moveCriterion(from: number, to: number): void {
  const criteria = [...draft.value.criteria];
  const [item] = criteria.splice(from, 1);
  if (!item) return;
  criteria.splice(Math.max(0, Math.min(to, criteria.length)), 0, item);
  update({ criteria });
}

async function onHandleKey(event: KeyboardEvent, index: number): Promise<void> {
  const delta = event.key === "ArrowUp" ? -1 : event.key === "ArrowDown" ? 1 : 0;
  if (delta === 0) return;
  event.preventDefault();
  const to = index + delta;
  if (to < 0 || to >= draft.value.criteria.length) return;
  moveCriterion(index, to);
  await nextTick();
  list.value?.querySelectorAll<HTMLElement>(".reqform__handle")[to]?.focus();
}

let dragged: number | null = null;

function onDragStart(event: DragEvent, index: number): void {
  dragged = index;
  event.dataTransfer?.setData("text/plain", String(index));
  if (event.dataTransfer) event.dataTransfer.effectAllowed = "move";
}

function onDrop(event: DragEvent, index: number): void {
  if (dragged === null) return;
  event.preventDefault();
  moveCriterion(dragged, index);
  dragged = null;
}

const endpoints = computed({
  get: () => draft.value.endpoints.join(", "),
  set: (text: string) => {
    update({
      endpoints: text
        .split(",")
        .map((e) => e.trim())
        .filter(Boolean),
    });
  },
});
</script>

<template>
  <div class="reqform">
    <div class="reqform__column">
      <div class="reqform__field">
        <label :for="ids.description">Description</label>
        <textarea
          :id="ids.description"
          :value="draft.description"
          rows="3"
          @input="update({ description: ($event.target as HTMLTextAreaElement).value })"
        />
      </div>
      <component :is="level" :id="ids.criteria" class="page__part">
        Critères d'acceptation
      </component>
      <p :id="ids.handleHint" class="visually-hidden">
        Flèches haut et bas pour déplacer le critère ; glisser pour réordonner.
      </p>
      <ol ref="list" class="reqform__criteria" :aria-labelledby="ids.criteria">
        <li
          v-for="(c, index) in draft.criteria"
          :key="c.id ?? `n${index}`"
          class="reqform__criterion"
          @dragover.prevent
          @drop="onDrop($event, index)"
        >
          <button
            type="button"
            class="reqform__handle"
            draggable="true"
            :aria-label="`Déplacer ${labels[index] ?? ''}`"
            :aria-describedby="ids.handleHint"
            @dragstart="onDragStart($event, index)"
            @keydown="onHandleKey($event, index)"
          >
            ⋮⋮
          </button>
          <span class="reqform__cid">{{ labels[index] }}</span>
          <input
            :value="c.text"
            type="text"
            autocomplete="off"
            :aria-label="`Critère ${labels[index] ?? ''}`"
            @input="setCriterion(index, ($event.target as HTMLInputElement).value)"
          />
          <RowRemoveButton
            :label="`Retirer le critère ${labels[index] ?? ''}`"
            @click="removeCriterion(index)"
          />
        </li>
      </ol>
      <div>
        <BaseButton @click="addCriterion">+ Critère</BaseButton>
      </div>
    </div>
    <div class="reqform__column">
      <slot name="side" />
      <div class="reqform__pairs">
        <div class="reqform__field">
          <label :for="ids.folder">Dossier</label>
          <select
            :id="ids.folder"
            :value="draft.folder"
            @change="update({ folder: ($event.target as HTMLSelectElement).value })"
          >
            <option value="">Exigences (racine)</option>
            <option v-for="f in folders" :key="f" :value="f">{{ folderLabel(f) }}</option>
          </select>
        </div>
        <slot name="aside" />
      </div>
      <div class="reqform__choices">
        <div class="reqform__field">
          <span class="field-label" aria-hidden="true">Type</span>
          <SegmentedControl
            :model-value="draft.type"
            class="reqform__type"
            label="Type"
            :options="TYPES"
            @update:model-value="update({ type: $event })"
          />
        </div>
        <div class="reqform__field">
          <span class="field-label" aria-hidden="true">Criticité</span>
          <SegmentedControl
            :model-value="draft.criticality"
            class="reqform__criticality"
            label="Criticité"
            :options="LEVELS"
            @update:model-value="update({ criticality: $event })"
          />
        </div>
      </div>
      <div class="reqform__pairs">
        <div class="reqform__field">
          <label :for="ids.source">Source · facultatif</label>
          <input
            :id="ids.source"
            :value="draft.source"
            type="text"
            autocomplete="off"
            placeholder="SFD Paiement · §4.2"
            @input="update({ source: ($event.target as HTMLInputElement).value })"
          />
        </div>
        <div class="reqform__field">
          <label :for="ids.endpoints">Endpoints concernés · facultatif</label>
          <input
            :id="ids.endpoints"
            v-model.lazy="endpoints"
            type="text"
            autocomplete="off"
            placeholder="POST /payments, GET /payments/{id}"
          />
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.reqform {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 22rem), 1fr));
  gap: 1rem 1.5rem;
  align-items: start;
}

.reqform__column {
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
  min-width: 0;
}

/* Deux par deux, et l'un sous l'autre quand la place manque. */
.reqform__pairs {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, max(13rem, 50% - 0.375rem)), 1fr));
  gap: 0.75rem;
}

.reqform__choices {
  display: flex;
  flex-wrap: wrap;
  gap: 0.75rem;
}

.reqform__field {
  display: flex;
  flex-direction: column;
  gap: 0.25rem;
  align-items: start;
  min-width: 0;
}

.reqform :is(input[type="text"], select, textarea) {
  box-sizing: border-box;
  width: 100%;
}

.reqform textarea {
  resize: vertical;
}

.reqform__criteria {
  display: flex;
  flex-direction: column;
  gap: 0.375rem;
  margin: 0;
  padding: 0;
  list-style: none;
}

.reqform__criterion {
  display: flex;
  align-items: center;
  gap: 0.5rem;
}

.reqform__handle {
  display: inline-grid;
  place-items: center;
  min-width: var(--control-xs);
  min-height: var(--control-xs);
  padding: 0;
  border: 0;
  border-radius: var(--radius-sm);
  background: none;
  color: var(--color-muted);
  cursor: grab;
}

.reqform__handle:focus-visible {
  outline: 2px solid var(--color-focus);
  outline-offset: 1px;
}

.reqform__cid {
  flex: none;
  width: 2rem;
  font: 600 var(--text-small) var(--font-mono);
  color: var(--color-muted);
}
</style>
