<script setup lang="ts">
/**
 * Cadre de dépôt (docs/plan-glisser-partout.md ; 2.3-c, 4.7-a ter, 6.3-e bis) : il entoure ce qui
 * recevra ce qu'on glisse, et sa phrase dit ce qui va se passer. Il couvre son parent, qui doit être
 * positionné ; le pointeur passe au travers. `below` : la phrase se pose dessous, faute de hauteur.
 */
defineProps<{ text: string; detail?: string; below?: boolean }>();
</script>

<template>
  <div class="drop-frame" aria-hidden="true">
    <p class="drop-frame__label" :class="{ 'drop-frame__label--below': below }">
      <span class="drop-frame__text">{{ text }}</span>{{ " "
      }}<span v-if="detail" class="drop-frame__detail">{{ detail }}</span>
    </p>
  </div>
</template>

<style scoped>
.drop-frame {
  position: absolute;
  z-index: 25;
  inset: 0;
  box-sizing: border-box;
  border: 2px solid var(--color-link);
  border-radius: var(--radius-md);
  pointer-events: none;
}

.drop-frame__label {
  position: absolute;
  top: 0.875rem;
  left: 50%;
  display: flex;
  flex-direction: column;
  gap: 0.125rem;
  align-items: center;
  box-sizing: border-box;
  width: max-content;
  max-width: calc(100% - 1rem);
  margin: 0;
  padding: 0.5rem 1rem;
  border: 1px solid var(--color-link);
  border-radius: var(--radius-md);
  text-align: center;
  background-color: var(--color-accent-soft);
  box-shadow: var(--shadow-popover);
  transform: translateX(-50%);
}

.drop-frame__label--below {
  top: calc(100% + 0.25rem);
}

.drop-frame__text {
  font-weight: 600;
  color: var(--color-link);
}

.drop-frame__detail {
  font-size: var(--text-small);
  color: var(--color-muted);
}
</style>
