<script setup lang="ts">
/** Ce que vaut un élément d'un conflit sur le disque ou dans le brouillon (4.1-e), ou ce qu'il est devenu. */
import { computed } from "vue";

import type { ConflictItem, ConflictSide } from "@/types/ipc";

const props = defineProps<{ item: ConflictItem; side: ConflictSide }>();

const value = computed(() => (props.side === "disk" ? props.item.disk : props.item.draft));
const gone = computed(() => (props.side === "disk" && !props.item.identical ? "retiré" : "absent"));
const added = computed(() => props.side === "disk" && props.item.draft === null);
</script>

<template>
  <template v-if="value !== null">
    <code class="conflict-value">{{ value }}</code>
    <span v-if="added" class="conflict-value__added">ajouté</span>
  </template>
  <span v-else class="conflict-value__absent">{{ gone }}</span>
</template>

<style scoped>
.conflict-value {
  font-family: var(--font-mono);
  font-size: var(--text-small);
  overflow-wrap: anywhere;
  color: var(--color-text);
}

.conflict-value__added {
  display: block;
  font-size: var(--text-small);
  color: var(--color-success);
}

.conflict-value__absent {
  font-style: italic;
  color: var(--color-muted);
}
</style>
