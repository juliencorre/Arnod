<script setup lang="ts" generic="T extends string">
/**
 * Choix segmenté : deux ou trois vues d'un même contenu, une seule montrée (« Corps | En-têtes 4 »,
 * 5.1-b), ou deux valeurs d'un réglage (« Partagée | Locale », 5.1-b ter). Des boutons radio natifs,
 * masqués à l'œil : les flèches, le nom et l'état viennent du navigateur. Pour passer d'une section
 * à une autre, ce sont des onglets (`role="tablist"`).
 */
import { useId } from "vue";

defineProps<{
  /** Nom du groupe, pour les lecteurs d'écran. */
  label: string;
  options: readonly { id: T; label: string; count?: number }[];
}>();
const chosen = defineModel<T>({ required: true });

const name = useId();
</script>

<template>
  <div role="radiogroup" :aria-label="label" class="segments">
    <label v-for="option in options" :key="option.id" class="segments__item">
      <input
        v-model="chosen"
        type="radio"
        class="segments__input visually-hidden"
        :name="name"
        :value="option.id"
      />
      <span
        >{{ option.label
        }}<template v-if="option.count !== undefined">&nbsp;{{ option.count }}</template></span
      >
    </label>
  </div>
</template>

<style scoped>
.segments {
  display: inline-flex;
  flex: none;
  padding: 2px;
  border-radius: var(--radius-md);
  background: var(--color-chip);
}

.segments__item {
  position: relative;
  display: inline-flex;
  align-items: center;
  min-height: 1.5rem;
  padding: 0 0.625rem;
  border-radius: calc(var(--radius-md) - 2px);
  font-size: var(--text-small);
  white-space: nowrap;
  color: var(--color-muted);
  cursor: pointer;
}

.segments__item:hover {
  color: var(--color-text);
}

.segments__item:has(:checked) {
  font-weight: 600;
  color: var(--color-text);
  background: var(--color-surface);
  box-shadow: inset 0 0 0 1px var(--color-border-strong);
}

.segments__item:has(:focus-visible) {
  outline: 2px solid var(--color-focus);
  outline-offset: 1px;
}

@media (forced-colors: active), (prefers-contrast: more) {
  .segments__item:has(:checked) {
    outline: 1px solid currentColor;
  }
}
</style>
