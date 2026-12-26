<script setup lang="ts">
/**
 * Résultat de la dernière exécution d'une requête (ST1) ou d'un test (`test`, PA10) : ✓ vert ou ✕
 * rouge, jamais la couleur seule, avec la date en titre et le résultat lu par les lecteurs d'écran.
 * Dans la colonne des marques de la barre latérale (1.2-h), commune aux dossiers (StatusCount).
 */
import { statusTitle } from "@/lib/status";
import type { RequestStatus } from "@/types/ipc";

defineProps<{ status: RequestStatus | null; test?: boolean }>();
</script>

<template>
  <span
    v-if="status"
    class="status-mark"
    :class="status.passed ? 'status-mark--ok' : 'status-mark--ko'"
    :title="statusTitle(status, test)"
  >
    <span aria-hidden="true">{{ status.passed ? "✓" : "✕" }}</span>
    <span class="visually-hidden"
      >, {{ !status.passed ? "en échec" : test ? "réussi" : "réussie" }}</span
    >
  </span>
</template>

<style scoped>
.status-mark {
  flex: none;
  min-width: 0.75rem;
  padding-right: 0.375rem;
  font-size: var(--text-small);
  font-weight: 600;
  text-align: right;
}

.status-mark--ok {
  color: var(--color-success);
}

.status-mark--ko {
  color: var(--color-danger);
}
</style>
