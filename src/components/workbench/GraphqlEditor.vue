<script setup lang="ts">
/**
 * Requête GraphQL (docs/plan-v3.md, lot A, écran 4.5-a) : la requête, ses variables en JSON et
 * le schéma lu par introspection (R6). Le cœur propose champs et arguments au curseur ; ce
 * composant affiche la liste (motif combobox : le champ garde le focus, ↑ ↓, Entrée ou Tab,
 * Échap) et insère la proposition à la place du mot commencé.
 */
import { computed, ref, useId, watch } from "vue";

import BaseButton from "@/components/ui/BaseButton.vue";
import { useGuard } from "@/composables/useGuard";
import { useKnownVariables, vVariables } from "@/lib/variables";
import { useGraphqlStore } from "@/stores/graphql";
import type { GraphqlBody, GraphqlSuggestion } from "@/types/ipc";

const props = defineProps<{ editorKey: string; projectId: string; url: string }>();
const body = defineModel<GraphqlBody>({ required: true });

const graphql = useGraphqlStore();
const guard = useGuard();
const known = useKnownVariables();
const queryId = useId();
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
const suggestions = ref<GraphqlSuggestion[]>([]);
const active = ref(0);
let timer: ReturnType<typeof setTimeout> | undefined;
/** Numéro de la dernière demande : une réponse dépassée est ignorée. */
let asked = 0;

function close(): void {
  suggestions.value = [];
  active.value = 0;
}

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
      .then((list) => {
        if (ticket !== asked) return;
        suggestions.value = list;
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
  let start = end;
  while (start > 0 && /[A-Za-z0-9_]/.test(text.charAt(start - 1))) start -= 1;
  body.value.query = text.slice(0, start) + suggestion.insert + text.slice(end);
  const caret = start + suggestion.insert.length;
  close();
  requestAnimationFrame(() => {
    element.focus();
    element.setSelectionRange(caret, caret);
  });
}

function onKeydown(event: KeyboardEvent): void {
  const list = suggestions.value;
  if (list.length === 0) {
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
    active.value = (active.value + step + list.length) % list.length;
  } else if (event.key === "Enter" || event.key === "Tab") {
    const chosen = list[active.value];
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
</script>

<template>
  <div class="graphql">
    <label class="graphql__label" :for="queryId">Requête</label>
    <div class="graphql__query">
      <textarea
        :id="queryId"
        ref="field"
        v-model="body.query"
        class="graphql__text graphql__text--query"
        spellcheck="false"
        autocomplete="off"
        role="combobox"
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
        role="listbox"
        aria-label="Propositions du schéma"
        class="graphql__list"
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
    </div>

    <label class="graphql__label" :for="variablesId">Variables</label>
    <div class="graphql__variables">
      <textarea
        :id="variablesId"
        v-model="body.variables"
        v-variables="known"
        class="graphql__text graphql__text--variables"
        spellcheck="false"
        autocomplete="off"
        placeholder='{ "id": "{{orderId}}" }'
      />
    </div>

    <p :id="schemaId" class="graphql__schema">
      <span class="graphql__schema-title">Schéma</span>
      <template v-if="schema">
        <span>
          lu par introspection · {{ typeCount }} types. La saisie propose champs et arguments.
        </span>
        <BaseButton :disabled="reading" @click="readSchema">
          {{ reading ? "Lecture…" : "Relire" }}
        </BaseButton>
      </template>
      <template v-else>
        <span v-if="problem" class="graphql__problem">{{ problem }}</span>
        <span v-else>pas encore lu : sans lui, la saisie ne propose rien.</span>
        <BaseButton :disabled="reading || url.trim() === ''" @click="readSchema">
          {{ reading ? "Lecture…" : "Lire le schéma" }}
        </BaseButton>
      </template>
    </p>
  </div>
</template>

<style scoped>
.graphql {
  display: flex;
  flex-direction: column;
  gap: 0.375rem;
}

.graphql__label {
  margin-top: 0.25rem;
  font-size: var(--text-small);
  font-weight: 600;
  line-height: 1.4;
  color: var(--color-muted);
}

.graphql__query,
.graphql__variables {
  position: relative;
  display: flex;
  flex-direction: column;
}

.graphql__text {
  box-sizing: border-box;
  width: 100%;
  padding: 0.5rem 0.625rem;
  border: 1px solid var(--color-border-strong);
  border-radius: var(--radius-md);
  font: var(--editor-font-size) var(--editor-font);
  color: var(--color-text);
  background-color: var(--color-surface);
  resize: vertical;
}

.graphql__text--query {
  min-height: 12rem;
}

.graphql__text--variables {
  min-height: 5rem;
}

.graphql__text:focus-visible {
  outline: 2px solid var(--color-focus);
  outline-offset: 1px;
}

.graphql__list {
  position: absolute;
  top: calc(100% + 0.25rem);
  left: 0;
  z-index: 20;
  width: min(28rem, 100%);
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
  flex-wrap: wrap;
  align-items: center;
  gap: 0.5rem;
  margin: 0.25rem 0 0;
  font-size: var(--text-body);
  color: var(--color-muted);
}

.graphql__schema-title {
  font-weight: 600;
  color: var(--color-text);
}

.graphql__problem {
  color: var(--color-danger);
}
</style>
