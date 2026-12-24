<script setup lang="ts">
/**
 * Champ d'étiquettes (4.9-c) : celles qui sont choisies s'y rangent en pastilles, celles du projet se
 * proposent dessous avec ce qu'elles comptent. Contrairement à `TagsEditor`, il n'en crée pas : il
 * choisit. Un texte sans proposition est gardé tel quel, l'étiquette peut être posée plus tard.
 *
 * Entrée ou une virgule ajoute la proposition choisie, sinon le texte ; ⌫ dans un champ vide retire
 * la dernière pastille ; quitter le champ garde ce qui est tapé.
 */
import { computed, onMounted, ref, useId, useTemplateRef, watch } from "vue";

import { suggestionId } from "@/components/ui/suggest";
import SuggestList from "@/components/ui/SuggestList.vue";
import { useSuggestions } from "@/composables/useSuggestions";
import { countLabel } from "@/lib/format";
import { foldTag, suggestTags, type TagCount } from "@/lib/tags";

const props = withDefaults(
  defineProps<{
    label: string;
    /** Étiquettes à proposer, et combien d'éléments les portent. */
    counts: readonly TagCount[];
    /** Ce qui est compté : « test », « tests ». */
    unit: readonly [one: string, many: string];
    /** Le curseur s'y pose, et les propositions se montrent, dès que le champ paraît. */
    focused?: boolean;
    invalid?: boolean;
    /** Identifiant du message écrit sous le champ. */
    describedby?: string;
  }>(),
  { focused: false, invalid: false, describedby: undefined },
);
const tags = defineModel<string[]>({ required: true });

const listId = useId();
const frame = useTemplateRef<HTMLElement>("frame");
const input = useTemplateRef<HTMLInputElement>("input");
const text = ref("");

const found = computed(() => suggestTags(props.counts, text.value, tags.value).items);
const options = computed(() =>
  found.value.map(({ tag, count }) => ({
    id: tag,
    label: `#${tag}`,
    detail: countLabel(count, ...props.unit),
  })),
);
const { open, active, show, close, onKeydown } = useSuggestions(
  () => found.value.length,
  (index) => {
    add(found.value[index]?.tag ?? "");
  },
);

/** Range une étiquette, sans doublon ; le champ se vide et propose les suivantes. */
function add(written: string): void {
  const tag = written.trim().replace(/^#/, "");
  text.value = "";
  if (tag === "" || tags.value.some((t) => foldTag(t) === foldTag(tag))) return;
  tags.value = [...tags.value, tag];
}

function remove(tag: string): void {
  tags.value = tags.value.filter((t) => t !== tag);
  input.value?.focus();
}

function onKey(event: KeyboardEvent): void {
  if (event.isComposing || onKeydown(event)) return;
  const written = text.value.trim() !== "";
  if ((event.key === "Enter" || event.key === ",") && written) add(text.value);
  else if (event.key === "Backspace" && text.value === "" && tags.value.length > 0)
    tags.value = tags.value.slice(0, -1);
  else return;
  event.preventDefault();
}

function leave(): void {
  add(text.value);
  close();
}

// Un texte tapé met en avant la première proposition ; vide, Entrée valide le formulaire.
watch(text, (value) => {
  if (value.trim() !== "" || open.value) show(value.trim() === "" ? -1 : 0);
});
onMounted(() => {
  if (props.focused) input.value?.focus();
});
</script>

<template>
  <div ref="frame" class="tags-field field-group" @click="input?.focus()">
    <span v-for="tag in tags" :key="tag" class="tags-field__tag">
      #{{ tag }}
      <button
        type="button"
        class="tags-field__remove"
        :aria-label="`Retirer l'étiquette ${tag}`"
        @mousedown.prevent
        @click.stop="remove(tag)"
      >
        ×
      </button>
    </span>
    <input
      ref="input"
      v-model="text"
      class="field--bare tags-field__input"
      type="text"
      role="combobox"
      autocomplete="off"
      aria-autocomplete="list"
      :aria-label="label"
      :aria-expanded="open"
      :aria-controls="open ? listId : undefined"
      :aria-activedescendant="open && active >= 0 ? suggestionId(listId, active) : undefined"
      :aria-invalid="invalid || undefined"
      :aria-describedby="describedby"
      @focus="show()"
      @keydown="onKey"
      @blur="leave"
    />
    <SuggestList
      v-if="open"
      :id="listId"
      label="Étiquettes du projet"
      :options="options"
      :active="active"
      :anchor="frame"
      @choose="add(found[$event]?.tag ?? '')"
      @hover="active = $event"
    />
  </div>
</template>

<style scoped>
.tags-field {
  flex-wrap: wrap;
  gap: 0.25rem;
  padding: 0.1875rem 0.375rem;
  cursor: text;
}

.tags-field__tag {
  display: inline-flex;
  align-items: center;
  min-height: var(--control-xs);
  padding-left: 0.5rem;
  border-radius: var(--radius-pill);
  font-size: var(--text-small);
  overflow-wrap: anywhere;
  background: var(--color-chip);
}

.tags-field__remove {
  display: inline-grid;
  place-items: center;
  width: var(--control-xs);
  height: var(--control-xs);
  padding: 0;
  border: 0;
  border-radius: var(--radius-pill);
  font: inherit;
  color: var(--color-muted);
  background: none;
  cursor: pointer;
}

.tags-field__remove:hover {
  color: var(--color-text);
}

.tags-field__remove:focus-visible {
  outline: 2px solid var(--color-focus);
  outline-offset: -2px;
}

.tags-field__input {
  flex: 1 1 6rem;
  min-width: 6rem;
  min-height: var(--control-xs);
  padding: 0 0.25rem;
}
</style>
