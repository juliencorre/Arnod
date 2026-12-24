<script setup lang="ts">
/**
 * Bouton de l'application : principal (accent), secondaire, danger ou lien. `small` : dans une ligne
 * de titre, une barre d'outils ou une liste.
 */
withDefaults(
  defineProps<{
    variant?: "primary" | "secondary" | "danger" | "link";
    type?: "button" | "submit";
    disabled?: boolean;
    small?: boolean;
  }>(),
  { variant: "secondary", type: "button", disabled: false, small: false },
);
</script>

<template>
  <button
    :type="type"
    class="button"
    :class="[`button--${variant}`, { 'button--small': small }]"
    :disabled="disabled"
  >
    <slot />
  </button>
</template>

<style scoped>
.button {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 0.375rem;
  min-height: var(--control-md);
  padding: 0 0.75rem;
  border: 1px solid transparent;
  border-radius: var(--radius-md);
  font: inherit;
  font-weight: 600;
  line-height: 1.25;
  cursor: pointer;
  transition:
    background-color 120ms ease,
    border-color 120ms ease,
    transform 160ms var(--ease-settle);
}

.button--small {
  min-height: var(--control-sm);
  padding: 0 0.625rem;
}

.button:not(:disabled):active {
  transition-duration: 0s;
  filter: brightness(0.92);
}

@media (prefers-reduced-motion: no-preference) {
  .button:active:not(:disabled, .button--link) {
    transform: scale(0.975);
  }
}

.button:focus-visible {
  outline: 2px solid var(--color-focus);
  outline-offset: 2px;
}

.button:disabled {
  cursor: not-allowed;
  opacity: 0.55;
}

.button--primary {
  color: var(--color-accent-text);
  background: var(--color-accent);
}

.button--primary:hover:not(:disabled) {
  background: var(--color-accent-hover);
}

.button--secondary {
  color: var(--color-text);
  background: var(--color-surface);
  border-color: var(--color-border);
}

.button--secondary:hover:not(:disabled) {
  border-color: var(--color-border-strong);
  background: var(--color-bg);
}

.button--danger {
  color: var(--color-danger);
  background: var(--color-surface);
  border-color: var(--color-border);
}

.button--danger:hover:not(:disabled) {
  border-color: var(--color-danger);
  background: var(--color-danger-soft);
}

.button--link {
  min-height: var(--control-xs);
  padding: 0;
  color: var(--color-link);
  background: none;
}

.button--link:hover:not(:disabled) {
  text-decoration: underline;
}
</style>
