<script setup lang="ts">
/**
 * Commande réduite à son icône, au bout d'une rangée d'onglets ou d'un titre (docs/plan-meme-barre.md,
 * R5) : copier, filtrer. Son nom est lu à voix haute et montré en infobulle. `pressed` : ce qu'elle
 * ouvre est montré.
 */
import { useTemplateRef } from "vue";

const PATHS = {
  copy: ["M5.5 5.5h7v8h-7z", "M3.5 10.5v-8h7"],
  filter: ["M2.5 3h11l-4.3 5.2v4.3l-2.4 1V8.2L2.5 3Z"],
} as const;

withDefaults(
  defineProps<{
    icon: keyof typeof PATHS;
    label: string;
    /** Infobulle, si elle en dit plus que `label` (un raccourci). */
    hint?: string;
    pressed?: boolean;
  }>(),
  { hint: undefined, pressed: undefined },
);

const button = useTemplateRef<HTMLButtonElement>("button");
defineExpose({
  focus(): void {
    button.value?.focus();
  },
});
</script>

<template>
  <button
    ref="button"
    type="button"
    class="icon-button"
    :class="{ 'icon-button--on': pressed }"
    :aria-label="label"
    :title="hint ?? label"
    :aria-pressed="pressed"
  >
    <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
      <path v-for="path in PATHS[icon]" :key="path" :d="path" />
    </svg>
  </button>
</template>

<style scoped>
.icon-button {
  display: inline-flex;
  flex: none;
  align-items: center;
  justify-content: center;
  width: var(--control-sm);
  height: var(--control-sm);
  padding: 0;
  border: 0;
  border-radius: var(--radius-md);
  color: var(--color-muted);
  background: none;
  cursor: pointer;
}

.icon-button svg {
  fill: none;
  stroke: currentColor;
  stroke-width: 1.4;
  stroke-linecap: round;
  stroke-linejoin: round;
}

/* Ce qu'elle ouvre est montré : l'état reste visible. */
.icon-button--on {
  color: var(--color-link);
  background-color: var(--color-accent-soft);
}

.icon-button:hover {
  color: var(--color-text);
  background-color: var(--color-chip);
}

.icon-button:focus-visible {
  outline: 2px solid var(--color-focus);
  outline-offset: -2px;
}

.icon-button:disabled {
  color: var(--color-subtle);
  background: none;
  cursor: default;
}
</style>
