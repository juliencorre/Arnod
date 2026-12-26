<script setup lang="ts" generic="T extends string">
/**
 * Rangée d'onglets d'une page ou d'un volet (docs/plan-meme-barre.md, R4, MB2), la même partout :
 * l'onglet choisi est en 600, souligné de l'accent à la largeur de son texte ; un onglet vide est
 * estompé ; un nombre tient dans une pastille. Un seul arrêt de tabulation, ← et → passent de l'un à
 * l'autre. Le créneau range ce qui suit les onglets : « ⋯ », « Filtrer ▾ », un fait.
 *
 * Pour un choix court et exclusif dans une page (le filtre d'une liste), c'est `SegmentedControl`.
 */
import type { RowTab } from "@/components/ui/tabs";
import { onTablistKeydown } from "@/lib/tablist";

withDefaults(
  defineProps<{
    /** Nom de la rangée, pour les lecteurs d'écran. */
    label: string;
    tabs: readonly RowTab<T>[];
    /** Rangée d'une page, sous sa barre : mêmes marges et même fond qu'elle. */
    page?: boolean;
    /** Identifiant du panneau montré (`aria-controls`). */
    panel?: string;
    /** Identifiant de chaque onglet, qui nomme son panneau (`aria-labelledby`). */
    tabId?: (id: T) => string;
    /** Classe ajoutée à chaque onglet. */
    tabClass?: string;
    /** Attributs et écouteurs d'un onglet (dépôt d'une valeur reçue). */
    tabAttrs?: (id: T) => Record<string, unknown>;
  }>(),
  {
    page: false,
    panel: undefined,
    tabId: undefined,
    tabClass: undefined,
    tabAttrs: undefined,
  },
);
const chosen = defineModel<T>({ required: true });
</script>

<template>
  <div class="tab-row" :class="{ 'tab-row--page': page }">
    <div role="tablist" class="tab-row__tabs" :aria-label="label" @keydown="onTablistKeydown">
      <button
        v-for="tab in tabs"
        :id="tabId?.(tab.id)"
        :key="tab.id"
        v-bind="tabAttrs?.(tab.id)"
        type="button"
        role="tab"
        class="tab-row__tab"
        :class="[tabClass, { 'tab-row__tab--empty': tab.empty && tab.id !== chosen }]"
        :aria-selected="tab.id === chosen"
        :aria-controls="panel"
        :tabindex="tab.id === chosen ? 0 : -1"
        @click="chosen = tab.id"
      >
        {{ tab.label }}
        <template v-if="tab.count">
          <span
            class="tab-row__count"
            :class="tab.tone && `tab-row__count--${tab.tone}`"
            :aria-hidden="tab.spoken ? 'true' : undefined"
            >{{ tab.count }}</span
          >
          <span v-if="tab.spoken" class="visually-hidden">{{ tab.spoken }}</span>
        </template>
      </button>
    </div>
    <slot />
  </div>
</template>

<style scoped>
.tab-row {
  display: flex;
  flex: none;
  align-items: center;
  gap: 0.5rem;
  min-width: 0;
  border-bottom: 1px solid var(--color-border);
}

/* Ce qui suit les onglets d'une page passe sous eux plutôt que de les couper. */
.tab-row--page {
  flex-wrap: wrap;
  row-gap: 0;
  padding: 0 1.25rem;
  background-color: var(--color-surface);
}

.tab-row--page > :deep(:not(.tab-row__tabs)) {
  margin-block: 0.25rem;
}

/* Les onglets prennent la hauteur de la rangée ; ceux qui débordent défilent ; leur marge laisse la place du contour de focus. */
.tab-row__tabs {
  display: flex;
  flex: 0 1 auto;
  gap: 0.8125rem;
  min-width: 0;
  min-height: 2.25rem;
  margin-inline: -0.25rem;
  padding-inline: 0.25rem;
  overflow-x: auto;
  scrollbar-width: none;
  align-self: stretch;
}

.tab-row__tabs::-webkit-scrollbar {
  display: none;
}

.tab-row__tab {
  flex: none;
  margin-inline: -0.25rem;
  padding: 0 0.25rem;
  border: 0;
  border-radius: var(--radius-md);
  white-space: nowrap;
  color: var(--color-muted);
  background: none;
  cursor: pointer;
  align-self: stretch;
}

.tab-row__tab:hover {
  color: var(--color-text);
}

.tab-row__tab--empty {
  color: var(--color-subtle);
}

/* Trait sous le texte seul, à sa largeur. */
.tab-row__tab[aria-selected="true"] {
  font-weight: 600;
  color: var(--color-text);
  background: linear-gradient(var(--color-accent), var(--color-accent)) content-box no-repeat
    bottom / 100% 2px;
}

.tab-row__count {
  margin-left: 0.25rem;
  padding: 0 0.375rem;
  border-radius: var(--radius-pill);
  font-size: var(--text-caption);
  font-variant-numeric: tabular-nums;
  background: var(--color-chip);
}

.tab-row__count--ok,
.tab-row__count--ko {
  font-weight: 600;
}

.tab-row__count--ok {
  color: var(--color-success);
  background: var(--color-success-soft);
}

.tab-row__count--ko {
  color: var(--color-danger);
  background: var(--color-danger-soft);
}

.tab-row__tab:focus-visible {
  outline: 2px solid var(--color-focus);
  outline-offset: -2px;
}
</style>
