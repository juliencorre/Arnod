<script setup lang="ts">
/**
 * Requête GraphQL (docs/plan-v3.md, lot A, écran 4.5-a) : la requête, qui prend la hauteur du
 * volet, ses variables en JSON et le schéma lu par introspection (R6), sur une ligne. Le cœur
 * propose champs et arguments au curseur ; ce composant affiche la liste sous le mot commencé (motif
 * combobox : le champ garde le focus, ↑ ↓, Entrée ou Tab, Échap) et insère la proposition à sa place.
 */
import { computed, nextTick, ref, useId, useTemplateRef, watch } from "vue";

import BaseButton from "@/components/ui/BaseButton.vue";
import { placeBelow, VIEWPORT_MARGIN, type Point } from "@/components/ui/menu";
import { useGuard } from "@/composables/useGuard";
import { caretBox } from "@/lib/dynamicValues";
import { useKnownVariables, vVariables } from "@/lib/variables";
import { useGraphqlStore } from "@/stores/graphql";
import type { GraphqlBody, GraphqlSuggestion } from "@/types/ipc";

const props = defineProps<{ editorKey: string; projectId: string; url: string }>();
const body = defineModel<GraphqlBody>({ required: true });

const graphql = useGraphqlStore();
const guard = useGuard();
const known = useKnownVariables();
const variablesId = useId();
const listId = useId();
const schemaId = useId();

const schema = computed(() => graphql.schemaOf(props.projectId, props.url));
const reading = computed(() => graphql.isReading(props.projectId, props.url));
const problem = computed(() => graphql.problemOf(props.projectId, props.url));

watch(
  () => [props.projectId, props.url] as const,
  ([project, url]) => {
    void graphql.load(project, url).catch(() => undefined);
  },
  { immediate: true },
);

// --- Propositions au curseur (R6) -----------------------------------------------------------

const field = ref<HTMLTextAreaElement | null>(null);
const list = useTemplateRef<HTMLElement>("list");
const suggestions = ref<GraphqlSuggestion[]>([]);
const active = ref(0);
/** Place de la liste, sous le mot commencé, sans dépasser le bord droit de la requête. */
const position = ref<Point | null>(null);
let timer: ReturnType<typeof setTimeout> | undefined;
/** Numéro de la dernière demande : une réponse dépassée est ignorée. */
let asked = 0;

function close(): void {
  suggestions.value = [];
  active.value = 0;
}

/** Début du mot commencé, que la proposition choisie remplace. */
function wordStart(text: string, end: number): number {
  let start = end;
  while (start > 0 && /[A-Za-z0-9_]/.test(text.charAt(start - 1))) start -= 1;
  return start;
}

function place(): void {
  const element = field.value;
  const menu = list.value;
  if (!element || !menu) return;
  position.value = placeBelow(
    caretBox(element, wordStart(element.value, element.selectionStart)),
    { width: menu.offsetWidth, height: menu.offsetHeight },
    {
      width: element.getBoundingClientRect().right + VIEWPORT_MARGIN,
      height: window.innerHeight,
    },
    "start",
  );
}

watch(suggestions, (shown) => {
  if (shown.length > 0) void nextTick(place);
});

/** Curseur en caractères (le cœur compte en caractères, pas en unités UTF-16). */
function cursorChars(text: string, offset: number): number {
  return Array.from(text.slice(0, offset)).length;
}

function ask(): void {
  clearTimeout(timer);
  const element = field.value;
  if (!element || schema.value === null) return;
  timer = setTimeout(() => {
    const ticket = ++asked;
    const text = element.value;
    const cursor = cursorChars(text, element.selectionStart);
    void graphql
      .suggest(props.projectId, props.url, text, cursor)
      .then((found) => {
        if (ticket !== asked) return;
        suggestions.value = found;
        active.value = 0;
      })
      .catch(close);
  }, 120);
}

function insert(suggestion: GraphqlSuggestion): void {
  const element = field.value;
  if (!element) return;
  const text = element.value;
  const end = element.selectionStart;
  const start = wordStart(text, end);
  body.value.query = text.slice(0, start) + suggestion.insert + text.slice(end);
  const caret = start + suggestion.insert.length;
  close();
  requestAnimationFrame(() => {
    element.focus();
    element.setSelectionRange(caret, caret);
  });
}

function onKeydown(event: KeyboardEvent): void {
  const shown = suggestions.value;
  if (shown.length === 0) {
    // Ctrl+Espace demande les propositions sans rien taper.
    if (event.ctrlKey && event.code === "Space") {
      event.preventDefault();
      ask();
    }
    return;
  }
  if (event.key === "ArrowDown" || event.key === "ArrowUp") {
    event.preventDefault();
    const step = event.key === "ArrowDown" ? 1 : -1;
    active.value = (active.value + step + shown.length) % shown.length;
  } else if (event.key === "Enter" || event.key === "Tab") {
    const chosen = shown[active.value];
    if (!chosen) return;
    event.preventDefault();
    insert(chosen);
  } else if (event.key === "Escape") {
    event.preventDefault();
    event.stopPropagation();
    close();
  }
}

function optionId(index: number): string {
  return `${listId}-${String(index)}`;
}

const activeDescendant = computed(() =>
  suggestions.value.length > 0 ? optionId(active.value) : undefined,
);

