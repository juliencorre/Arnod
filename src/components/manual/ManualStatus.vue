<script setup lang="ts">
/** Barre d'état (4.6-c) : « ◐ 1 étape manuelle en attente · Répondre ». */
import { pendingLabel } from "@/lib/manual";
import { useManualStore } from "@/stores/manual";

const manual = useManualStore();
</script>

<template>
  <button
    v-if="manual.pending.length > 0"
    type="button"
    class="manual-status"
    title="Répondre à l'étape manuelle"
    @click="manual.openFirst()"
  >
    <span aria-hidden="true">◐</span>
    {{ pendingLabel(manual.pending.length) }} · <span class="manual-status__link">Répondre</span>
  </button>
</template>

<style scoped>
.manual-status {
  display: inline-flex;
  align-items: center;
  gap: 0.375rem;
  min-height: var(--control-xs);
  padding: 0 0.5rem;
  border: 0;
  font: inherit;
  color: var(--color-text);
  background: none;
  cursor: pointer;
}

.manual-status__link {
  color: var(--color-link);
}

.manual-status:hover .manual-status__link {
  text-decoration: underline;
}
</style>
