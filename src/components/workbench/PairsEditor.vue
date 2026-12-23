<script setup lang="ts">
/**
 * Tableau de paires nom-valeur activables : paramètres, en-têtes, champs de formulaire (EP2, EP4 ;
 * docs/plan-requete-allegee.md, R5, RA5 ; écrans 5.1-b, 5.1-b quater). `kind` restreint la liste aux
 * paramètres de requête : les paramètres de chemin, tirés de l'adresse, sont édités à part.
 *
 * - Le tableau finit par une ligne prête à la saisie (`useReadyRow`), à la place d'un bouton d'ajout.
 * - La description d'une ligne se montre quand elle est remplie, ou par l'icône de la ligne.
 * - Avec `textFormat`, l'icône de l'en-tête, « Éditer en texte », bascule le tableau en zone de
 *   texte, une ligne par paire (docs/plan-mvp-b-saisie-curl.md) : le cœur lit et écrit le texte,
 *   chaque saisie lisible met la liste à jour, revenir au tableau attend un texte sans ligne
 *   illisible.
 */
import { computed, nextTick, ref, useId, useTemplateRef } from "vue";

import RowRemoveButton from "@/components/ui/RowRemoveButton.vue";
import { useReadyRow, type TableRow } from "@/composables/useReadyRow";
import { useKnownVariables, vVariables } from "@/lib/variables";
import { useInputStore } from "@/stores/input";
import type { Pair, PairsFormat, ParamKind, TextError } from "@/types/ipc";

const props = defineProps<{
  label: string;
  kind?: ParamKind;
  /** Écriture des lignes en texte ; sans elle, pas d'« Éditer en texte ». */
  textFormat?: PairsFormat;
}>();
const pairs = defineModel<Pair[]>({ required: true });

const input = useInputStore();
const known = useKnownVariables();
const ids = { text: useId(), hint: useId(), errors: useId() };
const textArea = useTemplateRef<HTMLTextAreaElement>("textArea");
const root = useTemplateRef<HTMLElement>("root");
const gutter = useTemplateRef<HTMLElement>("gutter");

const ofKind = (pair: Pair): boolean => props.kind === undefined || pair.kind === props.kind;
const { rows, edit, onFocusout, onMousedown } = useReadyRow(pairs, {
  blank: () => ({
    name: "",
    value: "",
    enabled: true,
    kind: props.kind ?? "query",
    description: "",
  }),
  isBlank: (pair) => pair.name === "" && pair.value === "" && pair.description === "",
  shown: ofKind,
});

function remove(index: number): void {
  described.value = null;
  pairs.value = pairs.value.filter((_, i) => i !== index);
}

function nameOf(pair: Pair, position: number): string {
  return pair.name.trim() === "" ? `la ligne ${String(position + 1)}` : pair.name;
}

/** « ligne 2 », ou « nouvelle ligne » pour celle qui n'est pas encore dans la requête. */
function lineOf(row: TableRow<Pair>, position: number): string {
  return row.ready ? "nouvelle ligne" : `ligne ${String(position + 1)}`;
}

function textOf(event: Event): string {
  return (event.target as HTMLInputElement).value;
}

// --- Description (RA5) ----------------------------------------------------------------

/** Ligne dont la description est demandée ou en cours de saisie : montrée même vide. */
const described = ref<number | null>(null);

async function describe(index: number): Promise<void> {
  described.value = index;
  await nextTick();
  root.value?.querySelector<HTMLInputElement>(`[data-described="${String(index)}"]`)?.focus();
}

function leave(event: FocusEvent): void {
  const next = event.relatedTarget;
  if (!(next instanceof Node && root.value?.contains(next))) described.value = null;
  onFocusout(event);
}

// --- Édition en texte (R11 à R13 du plan B) ----------------------------------------------

const textMode = ref(false);
const text = ref("");
const errors = ref<TextError[]>([]);
/** Lignes au moment de passer en texte : leurs descriptions sont gardées par nom (R13). */
let previous: Pair[] = [];
let reading = 0;

const lineCount = computed(() => Math.max(1, text.value.split("\n").length));
const errorLines = computed(() => new Set(errors.value.map((e) => e.line)));
const hint = computed(() =>
  props.textFormat === "header"
    ? "Une ligne par en-tête, « nom: valeur » ; # la met de côté"
    : "Une ligne par paramètre, « nom=valeur » ; # la met de côté",
);

/** Remplace les lignes affichées par `parsed`, sans toucher aux autres (paramètres de chemin). */
function apply(parsed: Pair[]): void {
  const kind = props.kind ?? "query";
  const others = pairs.value.filter((pair) => !ofKind(pair));
  pairs.value = [...others, ...parsed.map((pair) => ({ ...pair, kind }))];
}

