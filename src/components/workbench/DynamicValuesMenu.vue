<script setup lang="ts">
/**
 * Liste des valeurs dynamiques (écran 5.1-h) : s'ouvre sous le curseur à la frappe de `{{$` dans
 * un champ qui accepte les variables (`v-variables`) de `root`, et se filtre avec ce qui suit le
 * `$`. ↑ ↓ choisir, Entrée ou Tab insérer `{{$nom}}`, Échap fermer ; un clic insère aussi.
 *
 * Étude des parcours (X12) : à la frappe de `{{`, la liste propose d'abord les variables connues
 * de la requête (`variables`, lues par le cœur avec leur source), puis les valeurs dynamiques ;
 * une saisie qui ne répond à rien la ferme.
 *
 * Le champ garde le focus. Tant que la liste (`listbox`) est ouverte, il y mène par
 * `aria-controls` et `aria-activedescendant` ; un champ de texte n'a pas d'`aria-expanded`.
 */
import { computed, nextTick, onBeforeUnmount, ref, useId, useTemplateRef, watch } from "vue";

import { placeBelow, type Point } from "@/components/ui/menu";
import {
  caretBox,
  dynamicQuery,
  filterDynamic,
  filterVariables,
  insertDynamic,
  variableQuery,
  type DynamicQuery,
} from "@/lib/dynamicValues";
import { vTitleIfCut } from "@/lib/truncate";
import { useInputStore } from "@/stores/input";
import type { KnownVariable } from "@/types/ipc";

const props = withDefaults(
  defineProps<{
    root: HTMLElement | null;
    /** Variables connues de la requête, avec leur source (`RequestInput.variables`). */
    variables?: readonly KnownVariable[];
    /** L'éditeur est celui d'une étape : « connues à cette étape ». */
    step?: boolean;
  }>(),
  { variables: () => [], step: false },
);

type Field = HTMLInputElement | HTMLTextAreaElement;

const inputs = useInputStore();
const listId = useId();
const popover = useTemplateRef<HTMLElement>("popover");
const field = ref<Field | null>(null);
const at = ref<DynamicQuery | null>(null);
/** Saisie d'une valeur dynamique (`{{$`) ; sinon d'une variable (`{{`). */
const dynamicOnly = ref(true);
const active = ref(0);
const position = ref<Point | null>(null);

/** Ligne de la liste : une variable connue ou une valeur dynamique, avec ce qui la décrit. */
interface Item {
  name: string;
  group: "variable" | "dynamic";
  description: string;
  example: string;
}

/** Valeur montrée d'une variable connue : jamais celle d'un secret. */
function shown(variable: KnownVariable): string {
  return variable.secret ? "••••••••" : (variable.value ?? "");
}

const variableItems = computed<Item[]>(() =>
  at.value && !dynamicOnly.value
    ? filterVariables(props.variables, at.value.query).map((v) => ({
        name: v.name,
        group: "variable",
        description: v.source,
        example: shown(v),
      }))
    : [],
);
const dynamicItems = computed<Item[]>(() => {
  const query = at.value?.query;
  if (query === undefined) return [];
  const list = filterDynamic(inputs.dynamicValues, query);
  // Après `{{` seul, toutes ; après `{{nom`, celles dont le nom contient le texte tapé.
  const kept = dynamicOnly.value
    ? list
    : list.filter((v) => v.name.toLowerCase().includes(query.toLowerCase()));
  return kept.map((v) => ({
    name: v.name,
    group: "dynamic",
    description: v.description,
    example: v.example,
  }));
});
const items = computed<Item[]>(() => [...variableItems.value, ...dynamicItems.value]);
const open = computed(
  () =>
    field.value !== null &&
    at.value !== null &&
    // Une variable tapée qui ne répond à rien n'ouvre pas une liste vide.
    (dynamicOnly.value || at.value.query === "" || items.value.length > 0),
);

function optionId(index: number): string {
  return `${listId}-${String(index)}`;
}

function isField(target: EventTarget | null): target is Field {
  return (
    (target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement) &&
    target.dataset.variables !== undefined
  );
}

/** Attributs du champ `f` qui mènent à la liste, ou aucun quand elle est fermée. */
function announce(f: Field, opened: boolean): void {
  const links: Record<string, string | null> = {
    "aria-autocomplete": opened ? "list" : null,
    "aria-haspopup": opened ? "listbox" : null,
    "aria-controls": opened ? listId : null,
    "aria-activedescendant": opened && items.value.length > 0 ? optionId(active.value) : null,
  };
  for (const [name, value] of Object.entries(links)) {
    if (value === null) f.removeAttribute(name);
    else f.setAttribute(name, value);
  }
}

