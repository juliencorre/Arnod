<script setup lang="ts">
/**
 * Liste à choix unique dans une fenêtre (« Ranger dans » de 2.2-b et 3.2-c, « Projet » de 2.2-d) :
 * motif WAI-ARIA « listbox », un seul arrêt de tabulation, la sélection suit ↑ ↓ (Début, Fin) ;
 * l'option choisie est sur fond accent doux, marquée ✓. Les options se rangent par groupe titré ;
 * une note à droite (« proposé », « dernier ouvert ») ; le pied (`footer`) reçoit une action hors
 * de la liste (« Créer un projet… »). Un champ de recherche au-dessus la commande sans perdre le
 * curseur (motif « combobox ») par `listId`, `activeId` et `onKeydown`.
 */
import { computed, nextTick, useId } from "vue";

export interface ChoiceItem {
  id: string;
  label: string;
  /** Début estompé du libellé (« commandes / »), avant `label` en gras. */
  prefix?: string;
  /** Note à droite (« proposé », « 3 étapes · devient l'étape 4 »). */
  note?: string;
  /** La note est mise en avant (« proposé »). */
  accent?: boolean;
  /** Titre du groupe de l'option ; un nouveau titre ouvre un groupe. */
  group?: string;
}

const props = defineProps<{ items: ChoiceItem[]; label: string }>();
const selected = defineModel<string | null>({ required: true });
defineSlots<{ footer?(): unknown }>();

const uid = useId();

interface Group {
  title: string | null;
  items: ChoiceItem[];
}

const groups = computed<Group[]>(() => {
  const out: Group[] = [];
  for (const item of props.items) {
    const title = item.group ?? null;
    const last = out.at(-1);
    if (last?.title === title) last.items.push(item);
    else out.push({ title, items: [item] });
  }
  return out;
});

function optionId(id: string): string {
  return `${uid}-${String(props.items.findIndex((item) => item.id === id))}`;
}

function choose(id: string): void {
  selected.value = id;
  void nextTick(() => {
    document.getElementById(optionId(id))?.scrollIntoView({ block: "nearest" });
  });
}

function onKeydown(event: KeyboardEvent): void {
  const list = props.items;
  if (list.length === 0) return;
  const index = list.findIndex((item) => item.id === selected.value);
  let next: number;
  if (event.key === "ArrowDown") next = index < 0 ? 0 : Math.min(index + 1, list.length - 1);
  else if (event.key === "ArrowUp") next = index < 0 ? 0 : Math.max(index - 1, 0);
  else if (event.key === "Home") next = 0;
  else if (event.key === "End") next = list.length - 1;
  else return;
  event.preventDefault();
  const item = list[next];
  if (item) choose(item.id);
}

/** Option choisie, pour `aria-activedescendant`. */
const activeId = computed(() => (selected.value === null ? undefined : optionId(selected.value)));

defineExpose({ listId: `${uid}-liste`, activeId, onKeydown });
</script>

<template>
  <div class="choices">
    <div
      :id="`${uid}-liste`"
      role="listbox"
      class="choices__list"
      tabindex="0"
      :aria-label="label"
      :aria-activedescendant="activeId"
      @keydown="onKeydown"
    >
      <div
        v-for="(group, g) in groups"
        :key="g"
        :role="group.title === null ? undefined : 'group'"
        :aria-label="group.title ?? undefined"
      >
        <p v-if="group.title !== null" class="choices__group" aria-hidden="true">
          {{ group.title }}
        </p>
        <div
          v-for="item in group.items"
          :id="optionId(item.id)"
          :key="item.id"
          role="option"
          class="choices__option"
          :class="{ 'choices__option--selected': item.id === selected }"
          :aria-selected="item.id === selected"
          @mousedown.prevent
          @click="choose(item.id)"
        >
          <span class="choices__label">
            <span v-if="item.prefix" class="choices__prefix">{{ item.prefix }}</span>
            <span class="choices__name">{{ item.label }}</span>
          </span>
          <span
            v-if="item.note"
            class="choices__note"
            :class="{ 'choices__note--accent': item.accent }"
          >
            {{ item.note }}
          </span>
          <span v-if="item.id === selected" class="choices__check" aria-hidden="true">✓</span>
        </div>
      </div>
    </div>
    <div v-if="$slots.footer" class="choices__footer">
      <slot name="footer" />
    </div>
  </div>
</template>

<style scoped>
.choices {
  display: flex;
  flex-direction: column;
  border: 1px solid var(--color-border-strong);
  border-radius: var(--radius-md);
  background-color: var(--color-surface);
}

.choices__list {
  max-height: 16rem;
  padding: 0.25rem;
  overflow-y: auto;
  border-radius: var(--radius-md);
}

.choices__list:focus-visible {
  outline: 2px solid var(--color-focus);
  outline-offset: 1px;
}

.choices__group {
  margin: 0;
  padding: 0.5rem 0.5rem 0.25rem;
  font-size: var(--text-small);
  font-weight: 600;
  color: var(--color-muted);
}

.choices__option {
  display: flex;
  align-items: center;
  gap: 0.75rem;
  min-height: var(--control-md);
  padding: 0 0.5rem;
  border-radius: var(--radius-sm);
  cursor: pointer;
}

.choices__option:hover {
  background-color: var(--color-chip);
}

.choices__option--selected,
.choices__option--selected:hover {
  background-color: var(--color-accent-soft);
}

.choices__label {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.choices__prefix {
  color: var(--color-muted);
}

.choices__option--selected .choices__name {
  font-weight: 600;
}

.choices__note {
  flex: none;
  font-size: var(--text-small);
  color: var(--color-muted);
}

.choices__note--accent {
  font-weight: 600;
  color: var(--color-link);
}

.choices__check {
  flex: none;
  color: var(--color-link);
}

.choices__footer {
  padding: 0.25rem;
  border-top: 1px solid var(--color-border);
}
</style>