async function read(): Promise<boolean> {
  const format = props.textFormat;
  if (format === undefined) return true;
  const ticket = ++reading;
  const result = await input.fromText(text.value, format, previous);
  if (ticket !== reading) return false;
  errors.value = result.errors;
  if (result.errors.length === 0) apply(result.pairs);
  return result.errors.length === 0;
}

async function startText(): Promise<void> {
  const format = props.textFormat;
  if (format === undefined) return;
  previous = pairs.value.filter(ofKind).map((pair) => ({ ...pair }));
  text.value = await input.toText(previous, format);
  errors.value = [];
  textMode.value = true;
  await nextTick();
  textArea.value?.focus();
}

async function backToTable(): Promise<void> {
  if (await read()) textMode.value = false;
  else textArea.value?.focus();
}

function toggleText(): void {
  void (textMode.value ? backToTable() : startText());
}

function onText(): void {
  void read();
}

function syncGutter(): void {
  if (gutter.value && textArea.value) gutter.value.scrollTop = textArea.value.scrollTop;
}
</script>

<template>
  <div
    ref="root"
    class="pairs"
    role="group"
    :aria-label="label"
    @focusout="leave"
    @mousedown="onMousedown"
  >
    <div class="pairs__head">
      <span v-if="textMode" :id="ids.hint" class="pairs__hint">{{ hint }}</span>
      <template v-else>
        <span class="pairs__title pairs__title--name" aria-hidden="true">Nom</span>
        <span class="pairs__title" aria-hidden="true">Valeur</span>
      </template>
      <button
        v-if="textFormat !== undefined"
        type="button"
        class="pairs__icon pairs__mode"
        aria-label="Éditer en texte"
        :title="textMode ? 'Revenir au tableau' : 'Éditer en texte'"
        :aria-pressed="textMode"
        @click="toggleText"
      >
        <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
          <path d="M2 3.5h12M2 6.5h12M2 9.5h12M2 12.5h8" />
        </svg>
      </button>
    </div>

    <template v-if="textMode">
      <div class="pairs__text" :class="{ 'pairs__text--error': errors.length > 0 }">
        <div ref="gutter" class="pairs__gutter" aria-hidden="true">
          <span
            v-for="n in lineCount"
            :key="n"
            :class="{ 'pairs__gutter-line--error': errorLines.has(n) }"
          >
            {{ n }}
          </span>
        </div>
        <textarea
          :id="ids.text"
          ref="textArea"
          v-model="text"
          class="pairs__textarea"
          spellcheck="false"
          autocomplete="off"
          wrap="off"
          :rows="Math.max(4, lineCount)"
          :aria-label="`${label}, en texte`"
          :aria-describedby="errors.length > 0 ? `${ids.errors} ${ids.hint}` : ids.hint"
          :aria-invalid="errors.length > 0"
          @input="onText"
          @scroll="syncGutter"
        />
      </div>
      <ul v-if="errors.length > 0" :id="ids.errors" class="pairs__errors" role="alert">
        <li v-for="error in errors" :key="error.line">{{ error.message }}</li>
      </ul>
    </template>

    <template v-else>
      <!-- La clé est la place : la ligne prête garde son champ, et le curseur, en entrant dans la
           liste. -->
      <div
        v-for="(row, position) in rows"
        :key="row.index"
        class="pairs__row"
        :class="{ 'pairs__row--off': !row.item.enabled, 'pairs__row--ready': row.ready }"
      >
        <input
          v-if="!row.ready"
          v-model="row.item.enabled"
          type="checkbox"
          :aria-label="`${row.item.enabled ? 'Désactiver' : 'Activer'} ${nameOf(row.item, position)}`"
          class="pairs__check"
        />
        <input
          v-variables="known"
          :value="row.item.name"
          class="pairs__input pairs__name"
          type="text"
          autocomplete="off"
          spellcheck="false"
          placeholder="Nom"
          :aria-label="`Nom, ${lineOf(row, position)}`"
          @input="edit(row, 'name', textOf($event))"
        />
        <input
          v-variables="known"
          :value="row.item.value"
          class="pairs__input pairs__value"
          type="text"
          autocomplete="off"
          spellcheck="false"
          placeholder="Valeur"
          :aria-label="`Valeur, ${lineOf(row, position)}`"
          @input="edit(row, 'value', textOf($event))"
        />
        <template v-if="!row.ready">
          <button
            v-if="row.item.description === '' && described !== row.index"
            type="button"
            class="pairs__icon pairs__describe"
            :aria-label="`Décrire ${nameOf(row.item, position)}`"
            title="Ajouter une description"
            @click="describe(row.index)"
          >
            <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
              <path d="M2.5 3.5h11v7.5H8L5 13.5V11H2.5z" />
            </svg>
          </button>
          <RowRemoveButton
            class="pairs__remove"
            :label="`Supprimer ${nameOf(row.item, position)}`"
            @click="remove(row.index)"
          />
          <input
            v-if="row.item.description !== '' || described === row.index"
            v-model="row.item.description"
            :data-described="row.index"
            class="pairs__input pairs__description"
            type="text"
            autocomplete="off"
            placeholder="Description"
            :aria-label="`Description, ${lineOf(row, position)}`"
            @focus="described = row.index"
          />
        </template>
      </div>
    </template>
  </div>
