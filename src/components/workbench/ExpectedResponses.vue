<script setup lang="ts">
/**
 * Réponses attendues d'un endpoint (EP8, EP9 ; écrans 3.2-a2 et 3.2-a3) : exemples complets (code,
 * texte, nom, description, en-têtes, corps) enregistrés dans le fichier OpenCollection. Ajouter,
 * dupliquer, supprimer avec « Annuler », modifier.
 *
 * Étude des parcours (S6, X3) : la dernière réponse reçue se garde par « Garder comme réponse
 * attendue », dans le « ⋯ » de la réponse ; l'aide n'est plus que celle de la liste vide.
 */
import { computed, ref, useId, watch } from "vue";

import BaseButton from "@/components/ui/BaseButton.vue";
import RowRemoveButton from "@/components/ui/RowRemoveButton.vue";
import { useReadyRow, type TableRow } from "@/composables/useReadyRow";
import { useSidebarStore } from "@/stores/sidebar";
import { useToastStore } from "@/stores/toasts";
import { useWorkbenchStore } from "@/stores/workbench";
import type { Example, ExampleBodyKind } from "@/types/ipc";

const props = defineProps<{ editorKey: string }>();

const workbench = useWorkbenchStore();
const toasts = useToastStore();
const editor = computed(() => workbench.editors[props.editorKey] ?? null);
const examples = computed<Example[]>(() => editor.value?.draft?.examples ?? []);

/** Réponse ouverte en modification, par son index ; `null` : la liste. */
const selected = ref<number | null>(null);
const current = computed(() =>
  selected.value === null ? null : (examples.value[selected.value] ?? null),
);

// Réponse choisie dans la barre latérale (docs/plan-mvp-d-barre-laterale.md, E3) : ouverte dès
// que le brouillon de la requête est lu.
const sidebar = useSidebarStore();
watch(
  () => [sidebar.exampleFocus, examples.value.length] as const,
  ([focus, count]) => {
    if (focus?.key !== props.editorKey || !editor.value?.draft) return;
    if (focus.index < count) selected.value = focus.index;
    sidebar.consumeExampleFocus(props.editorKey);
  },
  { immediate: true },
);

const BODY_KINDS: { id: ExampleBodyKind; label: string }[] = [
  { id: "none", label: "Aucun" },
  { id: "json", label: "JSON" },
  { id: "xml", label: "XML" },
  { id: "text", label: "Texte" },
  { id: "html", label: "HTML" },
];
const bodyId = useId();

/** Famille d'un code, pour sa pastille. */
function family(status: number | null): string {
  if (status === null) return "none";
  return `${String(Math.floor(status / 100))}xx`;
}

function label(example: Example): string {
  return `${example.status === null ? "" : String(example.status)} ${example.name}`.trim();
}

function add(): void {
  examples.value.push({
    name: "Nouvelle réponse",
    description: "",
    status: 200,
    statusText: "OK",
    headers: [{ name: "Content-Type", value: "application/json" }],
    bodyKind: "json",
    body: "{\n}",
  });
  selected.value = examples.value.length - 1;
}

function duplicate(index: number): void {
  const source = examples.value[index];
  if (!source) return;
  const copy: Example = {
    ...source,
    name: `${source.name} (copie)`,
    headers: source.headers.map((h) => ({ ...h })),
  };
  examples.value.splice(index + 1, 0, copy);
  if (selected.value !== null) selected.value = index + 1;
}

/** Supprime sans confirmation : la notification propose « Annuler » (R6 des projets). */
function remove(index: number): void {
  const list = examples.value;
  const [removed] = list.splice(index, 1);
  selected.value = null;
  if (!removed) return;
  toasts.show(`Réponse ${label(removed)} supprimée.`, {
    action: {
      label: "Annuler",
      run: () => {
        list.splice(Math.min(index, list.length), 0, removed);
      },
    },
  });
}

// --- En-têtes : une ligne prête au bout (docs/plan-requete-allegee.md, R5) -------------------

type Header = Example["headers"][number];

const headers = computed<Header[]>({
  get: () => current.value?.headers ?? [],
  set: (next) => {
    if (current.value) current.value.headers = next;
  },
});
const { rows, edit, onFocusout, onMousedown } = useReadyRow(headers, {
  blank: () => ({ name: "", value: "" }),
  isBlank: (header) => header.name === "" && header.value === "",
});

/** « de l'en-tête 2 », ou « d'un nouvel en-tête » pour la ligne prête. */
function headerOf(row: TableRow<Header>): string {
  return row.ready ? "d'un nouvel en-tête" : `de l'en-tête ${String(row.index + 1)}`;
}

function textOf(event: Event): string {
  return (event.target as HTMLInputElement).value;
}

