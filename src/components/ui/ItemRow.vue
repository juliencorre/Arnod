<script setup lang="ts">
/**
 * Ligne d'une liste qui choisit ce que montre le détail (docs/plan-recette-courte.md, RE8, RE11) : son
 * nom, sur deux lignes au plus, et ce qui compte à droite ; dessous, son identifiant et où il en est.
 * La liste lui donne son clavier (`useRowKeys`).
 */
import { vTitleIfCut } from "@/lib/truncate";

withDefaults(
  defineProps<{
    title: string;
    code: string;
    /** Après l'identifiant : un dossier, un statut. */
    note?: string;
    /** Le détail la montre. */
    shown: boolean;
    /** Elle ne s'applique plus : son nom est estompé. */
    muted?: boolean;
  }>(),
  { note: "", muted: false },
);
defineSlots<{ end?(): unknown; under?(): unknown }>();
</script>

<template>
  <button
    type="button"
    class="item"
    :class="{ 'item--shown': shown, 'item--muted': muted }"
    :aria-current="shown ? 'true' : undefined"
  >
    <span class="item__line">
      <span v-title-if-cut class="item__title">{{ title }}</span>
      {{ " " }}
      <slot name="end" />
    </span>
    {{ " " }}
    <span class="item__line item__line--under">
      <span class="item__code">{{ code }}</span>
      {{ " " }}
      <span v-if="note" v-title-if-cut class="item__note">{{ note }}</span>
      {{ " " }}
      <slot name="under" />
    </span>
  </button>
</template>

<style scoped>
.item {
  display: flex;
  flex-direction: column;
  gap: 0.125rem;
  width: 100%;
  min-height: var(--control-md);
  padding: 0.375rem 0.625rem;
  border: 0;
  border-radius: var(--radius-md);
  font: inherit;
  text-align: left;
  color: var(--color-text);
  background: none;
  cursor: pointer;
}

.item:hover {
  background-color: var(--color-bg);
}

.item--shown,
.item--shown:hover {
  background-color: var(--color-accent-soft);
}

.item:focus-visible {
  outline: 2px solid var(--color-focus);
  outline-offset: -2px;
}

.item__line {
  display: flex;
  gap: 0.5rem;
  align-items: baseline;
  min-width: 0;
}

.item__title {
  display: -webkit-box;
  flex: 1 1 auto;
  min-width: 0;
  overflow: hidden;
  font-weight: 600;
  overflow-wrap: anywhere;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
}

.item--muted .item__title {
  font-weight: 400;
  color: var(--color-muted);
}

.item__line--under {
  font-size: var(--text-small);
  color: var(--color-muted);
}

.item__code {
  flex: none;
  font-family: var(--font-mono);
  font-weight: 600;
}

.item__note {
  flex: 1 1 auto;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
</style>
