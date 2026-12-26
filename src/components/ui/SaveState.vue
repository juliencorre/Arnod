<script setup lang="ts">
/**
 * Ce qui attend d'être enregistré (ER2 ; docs/plan-meme-barre.md, R7) : « Non enregistré ·
 * Réessayer » après un échec. Tout s'enregistre seul : quand rien n'attend, rien ne le dit.
 */
import type { AutosaveState } from "@/composables/useAutosave";

import BaseButton from "./BaseButton.vue";

defineProps<{ state: AutosaveState; error?: string | null }>();
const emit = defineEmits<{ retry: [] }>();
</script>

<template>
  <p v-if="state === 'error'" class="save-state" role="status" :title="error ?? undefined">
    Non enregistré
    <BaseButton variant="link" @click="emit('retry')">Réessayer</BaseButton>
  </p>
</template>

<style scoped>
.save-state {
  display: flex;
  flex: none;
  gap: 0.375rem;
  align-items: center;
  margin: 0;
  white-space: nowrap;
  font-size: var(--text-body);
  color: var(--color-danger);
}
</style>