function readSchema(): void {
  guard(() => graphql.introspect(props.editorKey));
}

const typeCount = computed(() => schema.value?.types.length ?? 0);

/** Hauteur des variables là où le moteur ne la suit pas seul (`field-sizing`, WebKitGTK). */
const variableRows = computed(() => Math.min(body.value.variables.split("\n").length, 8));

const listStyle = computed(() =>
  position.value
    ? { top: `${String(position.value.top)}px`, left: `${String(position.value.left)}px` }
    : { top: "0", left: "0", visibility: "hidden" as const },
);
</script>

<template>
  <div class="graphql">
    <textarea
      ref="field"
      v-model="body.query"
      class="graphql__text graphql__text--query"
      spellcheck="false"
      autocomplete="off"
      role="combobox"
      aria-label="Requête GraphQL"
      aria-autocomplete="list"
      :aria-expanded="suggestions.length > 0"
      :aria-controls="listId"
      :aria-activedescendant="activeDescendant"
      :aria-describedby="schemaId"
      @input="ask"
      @keydown="onKeydown"
      @blur="close"
    />
    <ul
      v-show="suggestions.length > 0"
      :id="listId"
      ref="list"
      role="listbox"
      aria-label="Propositions du schéma"
      class="graphql__list"
      :style="listStyle"
    >
      <li
        v-for="(s, index) in suggestions"
        :id="optionId(index)"
        :key="`${s.kind}-${s.insert}`"
        role="option"
        class="graphql__option"
        :class="{ 'graphql__option--active': index === active }"
        :aria-selected="index === active"
        @mousedown.prevent="insert(s)"
      >
        <span class="graphql__name">{{ s.insert.replace(/: $/, "") }}</span>
        <span class="graphql__kind">{{ s.kind === "argument" ? "argument" : "champ" }}</span>
        <span class="graphql__type">{{ s.detail }}</span>
      </li>
    </ul>

    <label class="graphql__label" :for="variablesId">Variables</label>
    <textarea
      :id="variablesId"
      v-model="body.variables"
      v-variables="known"
      class="graphql__text graphql__text--variables"
      :rows="variableRows"
      spellcheck="false"
      autocomplete="off"
      placeholder='{ "id": "{{orderId}}" }'
    />

    <div class="graphql__schema">
      <p :id="schemaId" class="graphql__state">
        <strong>Schéma</strong>{{ " " }}
        <template v-if="schema"
          >lu par introspection · {{ typeCount }} types : la saisie propose champs et
          arguments.</template
        >
        <span v-else-if="problem" class="graphql__problem">{{ problem }}</span>
        <template v-else>pas encore lu : sans lui, la saisie ne propose rien.</template>
      </p>
      <BaseButton :disabled="reading || url.trim() === ''" @click="readSchema">
        {{ reading ? "Lecture…" : schema ? "Relire" : "Lire le schéma" }}
      </BaseButton>
    </div>
  </div>
</template>

<style scoped>
/* La requête prend la hauteur du volet, qui défile s'il manque de place. */
.graphql {
  display: flex;
  flex: 1 0 auto;
  flex-direction: column;
  gap: 0.5rem;
  min-width: 0;
}

.graphql__text {
  padding: 0.5rem 0.625rem;
  font: var(--editor-font-size) / 1.55 var(--editor-font);
  resize: none;
}

.graphql__text--query {
  flex: 1 0 auto;
  min-height: 11rem;
}

/* Les variables gardent la hauteur de leur texte : la requête prend le reste. */
.graphql__text--variables {
  max-height: 12rem;
  field-sizing: content;
}

.graphql__label {
  margin-top: 0.25rem;
  font-size: var(--text-small);
  font-weight: 600;
  line-height: 1.4;
  color: var(--color-muted);
}

.graphql__list {
  position: fixed;
  z-index: 20;
  width: min(22rem, calc(100vw - 1rem));
  max-height: 16rem;
  margin: 0;
  padding: 0.25rem 0;
  overflow-y: auto;
  list-style: none;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-lg);
  background: var(--popover-bg, var(--color-surface));
  backdrop-filter: var(--popover-filter, none);
  box-shadow: var(--shadow-popover);
}

.graphql__option {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto auto;
  align-items: center;
  gap: 0.75rem;
  min-height: var(--control-md);
  padding: 0 0.75rem;
  font-size: var(--text-body);
  color: var(--color-text);
  cursor: pointer;
}

.graphql__option--active {
  background: var(--color-accent-soft);
}

.graphql__name {
  overflow: hidden;
  font: 600 var(--text-small) / 1.4 var(--font-mono);
  text-overflow: ellipsis;
  white-space: nowrap;
}

.graphql__kind {
  font-size: var(--text-small);
  color: var(--color-muted);
}

.graphql__type {
  font: var(--text-small) / 1.4 var(--font-mono);
  color: var(--color-muted);
}

.graphql__schema {
  display: flex;
  align-items: center;
  gap: 0.75rem;
}

.graphql__state {
  flex: 1 1 auto;
  margin: 0;
  font-size: var(--text-small);
  color: var(--color-muted);
}

.graphql__state strong {
  font-weight: 600;
  color: var(--color-text);
}

.graphql__problem {
  color: var(--color-danger);
}
</style>
