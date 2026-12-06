<script setup lang="ts">
/**
 * Compteur d'un dossier ou d'une ressource (ST2, R6) : « réussies / exécutées », en texte dans la
 * colonne de droite de la barre latérale, avec ✓ et ✕ des requêtes (1.2-h, plus de pastille),
 * rouge s'il y a un échec, vert sinon ; le texte « 3/4 » dit le compte, jamais la couleur seule.
 * Sans aucune exécution, le nombre de requêtes (`fallback`), estompé.
 */
import { computed } from "vue";

import { countTitle, type StatusCount } from "@/lib/status";

const props = defineProps<{ count: StatusCount; fallback: number }>();

const failed = computed(() => props.count.executed > props.count.passed);
</script>

<template>
  <span
    v-if="count.executed > 0"
    class="status-count"
    :class="failed ? 'status-count--ko' : 'status-count--ok'"
    :title="countTitle(count)"
  >
    <span aria-hidden="true">{{ count.passed }}/{{ count.executed }}</span>
    <span class="visually-hidden">, {{ countTitle(count) }}</span>
  </span>
  <span v-else class="status-count">{{ fallback }}</span>
</template>

<style scoped>
.status-count {
  margin-left: auto;
  font-size: var(--text-small);
  color: var(--color-muted);
}

.status-count--ok,
.status-count--ko {
  font-weight: 600;
  font-variant-numeric: tabular-nums;
}

.status-count--ok {
  color: var(--color-success);
}

.status-count--ko {
  color: var(--color-danger);
}
</style>