</template>

<style scoped>
.pairs {
  display: flex;
  flex-direction: column;
  gap: 0.375rem;
}

/* Case, nom, valeur, retrait : les colonnes des en-têtes ajoutés à l'envoi (`RequestEditor`). */
.pairs__head,
.pairs__row {
  display: grid;
  grid-template-columns: 1rem minmax(0, 2fr) minmax(0, 3fr) 1.5rem;
  gap: 0 0.5rem;
  align-items: center;
}

.pairs__title,
.pairs__hint {
  font-size: var(--text-small);
  font-weight: 600;
  color: var(--color-muted);
}

.pairs__title--name {
  grid-column: 2;
}

.pairs__hint {
  grid-column: 1 / 4;
}

.pairs__icon {
  display: inline-grid;
  flex: none;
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

.pairs__icon svg {
  fill: none;
  stroke: currentColor;
  stroke-width: 1.4;
  stroke-linecap: round;
  stroke-linejoin: round;
}

.pairs__icon:hover {
  color: var(--color-text);
  background-color: var(--color-chip);
}

.pairs__mode {
  grid-column: 4;
}

.pairs__mode[aria-pressed="true"] {
  color: var(--color-link);
  background-color: var(--color-accent-soft);
}

.pairs__input {
  min-width: 0;
  min-height: var(--control-sm);
  padding: 0.1875rem 0.5rem;
  border-color: var(--color-border);
  font-family: var(--font-mono);
}

.pairs__name,
.pairs__description {
  grid-column-start: 2;
}

.pairs__value,
.pairs__describe {
  grid-row: 1;
  grid-column: 3;
}

.pairs__remove {
  grid-column: 4;
}

.pairs__row--off .pairs__input {
  color: var(--color-muted);
}

/* La description se lit comme un texte sous la ligne (3.2-a2) ; elle redevient un champ au survol
   et au focus. */
.pairs__description {
  grid-column-end: 4;
  min-height: 1.5rem;
  margin-bottom: -0.25rem;
  padding-block: 0;
  font-family: inherit;
  font-size: var(--text-small);
  color: var(--color-muted);
}

.pairs__description:not(:hover, :focus) {
  border-color: transparent;
  background-color: transparent;
}

/* L'icône de la description, au bout de la valeur : au survol de la ligne ou au focus. */
.pairs__describe {
  z-index: 1;
  justify-self: end;
  margin-right: 0.125rem;
  background-color: var(--color-surface);
}

.pairs__row:not(:hover, :focus-within) .pairs__describe {
  opacity: 0;
}

.pairs__text {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr);
  border: 1px solid var(--color-border-strong);
  border-radius: var(--radius-md);
  overflow: hidden;
  background-color: var(--color-surface);
}

.pairs__text:focus-within {
  border-color: var(--color-accent);
}

.pairs__text--error,
.pairs__text--error:focus-within {
  border-color: var(--color-danger);
}

.pairs__gutter {
  display: flex;
  flex-direction: column;
  min-width: 1.25rem;
  padding: 0.5rem 0 0.5rem 0.5rem;
  overflow: hidden;
  font: var(--text-body) / 1.6 var(--font-mono);
  text-align: right;
  color: var(--color-subtle);
  user-select: none;
}

.pairs__gutter-line--error {
  font-weight: 600;
  color: var(--color-danger);
}

.pairs__textarea {
  min-width: 0;
  padding: 0.5rem 0.75rem;
  border: 0;
  border-radius: 0;
  font: var(--text-body) / 1.6 var(--font-mono);
  background: none;
  resize: vertical;
}

.pairs__textarea:focus {
  outline: none;
}

.pairs__errors {
  display: flex;
  flex-direction: column;
  gap: 0.125rem;
  margin: 0;
  padding: 0;
  list-style: none;
  font-size: var(--text-small);
  color: var(--color-danger);
}

.pairs__input:focus-visible,
.pairs__check:focus-visible,
.pairs__icon:focus-visible {
  outline: 2px solid var(--color-focus);
  outline-offset: 1px;
}
</style>