function close(): void {
  if (field.value) announce(field.value, false);
  field.value = null;
  at.value = null;
  position.value = null;
}

/** Relit la saisie au curseur du champ `f` : ouvre, filtre ou ferme la liste. */
function check(f: Field): void {
  const caret = f.selectionStart ?? f.value.length;
  const collapsed = f.selectionStart === f.selectionEnd;
  const dynamic = collapsed ? dynamicQuery(f.value, caret) : null;
  const query = dynamic ?? (collapsed ? variableQuery(f.value, caret) : null);
  if (!query) {
    close();
    return;
  }
  dynamicOnly.value = dynamic !== null;
  if (field.value !== f) {
    close();
    field.value = f;
    active.value = 0;
    void inputs.loadDynamicValues();
  } else if (at.value?.query !== query.query) {
    active.value = 0;
  }
  at.value = query;
  announce(f, open.value);
  void nextTick(place);
}

function place(): void {
  const f = field.value;
  const at_ = at.value;
  const el = popover.value;
  if (!f || !at_ || !el) return;
  const anchor = caretBox(f, at_.start);
  position.value = placeBelow(
    anchor,
    { width: el.offsetWidth, height: el.offsetHeight },
    { width: window.innerWidth, height: window.innerHeight },
    "start",
  );
}

function choose(index: number): void {
  const f = field.value;
  const query = at.value;
  const item = items.value[index];
  if (!f || !query || !item) return;
  const caret = f.selectionStart ?? f.value.length;
  const next = insertDynamic(f.value, query, caret, item.name);
  close();
  f.value = next.text;
  f.setSelectionRange(next.caret, next.caret);
  f.dispatchEvent(new Event("input", { bubbles: true }));
  f.focus();
}

function onInput(event: Event): void {
  if (isField(event.target)) check(event.target);
}

function onKeydown(event: KeyboardEvent): void {
  if (!open.value || event.target !== field.value) return;
  const count = items.value.length;
  let handled = true;
  switch (event.key) {
    case "ArrowDown":
      if (count > 0) active.value = (active.value + 1) % count;
      break;
    case "ArrowUp":
      if (count > 0) active.value = (active.value - 1 + count) % count;
      break;
    case "Enter":
    case "Tab":
      if (count > 0) choose(active.value);
      else handled = false;
      break;
    case "Escape":
      close();
      break;
    default:
      handled = false;
  }
  if (handled) {
    event.preventDefault();
    event.stopPropagation();
  }
}

/** Le curseur a bougé sans frappe (clic, flèches gauche et droite) : la saisie est relue. */
function onCaret(event: Event): void {
  if (isField(event.target) && event.target === field.value) check(event.target);
}

function onFocusOut(event: FocusEvent): void {
  if (event.target === field.value) close();
}

watch(active, (index) => {
  if (field.value) announce(field.value, open.value);
  void nextTick(() => {
    document.getElementById(optionId(index))?.scrollIntoView({ block: "nearest" });
  });
});
// La liste s'ouvre, ou se ferme faute de proposition ; ses lignes changent à chaque frappe.
watch([open, items], ([opened]) => {
  if (field.value) announce(field.value, opened);
  void nextTick(place);
});

watch(
  () => props.root,
  (root, previous) => {
    if (previous) detach(previous);
    if (root) {
      root.addEventListener("input", onInput);
      root.addEventListener("keydown", onKeydown, true);
      root.addEventListener("keyup", onCaret);
      root.addEventListener("click", onCaret);
      root.addEventListener("focusout", onFocusOut);
    }
  },
  { immediate: true },
);

function detach(root: HTMLElement): void {
  root.removeEventListener("input", onInput);
  root.removeEventListener("keydown", onKeydown, true);
  root.removeEventListener("keyup", onCaret);
  root.removeEventListener("click", onCaret);
  root.removeEventListener("focusout", onFocusOut);
}

onBeforeUnmount(() => {
  if (props.root) detach(props.root);
  close();
});

/** Groupes de la liste, chaque ligne avec sa place dans `items` (option active). */
const groups = computed(() => {
  const variables = variableItems.value.map((item, index) => ({ item, index }));
  const offset = variables.length;
  const dynamics = dynamicItems.value.map((item, index) => ({ item, index: offset + index }));
  return [
    ...(variables.length > 0
      ? [
          {
            id: "variables",
            title: "Variables",
            note: props.step ? "connues à cette étape" : "connues ici",
            items: variables,
          },
        ]
      : []),
    ...(dynamics.length > 0 || dynamicOnly.value
      ? [
          {
            id: "dynamiques",
            title: "Valeurs dynamiques",
            note: "tirée à chaque envoi",
            items: dynamics,
          },
        ]
      : []),
  ];
});
const listLabel = computed(() =>
  dynamicOnly.value ? "Valeurs dynamiques" : "Variables et valeurs dynamiques",
);

