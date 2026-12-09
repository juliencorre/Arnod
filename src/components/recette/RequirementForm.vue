<script setup lang="ts">
/**
 * Fiche d'une exigence (V7 lot B1) : intitulé, description, critères d'acceptation (⋮⋮ réordonne,
 * glisser ou ↑ ↓ sur la poignée ; × retire ; « + Critère »), type, criticité, dossier, source et
 * endpoints concernés. Sert à « Nouvelle exigence » (6.2-a ter) et à « Modifier » (6.2-b ter) ;
 * l'identifiant d'un critère gardé ne change jamais, un nouveau prend le suivant (R5), calculé
 * par le cœur à l'enregistrement.
 */
import { computed, nextTick, useId, useTemplateRef } from "vue";

import BaseButton from "@/components/ui/BaseButton.vue";
import RowRemoveButton from "@/components/ui/RowRemoveButton.vue";
import {
  CRITICALITIES,
  CRITICALITY_LABELS,
  KINDS,
  KIND_LABELS,
  criterionLabels,
  folderLabel,
} from "@/lib/requirements";
import type { Requirement, RequirementDraft } from "@/types/ipc";

const props = defineProps<{
  requirement: Requirement | null;
  folders: string[];
}>();
const draft = defineModel<RequirementDraft>({ required: true });
defineSlots<{ side?(): unknown; head?(): unknown; aside?(): unknown }>();

const ids = {
  title: useId(),
  description: useId(),
  criteria: useId(),
  criteriaHint: useId(),
  handleHint: useId(),
  folder: useId(),
  source: useId(),
  endpoints: useId(),
};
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
    <div class="reqform__main">
      <slot name="head" />
      <div class="reqform__field">
        <label :for="ids.title">Intitulé</label>
        <input
          :id="ids.title"
          :value="draft.title"
          class="reqform__title"
          type="text"
          autocomplete="off"
          @input="update({ title: ($event.target as HTMLInputElement).value })"
        />
      </div>
      <div class="reqform__field">
        <label :for="ids.description">Description</label>
        <textarea
          :id="ids.description"
          :value="draft.description"
          rows="3"
          @input="update({ description: ($event.target as HTMLTextAreaElement).value })"
        />
      </div>
      <div class="reqform__field">
        <span :id="ids.criteria" class="reqform__label">
          Critères d'acceptation
          <span :id="ids.criteriaHint" class="reqform__hint">
            chacun garde son identifiant ; un identifiant retiré n'est pas réutilisé
          </span>
        </span>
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
      <slot name="side" />
    </div>
    <div class="reqform__aside">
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
      <fieldset class="reqform__choices">
        <legend>Type</legend>
        <label v-for="k in KINDS" :key="k">
          <input
            type="radio"
            name="reqform-type"
            :value="k"
            :checked="draft.type === k"
            @change="update({ type: k })"
          />
          {{ KIND_LABELS[k] }}
        </label>
      </fieldset>
      <fieldset class="reqform__choices">
        <legend>Criticité</legend>
        <label v-for="k in CRITICALITIES" :key="k">
          <input
            type="radio"
            name="reqform-criticality"
            :value="k"
            :checked="draft.criticality === k"
            @change="update({ criticality: k })"
          />
          {{ CRITICALITY_LABELS[k] }}
        </label>
      </fieldset>
      <slot name="aside" />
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
</template>

<style scoped>
.reqform {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 18rem;
  gap: 1.5rem;
  align-items: start;
}

.reqform__main,
.reqform__aside {
  display: flex;
  flex-direction: column;
  gap: 0.875rem;
  min-width: 0;
}

.reqform__field {
  display: flex;
  flex-direction: column;
  gap: 0.25rem;
}

.reqform__field > label,
.reqform__label,
.reqform__choices legend {
  font-size: var(--text-small);
  color: var(--color-muted);
}

.reqform__hint {
  margin-left: 0.5rem;
  color: var(--color-subtle);
}

.reqform input[type="text"],
.reqform textarea {
  box-sizing: border-box;
  width: 100%;
  min-height: var(--control-md);
  padding: 0.3125rem 0.625rem;
  border: 1px solid var(--color-border-strong);
  border-radius: var(--radius-md);
  font: inherit;
  color: var(--color-text);
  background: var(--color-surface);
}

.reqform textarea {
  resize: vertical;
}

.reqform__title {
  font-weight: 600;
}

.reqform input:focus-visible,
.reqform textarea:focus-visible,
.reqform__handle:focus-visible {
  outline: 2px solid var(--color-focus);
  outline-offset: 1px;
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
  min-width: 1.5rem;
  min-height: 1.5rem;
  padding: 0;
  border: 0;
  border-radius: var(--radius-sm);
  background: none;
  font: inherit;
  color: var(--color-muted);
  cursor: grab;
}

.reqform__cid {
  flex: none;
  width: 2rem;
  font: 600 var(--text-small) var(--font-mono);
  color: var(--color-muted);
}

.reqform__choices {
  display: flex;
  flex-wrap: wrap;
  gap: 0.25rem 0.875rem;
  margin: 0;
  padding: 0;
  border: 0;
}

.reqform__choices legend {
  width: 100%;
  margin-bottom: 0.25rem;
  padding: 0;
}

.reqform__choices label {
  display: flex;
  align-items: center;
  gap: 0.25rem;
}
</style>
