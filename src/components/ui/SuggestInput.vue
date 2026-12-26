<script setup lang="ts">
/**
 * Champ de texte qui propose les noms déjà connus (docs/plan-recette-courte.md, RE2 ; 6.3-b) : on
 * écrit ce qu'on veut, et un nom connu se reprend au lieu de se retaper.
 *
 * Taper montre les noms qui répondent, ↓ les montre tous ; Entrée prend celui qui est choisi, sinon
 * elle valide le formulaire. « ▾ » est le double de ↓ à la souris, comme sur une liste déroulante.
 */
import { computed, ref, useId, useTemplateRef } from "vue";

import { suggestionId } from "@/components/ui/suggest";
import SuggestList from "@/components/ui/SuggestList.vue";
import { useSuggestions } from "@/composables/useSuggestions";
import { foldTag } from "@/lib/tags";

const props = withDefaults(
  defineProps<{
    /** Identifiant du champ, visé par son `<label for>`. */
    id: string;
    /** Ce que la liste contient, pour un lecteur d'écran. */
    listLabel: string;
    names: readonly string[];
    invalid?: boolean;
    /** Identifiant du message écrit sous le champ. */
    describedby?: string;
  }>(),
  { invalid: false, describedby: undefined },
);
const text = defineModel<string>({ required: true });

const listId = useId();
const input = useTemplateRef<HTMLInputElement>("input");
/** Demandée par « ▾ » ou ↓, la liste montre tous les noms ; à la frappe, ceux qui répondent. */
const all = ref(false);

const shown = computed(() => {
  if (all.value) return props.names;
  const typed = foldTag(text.value.trim());
  return props.names.filter((name) => foldTag(name).includes(typed) && name !== text.value);
});
const options = computed(() => shown.value.map((name) => ({ id: name, label: name })));
/** Un seul nom connu, déjà écrit : il n'y a rien d'autre à choisir. */
const useful = computed(() => props.names.some((name) => name !== text.value));

const { open, active, show, close, onKeydown } = useSuggestions(
  () => shown.value.length,
  choose,
  showAll,
);

function choose(index: number): void {
  text.value = shown.value[index] ?? text.value;
  close();
}

function showAll(): void {
  all.value = true;
  show(props.names.indexOf(text.value));
}

function onInput(event: Event): void {
  text.value = (event.target as HTMLInputElement).value;
  all.value = false;
  show();
}

/** « ▾ » : un clic montre la liste, un second la referme ; le champ garde le focus. */
function toggle(): void {
  input.value?.focus();
  if (open.value) close();
  else showAll();
}
</script>

<template>
  <span class="suggest-field">
    <input
      :id="id"
      ref="input"
      class="suggest-field__input"
      :class="{ 'suggest-field__input--more': useful }"
      type="text"
      role="combobox"
      autocomplete="off"
      aria-autocomplete="list"
      :aria-expanded="open"
      :aria-controls="open ? listId : undefined"
      :aria-activedescendant="open && active >= 0 ? suggestionId(listId, active) : undefined"
      :aria-invalid="invalid || undefined"
      :aria-describedby="describedby"
      :value="text"
      @input="onInput"
      @keydown="onKeydown"
      @blur="close"
    />
    <button
      v-if="useful"
      type="button"
      class="suggest-field__more"
      tabindex="-1"
      aria-hidden="true"
      @mousedown.prevent
      @click="toggle"
    >
      <svg width="10" height="10" viewBox="0 0 10 10"><path d="M2 3.5 5 6.5 8 3.5" /></svg>
    </button>
    <SuggestList
      v-if="open"
      :id="listId"
      :label="listLabel"
      :options="options"
      :active="active"
      :anchor="input"
      @choose="choose"
      @hover="active = $event"
    />
  </span>
</template>

<style scoped>
.suggest-field {
  position: relative;
  display: flex;
  min-width: 0;
}

.suggest-field__input {
  box-sizing: border-box;
  width: 100%;
  min-width: 0;
}

.suggest-field__input--more {
  padding-right: var(--control-sm);
}

.suggest-field__more {
  position: absolute;
  inset: 0 0 0 auto;
  display: grid;
  place-items: center;
  width: var(--control-sm);
  min-height: var(--control-sm);
  padding: 0;
  border: 0;
  background: none;
  cursor: pointer;
}

.suggest-field__more path {
  fill: none;
  stroke: var(--color-muted);
  stroke-width: 1.6;
  stroke-linecap: round;
  stroke-linejoin: round;
}
</style>
