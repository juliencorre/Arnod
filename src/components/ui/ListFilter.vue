<script setup lang="ts">
/**
 * Filtre d'une liste (docs/plan-recette-courte.md, R8, RE9), le même partout : un champ de recherche
 * si la liste en a un, un seul « Filtrer ▾ », et les critères posés, qui se lisent et se retirent
 * au-dessus d'elle.
 */
import { nextTick, onBeforeUnmount, onMounted, useTemplateRef } from "vue";

import FilterChip from "@/components/ui/FilterChip.vue";
import type { Criterion } from "@/components/ui/listFilter";
import type { MenuItem } from "@/components/ui/menu";
import MenuButton from "@/components/ui/MenuButton.vue";
import SearchInput from "@/components/ui/SearchInput.vue";

defineProps<{
  /** « Filtrer les exigences » : ce que filtre le bouton, à voix haute. */
  label: string;
  items: MenuItem[];
  criteria: readonly Criterion[];
  /** Nom du champ de recherche ; sans lui, la liste n'en a pas. */
  search?: string;
}>();
const text = defineModel<string>("text", { default: "" });
const emit = defineEmits<{ select: [id: string]; remove: [id: string] }>();

const root = useTemplateRef<HTMLElement>("root");

/** Le × disparaît avec son critère : le focus passe au bouton qui l'a posé. */
async function remove(id: string): Promise<void> {
  emit("remove", id);
  await nextTick();
  root.value?.querySelector<HTMLElement>(".list-filter__button")?.focus();
}

/** La liste défile sous lui : une ligne choisie au clavier s'arrête plus bas que ce qu'il cache. */
let observer: ResizeObserver | null = null;
onMounted(() => {
  const filter = root.value;
  const list = filter?.parentElement;
  if (!filter || !list || typeof ResizeObserver === "undefined") return;
  observer = new ResizeObserver(() => {
    list.style.scrollPaddingTop = `${String(filter.offsetHeight)}px`;
  });
  observer.observe(filter);
});
onBeforeUnmount(() => observer?.disconnect());
</script>

<template>
  <div ref="root" class="list-filter" role="group" :aria-label="label">
    <SearchInput
      v-if="search !== undefined"
      v-model="text"
      class="list-filter__search"
      :label="search"
      placeholder="Rechercher…"
    />
    <span v-else class="list-filter__criteria">
      <FilterChip v-for="c in criteria" :key="c.id" :label="c.label" @remove="remove(c.id)" />
    </span>
    <MenuButton
      class="list-filter__button"
      label="Filtrer"
      :spoken="label"
      :items="items"
      align="start"
      small
      @select="emit('select', $event)"
    />
    <span
      v-if="search !== undefined && criteria.length > 0"
      class="list-filter__criteria list-filter__criteria--below"
    >
      <FilterChip v-for="c in criteria" :key="c.id" :label="c.label" @remove="remove(c.id)" />
    </span>
  </div>
</template>

<style scoped>
.list-filter {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
  align-items: flex-start;
}

/* En tête d'une liste, il reste visible quand elle défile. */
.page__list > .list-filter {
  position: sticky;
  z-index: 1;
  top: -0.5rem;
  margin: -0.5rem -0.5rem 0.25rem;
  padding: 0.75rem 0.75rem 0.5rem;
  background-color: var(--color-surface);
}

.list-filter__search {
  flex: 1 1 6rem;
  width: auto;
  min-width: 0;
  min-height: var(--control-sm);
}

.list-filter__criteria {
  display: flex;
  flex: 1 1 0;
  flex-wrap: wrap;
  gap: 0.375rem;
  min-width: 0;
  /* La première ligne de critères, face au milieu du bouton. */
  padding: 0.125rem 0;
}

.list-filter__criteria--below {
  flex-basis: 100%;
  padding: 0;
}
</style>
