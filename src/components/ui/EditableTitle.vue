<script setup lang="ts">
/**
 * Titre modifiable sur place (étude des parcours, X1 et X6) : le nom d'une requête, d'un test ou
 * d'un dossier, écrit comme un titre. Il n'est validé que par Entrée ou à la sortie du champ, jamais
 * pendant la frappe : `commit` reçoit le nouveau nom (sans espaces autour), seulement s'il a changé
 * et n'est pas vide. Échap rend le nom d'origine. Le parent renomme par la même commande que
 * « Renommer » et repasse le nom retenu par `name`.
 */
import { ref, watch } from "vue";

const props = withDefaults(
  defineProps<{
    /** Nom actuel. */
    name: string;
    /** Nom accessible du champ (« Nom de la requête »). */
    label: string;
    /** Lecture seule : le titre s'affiche sans champ. */
    readonly?: boolean;
  }>(),
  { readonly: false },
);
const emit = defineEmits<{ commit: [name: string] }>();

const draft = ref(props.name);
const input = ref<HTMLInputElement | null>(null);

watch(
  () => props.name,
  (name) => {
    if (document.activeElement !== input.value) draft.value = name;
  },
);

function commit() {
  const name = draft.value.trim();
  if (name === "" || name === props.name) {
    draft.value = props.name;
    return;
  }
  emit("commit", name);
}

function onKeydown(event: KeyboardEvent) {
  if (event.key === "Enter") {
    event.preventDefault();
    input.value?.blur();
  } else if (event.key === "Escape") {
    event.preventDefault();
    event.stopPropagation();
    draft.value = props.name;
    input.value?.blur();
  }
}

/** Place le curseur dans le titre, nom sélectionné (création nommée sur place, F2). */
function focus(select = true) {
  input.value?.focus();
  if (select) input.value?.select();
}

/** Rend le nom retenu par le parent (renommage refusé par le cœur). */
function reset() {
  draft.value = props.name;
}

defineExpose({ focus, reset });
</script>

<template>
  <span v-if="readonly" class="editable-title editable-title--readonly">{{ name }}</span>
  <span v-else class="editable-title" :data-value="draft || ' '">
    <input
      ref="input"
      v-model="draft"
      class="editable-title__input"
      type="text"
      spellcheck="false"
      autocomplete="off"
      :aria-label="label"
      :size="1"
      @keydown="onKeydown"
      @blur="commit"
    />
  </span>
</template>

<style scoped>
/* Le champ prend la largeur de son texte : un calque invisible (::after) donne la taille. */
.editable-title {
  position: relative;
  display: inline-grid;
  min-width: 2ch;
  max-width: 100%;
  font-size: var(--text-body-large);
  font-weight: 600;
  color: var(--color-text);
}

.editable-title::after,
.editable-title__input {
  grid-area: 1 / 1;
  padding: 0.125rem 0.25rem;
  font: inherit;
  letter-spacing: inherit;
  white-space: pre;
}

.editable-title::after {
  content: attr(data-value);
  visibility: hidden;
  border: 1px solid transparent;
  overflow: hidden;
}

.editable-title__input {
  box-sizing: border-box;
  width: 100%;
  min-width: 0;
  min-height: 0;
  /* Sans largeur propre : le calque du texte seul donne la taille (pas de blanc après « v2 »). */
  contain: inline-size;
  border: 1px solid transparent;
  border-radius: var(--radius-md);
  background-color: transparent;
  color: inherit;
  text-overflow: ellipsis;
}

.editable-title__input:hover {
  border-color: var(--color-border);
}

.editable-title__input:focus-visible,
.editable-title__input:focus {
  border-color: var(--color-focus);
  outline: none;
  background-color: var(--color-surface);
}

.editable-title--readonly {
  display: inline-block;
  overflow: hidden;
  padding: 0.125rem 0.25rem;
  text-overflow: ellipsis;
  white-space: nowrap;
}
</style>