function setStatus(text: string): void {
  const example = current.value;
  if (!example) return;
  const status = Number.parseInt(text, 10);
  example.status = Number.isFinite(status) ? status : null;
}
</script>

<template>
  <section class="expected" aria-label="Réponses attendues">
    <template v-if="current === null">
      <p v-if="examples.length === 0" class="expected__empty">
        Aucune réponse attendue. «&nbsp;+ Réponse&nbsp;» en écrit une ; après un envoi,
        «&nbsp;Garder comme réponse attendue&nbsp;», dans «&nbsp;⋯&nbsp;», reprend la réponse reçue.
      </p>
      <ul v-else class="expected__list">
        <li v-for="(example, index) in examples" :key="index" class="expected__row">
          <span class="expected__code" :class="`expected__code--${family(example.status)}`">{{
            example.status ?? "—"
          }}</span>
          <button
            type="button"
            class="expected__open"
            :aria-label="`Modifier la réponse ${label(example)}`"
            @click="selected = index"
          >
            <span class="expected__name">{{ example.name || "Sans nom" }}</span>
            <span class="expected__text">{{ example.statusText }}</span>
            <span v-if="example.description" class="expected__desc">{{ example.description }}</span>
          </button>
          <button
            type="button"
            class="expected__copy"
            title="Dupliquer"
            :aria-label="`Dupliquer la réponse ${label(example)}`"
            @click="duplicate(index)"
          >
            <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
              <path d="M5.5 5.5h7v8h-7z" />
              <path d="M3.5 10.5v-8h7" />
            </svg>
          </button>
          <RowRemoveButton
            :label="`Supprimer la réponse ${label(example)}`"
            @click="remove(index)"
          />
          <span class="expected__chevron" aria-hidden="true">›</span>
        </li>
      </ul>
      <BaseButton class="expected__add" @click="add">+ Réponse</BaseButton>
    </template>

    <template v-else>
      <div class="expected__bar">
        <button type="button" class="expected__back" @click="selected = null">
          ← Réponses attendues
        </button>
        <BaseButton @click="duplicate(selected ?? 0)">Dupliquer</BaseButton>
        <BaseButton variant="danger" @click="remove(selected ?? 0)">Supprimer</BaseButton>
      </div>
      <div class="expected__fields">
        <label class="expected__field">
          <span>Code</span>
          <input
            class="expected__input expected__input--mono"
            :class="`expected__code--${family(current.status)}`"
            type="number"
            min="100"
            max="599"
            :value="current.status ?? ''"
            @input="setStatus(textOf($event))"
          />
        </label>
        <label class="expected__field">
          <span>Texte du statut</span>
          <input
            v-model="current.statusText"
            class="expected__input expected__input--mono"
            type="text"
          />
        </label>
        <label class="expected__field">
          <span>Nom</span>
          <input v-model="current.name" class="expected__input" type="text" />
        </label>
      </div>
      <label class="expected__field">
        <span>Description</span>
        <input v-model="current.description" class="expected__input" type="text" />
      </label>
      <div
        class="expected__headers"
        role="group"
        aria-label="En-têtes de la réponse"
        @focusout="onFocusout"
        @mousedown="onMousedown"
      >
        <h3 class="expected__title">
          En-têtes de la réponse
          <span v-if="headers.length > 0" class="expected__count">{{ headers.length }}</span>
        </h3>
        <div class="expected__header expected__title" aria-hidden="true">
          <span>Nom</span>
          <span>Valeur</span>
        </div>
        <!-- La clé est la place : la ligne prête garde son champ en entrant dans la liste. -->
        <div v-for="row in rows" :key="row.index" class="expected__header">
          <input
            :value="row.item.name"
            class="expected__input expected__input--mono"
            type="text"
            autocomplete="off"
            spellcheck="false"
            placeholder="Nom"
            :aria-label="`Nom ${headerOf(row)}`"
            @input="edit(row, 'name', textOf($event))"
          />
          <input
            :value="row.item.value"
            class="expected__input expected__input--mono"
            type="text"
            autocomplete="off"
            spellcheck="false"
            placeholder="Valeur"
            :aria-label="`Valeur ${headerOf(row)}`"
            @input="edit(row, 'value', textOf($event))"
          />
          <RowRemoveButton
            v-if="!row.ready"
            :label="`Supprimer l'en-tête ${row.item.name || String(row.index + 1)}`"
            @click="headers = headers.filter((_, i) => i !== row.index)"
          />
        </div>
      </div>
      <div class="expected__bar">
        <label class="expected__title expected__body-title" :for="bodyId"
          >Corps de la réponse</label
        >
        <select v-model="current.bodyKind" aria-label="Type du corps de la réponse">
          <option v-for="k in BODY_KINDS" :key="k.id" :value="k.id">{{ k.label }}</option>
          <option v-if="current.bodyKind === 'binary'" value="binary">Binaire</option>
        </select>
      </div>
      <textarea
        v-if="current.bodyKind !== 'none'"
        :id="bodyId"
        v-model="current.body"
        class="expected__body"
        spellcheck="false"
      />
    </template>
  </section>
