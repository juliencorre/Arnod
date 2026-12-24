<script setup lang="ts">
/**
 * État d'un élément de la recette (version, validation, campagne, anomalie, gravité) : un mot dans
 * une pastille, la même partout. Sa teinte appuie le mot, elle ne le remplace jamais.
 */
import type { StateTone } from "@/components/ui/stateTag";

withDefaults(defineProps<{ label: string; tone?: StateTone }>(), { tone: "neutral" });
</script>

<template>
  <span class="state-tag" :class="`state-tag--${tone}`">{{ label }}</span>
</template>

<style scoped>
.state-tag {
  display: inline-block;
  flex: none;
  padding: 0.0625rem 0.5rem;
  border-radius: var(--radius-pill);
  font-size: var(--text-small);
  font-weight: 400;
  white-space: nowrap;
  color: var(--color-muted);
  background-color: var(--color-chip);
}

.state-tag--current {
  color: var(--color-text);
  background-color: var(--color-accent-soft);
}

.state-tag--ok {
  color: var(--color-success);
  background-color: var(--color-success-soft);
}

.state-tag--ko {
  color: var(--color-danger);
  background-color: var(--color-danger-soft);
}
</style>
