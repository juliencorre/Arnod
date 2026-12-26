<script setup lang="ts">
/**
 * Note de qualité d'un test (docs/plan-v9.md, lot B, NQ1, 4.11-a) : les six critères du barème,
 * ce qui a été lu, les points, et l'action qui reprend chaque critère manqué (R4). La page du test
 * écrit la note au-dessus. Le cœur calcule tout sur les fichiers du test, sans l'exécuter.
 */
import { computed, onMounted, watch } from "vue";

import BaseButton from "@/components/ui/BaseButton.vue";
import { useGuard } from "@/composables/useGuard";
import { MARKS } from "@/lib/quality";
import { useQualityStore } from "@/stores/quality";
import { useWorkbenchStore } from "@/stores/workbench";
import type { QualityAction } from "@/types/ipc";

const props = defineProps<{ projectId: string; path: string }>();
const quality = useQualityStore();
const workbench = useWorkbenchStore();
const guard = useGuard();

function act(action: QualityAction | undefined): void {
  if (action) guard(() => quality.act(props.projectId, action));
}

const q = computed(() => quality.testOf(props.projectId, props.path));

onMounted(() => {
  guard(() => quality.loadTest(props.projectId, props.path));
});
watch(
  () => [props.path, workbench.trees[props.projectId]] as const,
  () => {
    guard(() => quality.loadTest(props.projectId, props.path));
  },
);
</script>

<template>
  <ul v-if="q" class="qual__list" aria-label="Critères de la note">
    <li v-for="c in q.criteria" :key="c.id" class="qual__row">
      <span class="qual__mark" :class="`qual__mark--${c.mark}`" aria-hidden="true">{{
        MARKS[c.mark].glyph
      }}</span>
      <span class="qual__name"
        >{{ c.label }}<span class="visually-hidden">, {{ MARKS[c.mark].text }}</span></span
      >
      <span class="qual__detail">{{ c.detail }}</span>
      <span class="qual__points"
        >{{ c.mark === "met" ? c.max : `${String(c.points)} / ${String(c.max)}` }} pts</span
      >
      <span class="qual__action">
        <BaseButton v-if="c.action" variant="link" @click="act(c.action)">{{
          c.action.label
        }}</BaseButton>
      </span>
    </li>
  </ul>
  <p v-else class="qual__empty">
    Aucune étape requête : la note se calcule sur les requêtes du test.
  </p>
</template>

<style scoped>
.qual__list {
  margin: 0;
  padding: 0;
  list-style: none;
}

.qual__row {
  display: grid;
  grid-template-columns: 1.25rem minmax(0, 1.2fr) minmax(0, 1.2fr) 5rem minmax(7rem, 0.6fr);
  gap: 0.5rem;
  align-items: center;
  min-height: 2.5rem;
  border-bottom: 1px solid var(--color-border);
}

.qual__name {
  font-weight: 600;
}

.qual__mark--met {
  color: var(--color-success);
}

.qual__mark--partial {
  color: var(--color-muted);
}

.qual__mark--missed {
  color: var(--color-danger);
}

.qual__detail,
.qual__points,
.qual__empty {
  color: var(--color-muted);
}

.qual__points {
  font-size: var(--text-small);
}

.qual__action {
  justify-self: end;
  text-align: right;
}

.qual__empty {
  margin: 0;
}
</style>