</template>

<style scoped>
.expected {
  display: flex;
  flex: 1 0 auto;
  flex-direction: column;
  gap: 0.625rem;
  min-width: 0;
}

.expected__empty {
  margin: 0;
  color: var(--color-muted);
}

.expected__list {
  margin: 0;
  padding: 0;
  list-style: none;
}

.expected__row {
  display: grid;
  grid-template-columns: 2.75rem minmax(0, 1fr) auto auto auto;
  gap: 0.375rem;
  align-items: center;
  min-height: 3rem;
  border-bottom: 1px solid var(--color-border);
}

.expected__open {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 0 0.5rem;
  padding: 0.25rem 0;
  border: 0;
  border-radius: var(--radius-sm);
  font: inherit;
  text-align: left;
  color: var(--color-text);
  background: none;
  cursor: pointer;
}

.expected__open:hover .expected__name {
  text-decoration: underline;
}

.expected__name {
  font-weight: 600;
}

.expected__text {
  font: var(--text-small) var(--font-mono);
  color: var(--color-muted);
}

.expected__desc {
  flex-basis: 100%;
  font-size: var(--text-small);
  color: var(--color-muted);
}

.expected__chevron {
  color: var(--color-muted);
}

.expected__code {
  justify-self: start;
  padding: 0 0.4375rem;
  border-radius: var(--radius-md);
  font: 600 var(--text-small) / 1.375rem var(--font-mono);
  color: var(--color-text);
  background-color: var(--color-chip);
}

.expected__code--2xx {
  color: var(--color-success);
  background-color: var(--color-success-soft);
}

.expected__code--4xx {
  color: var(--color-link);
  background-color: var(--color-accent-soft);
}

.expected__code--5xx {
  color: var(--color-danger);
  background-color: var(--color-danger-soft);
}

.expected__copy {
  display: inline-grid;
  place-items: center;
  width: 1.5rem;
  height: 1.5rem;
  padding: 0;
  border: 0;
  border-radius: var(--radius-sm);
  color: var(--color-muted);
  background: none;
  cursor: pointer;
}

.expected__copy svg {
  fill: none;
  stroke: currentColor;
  stroke-width: 1.4;
  stroke-linejoin: round;
}

.expected__copy:hover {
  color: var(--color-text);
  background-color: var(--color-chip);
}

.expected__add {
  align-self: flex-start;
}

/* --- Une réponse attendue ouverte (3.2-a2) --- */
.expected__bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.5rem;
}

.expected__back {
  min-height: var(--control-sm);
  margin-right: auto;
  padding: 0;
  border: 0;
  font: inherit;
  font-weight: 600;
  color: var(--color-link);
  background: none;
  cursor: pointer;
}

.expected__back:hover {
  text-decoration: underline;
}

.expected__fields {
  display: grid;
  grid-template-columns: 4.5rem minmax(6rem, 0.6fr) minmax(8rem, 1fr);
  gap: 0.5rem;
}

.expected__field {
  display: flex;
  flex-direction: column;
  gap: 0.25rem;
  min-width: 0;
  font-size: var(--text-small);
  color: var(--color-muted);
}

.expected__input {
  min-width: 0;
  min-height: var(--control-sm);
  padding: 0.1875rem 0.5rem;
  border-color: var(--color-border);
  font-size: var(--text-body);
}

.expected__input--mono {
  font-family: var(--font-mono);
}

/* Le code garde la couleur de sa famille dans son champ. */
.expected__input[type="number"] {
  font-weight: 600;
}

.expected__count {
  margin-left: 0.25rem;
  padding: 0 0.375rem;
  border-radius: var(--radius-pill);
  font-size: var(--text-caption);
  background: var(--color-chip);
}

.expected__headers {
  display: flex;
  flex-direction: column;
  gap: 0.375rem;
}

.expected__header {
  display: grid;
  grid-template-columns: minmax(0, 2fr) minmax(0, 3fr) 1.5rem;
  gap: 0.5rem;
  align-items: center;
}

.expected__title {
  margin: 0;
  font-size: var(--text-small);
  font-weight: 600;
  color: var(--color-muted);
}

.expected__body-title {
  margin-right: auto;
}

.expected__body {
  flex: 1 0 auto;
  min-height: 9rem;
  font: var(--editor-font-size) / 1.55 var(--editor-font);
  resize: none;
}

:is(
  .expected__open,
  .expected__copy,
  .expected__back,
  .expected__input,
  .expected__body
):focus-visible {
  outline: 2px solid var(--color-focus);
  outline-offset: 1px;
}
</style>
