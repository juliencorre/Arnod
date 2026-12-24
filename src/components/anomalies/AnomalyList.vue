<script setup lang="ts">
/**
 * Anomalies d'une page, à gauche (docs/plan-recette-courte.md, RE11 ; 6.4-b) : une ligne par anomalie,
 * avec sa gravité, son statut et son âge. ↑ ↓, Début et Fin passent de l'une à l'autre.
 * Affichage seulement : `lib/anomalyList` donne les lignes.
 */
import { useTemplateRef } from "vue";

import ItemRow from "@/components/ui/ItemRow.vue";
import { useRowKeys } from "@/composables/useRowKeys";
import type { AnomalyItem } from "@/lib/anomalyList";

const props = defineProps<{
  items: readonly AnomalyItem[];
  /** Anomalie montrée à droite. */
  shown: string | null;
}>();
const emit = defineEmits<{ choose: [id: string] }>();

const list = useTemplateRef<HTMLElement>("list");
const { stop, onKeydown, focusShown } = useRowKeys({
  list: () => list.value,
  ids: () => props.items.map((item) => item.id),
  shown: () => props.shown,
  choose: (id) => {
    emit("choose", id);
  },
});

defineExpose({ focusShown });
</script>

<template>
  <ul v-if="items.length > 0" ref="list" class="anolist" aria-label="Anomalies">
    <li v-for="item in items" :key="item.id">
      <ItemRow
        :title="item.title"
        :code="item.id"
        :note="item.note"
        :shown="shown === item.id"
        :data-item="item.id"
        :tabindex="stop === item.id ? 0 : -1"
        @click="emit('choose', item.id)"
        @keydown="onKeydown($event, item.id)"
      >
        <template #end>
          <span class="anolist__severity" :class="{ 'anolist__severity--high': item.high }">{{
            item.severity
          }}</span>
        </template>
        <template #under>
          <span class="anolist__age" :title="item.created"
            ><span class="visually-hidden">il y a </span>{{ item.age }}</span
          >
        </template>
      </ItemRow>
    </li>
  </ul>
</template>

<style scoped>
.anolist {
  display: flex;
  flex-direction: column;
  gap: 0.125rem;
  margin: 0;
  padding: 0;
  list-style: none;
}

.anolist__severity,
.anolist__age {
  flex: none;
  font-size: var(--text-small);
  color: var(--color-muted);
}

.anolist__severity--high {
  font-weight: 600;
  color: var(--color-danger);
}

.anolist__age {
  margin-left: auto;
}
</style>
