<script setup lang="ts">
/**
 * Critère posé sur une liste (docs/plan-recette-courte.md, R8) : il se lit au-dessus d'elle, et son ×
 * le retire.
 */
defineProps<{ label: string }>();
const emit = defineEmits<{ remove: [] }>();
</script>

<template>
  <span class="filter-chip">
    <span class="filter-chip__label">{{ label }}</span>
    <button
      type="button"
      class="filter-chip__remove"
      :aria-label="`Retirer ${label} du filtre`"
      @click="emit('remove')"
    >
      ×
    </button>
  </span>
</template>

<style scoped>
.filter-chip {
  display: inline-flex;
  flex: 0 1 auto;
  align-items: center;
  min-width: 0;
  padding-left: 0.625rem;
  border-radius: var(--radius-pill);
  font-size: var(--text-small);
  font-weight: 600;
  color: var(--color-link);
  background-color: var(--color-accent-soft);
}

.filter-chip__label {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.filter-chip__remove {
  flex: none;
  min-width: var(--control-xs);
  min-height: var(--control-xs);
  padding: 0;
  border: 0;
  border-radius: var(--radius-pill);
  color: inherit;
  background: none;
  cursor: pointer;
}

.filter-chip__remove:hover {
  color: var(--color-danger);
}

.filter-chip__remove:focus-visible {
  outline: 2px solid var(--color-focus);
  outline-offset: -2px;
}
</style>
