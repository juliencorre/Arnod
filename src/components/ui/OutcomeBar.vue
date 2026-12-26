<script setup lang="ts">
/**
 * Part de ce qui a réussi, puis de ce qui a échoué, sur un tout : l'avancement d'une exécution, la
 * couverture d'un type d'exigence. Les nombres sont écrits à côté ; sans `label`, la barre n'est
 * qu'un repère pour l'œil.
 */
const props = withDefaults(
  defineProps<{ passed: number; failed?: number; total: number; label?: string }>(),
  { failed: 0, label: undefined },
);

function share(part: number): string {
  return `${String(props.total === 0 ? 0 : (part / props.total) * 100)}%`;
}
</script>

<template>
  <span
    class="outcome-bar"
    :role="label ? 'img' : undefined"
    :aria-label="label"
    :aria-hidden="label ? undefined : 'true'"
  >
    <span class="outcome-bar__passed" :style="{ width: share(passed) }" />
    <span class="outcome-bar__failed" :style="{ width: share(failed) }" />
  </span>
</template>

<style scoped>
.outcome-bar {
  display: flex;
  height: 0.5rem;
  overflow: hidden;
  border-radius: var(--radius-pill);
  background-color: var(--color-border);
}

.outcome-bar__passed {
  background-color: var(--color-success);
}

.outcome-bar__failed {
  background-color: var(--color-danger);
}
</style>