function style(): Record<string, string> {
  const p = position.value;
  return p
    ? { top: `${String(p.top)}px`, left: `${String(p.left)}px` }
    : { visibility: "hidden", top: "0", left: "0" };
}
</script>

<template>
  <div v-if="open" ref="popover" class="dynamic-values" :style="style()">
    <div :id="listId" role="listbox" :aria-label="listLabel" class="dynamic-values__list">
      <template v-for="group in groups" :key="group.id">
        <p class="dynamic-values__head" aria-hidden="true">
          <span class="dynamic-values__title">{{ group.title }}</span>
          <span class="dynamic-values__note">{{ group.note }}</span>
        </p>
        <ul role="group" :aria-label="group.title" class="dynamic-values__group">
          <li
            v-for="{ item, index } in group.items"
            :id="optionId(index)"
            :key="`${group.id}:${item.name}`"
            role="option"
            :aria-selected="index === active"
            class="dynamic-values__option"
            :class="{ 'dynamic-values__option--active': index === active }"
            @mousedown.prevent
            @mousemove="active = index"
            @click="choose(index)"
          >
            <span class="dynamic-values__name">{{ item.name }}</span>
            <span class="dynamic-values__desc">{{ item.description }}</span>
            <span v-title-if-cut class="dynamic-values__example">{{ item.example }}</span>
          </li>
        </ul>
      </template>
    </div>
    <p v-if="dynamicOnly && items.length === 0" class="dynamic-values__empty">
      Aucune valeur dynamique « ${{ at?.query }} » : le texte partira tel quel.
    </p>
    <p class="dynamic-values__help">↑ ↓ choisir · Entrée insérer · Échap fermer</p>
  </div>
</template>

<style scoped>
/* Position fixe : `top` et `left` viennent de place(), sous le `{{` du champ. */
.dynamic-values {
  position: fixed;
  z-index: 20;
  width: min(35rem, 90vw);
  box-sizing: border-box;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-lg);
  background: var(--popover-bg, var(--color-surface));
  backdrop-filter: var(--popover-filter, none);
  box-shadow: var(--shadow-popover);
  overflow: hidden;
}

.dynamic-values__head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 0.75rem;
  margin: 0;
  padding: 0.5rem 0.75rem 0.375rem;
}

.dynamic-values__title {
  font-size: var(--text-small);
  font-weight: 600;
  line-height: 1.4;
  color: var(--color-muted);
}

.dynamic-values__note {
  font-size: var(--text-small);
  color: var(--color-muted);
}

.dynamic-values__list {
  max-height: 20rem;
  overflow-y: auto;
}

.dynamic-values__group {
  margin: 0;
  padding: 0;
  list-style: none;
}

/* Le second groupe est séparé du premier par un trait. */
.dynamic-values__group + .dynamic-values__head {
  margin-top: 0.25rem;
  border-top: 1px solid var(--color-border);
}

.dynamic-values__option {
  display: grid;
  /* 9rem : le plus long nom, « $randomAlphaNumeric », sur une ligne. */
  grid-template-columns: 9rem minmax(0, 1fr) minmax(0, 9.5rem);
  align-items: center;
  gap: 0.75rem;
  min-height: var(--control-md);
  padding: 0 0.75rem;
  font-size: var(--text-body);
  color: var(--color-text);
  cursor: pointer;
}

.dynamic-values__option--active {
  background: var(--color-accent-soft);
}

.dynamic-values__name {
  font: 600 var(--text-small) / 1.4 var(--font-mono);
  overflow-wrap: anywhere;
}

.dynamic-values__desc,
.dynamic-values__example {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.dynamic-values__example {
  text-align: right;
  font: var(--text-small) / 1.4 var(--font-mono);
  color: var(--color-muted);
}

.dynamic-values__empty {
  margin: 0;
  padding: 0.5rem 0.75rem;
  font-size: var(--text-small);
  color: var(--color-muted);
}

.dynamic-values__help {
  margin: 0;
  padding: 0.5rem 0.75rem;
  border-top: 1px solid var(--color-border);
  font-size: var(--text-small);
  line-height: 1.5;
  color: var(--color-muted);
}
</style>
