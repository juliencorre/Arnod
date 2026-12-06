<script setup lang="ts">
/**
 * Statut d'un dossier, d'une ressource ou d'un test dans la barre latérale (ST2, R6 ; maquette
 * 1.2-h) : « réussies / exécutées » en texte estompé, puis la colonne des marques, ✕ rouge s'il y
 * a un échec, ✓ vert sinon ; le texte dit le compte et la marque le verdict, jamais la couleur
 * seule. Sans aucune exécution, le nombre de requêtes (`fallback`) et une marque vide. Un test se
 * lit comme une requête (`markOnly`) : sa marque seule.
 */
import { computed } from "vue";

import { countTitle, type StatusCount } from "@/lib/status";

const props = defineProps<{ count: StatusCount; fallback: number; markOnly?: boolean }>();

const played = computed(() => props.count.executed > 0);
const failed = computed(() => props.count.executed > props.count.passed);
</script>

<template>
  <span
    class="status-count"
    :class="played ? (failed ? 'status-count--ko' : 'status-count--ok') : undefined"
    :title="played ? countTitle(count) : undefined"
  >
    <template v-if="!markOnly">
      <span v-if="played" class="status-count__ratio" aria-hidden="true"
        >{{ count.passed }}/{{ count.executed }}</span
      >
      <span v-else class="status-count__ratio">{{ fallback }}</span>
    </template>
    <span class="status-count__mark" aria-hidden="true">{{
      played ? (failed ? "✕" : "✓") : ""
    }}</span>
    <span v-if="played" class="visually-hidden">, {{ countTitle(count) }}</span>
  </span>
</template>

<style scoped>
.status-count {
  display: inline-flex;
  flex: none;
  align-items: center;
  gap: 0.375rem;
  margin-left: auto;
}

.status-count__ratio {
  font-size: var(--text-small);
  font-variant-numeric: tabular-nums;
  color: var(--color-muted);
}

/* Colonne des marques, commune aux requêtes (StatusMark) : ✓ et ✕ alignés au bord droit. */
.status-count__mark {
  flex: none;
  min-width: 0.75rem;
  padding-right: 0.375rem;
  font-size: var(--text-small);
  font-weight: 600;
  text-align: right;
}

.status-count--ok .status-count__mark {
  color: var(--color-success);
}

.status-count--ko .status-count__mark {
  color: var(--color-danger);
}
</style>
