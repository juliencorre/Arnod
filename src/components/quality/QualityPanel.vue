<script setup lang="ts">
/**
 * Note de qualité d'un test (docs/plan-v9.md, lot B, NQ1, 4.11-a) : les six critères du barème,
 * ce qui a été lu, les points, et l'action qui reprend chaque critère manqué (R4). Le cœur calcule
 * tout sur les fichiers du test, sans l'exécuter.
 */
import { computed, onMounted, useId, watch } from "vue";

import BaseButton from "@/components/ui/BaseButton.vue";
import { useGuard } from "@/composables/useGuard";
import { MARKS, toResume } from "@/lib/quality";
import { useQualityStore } from "@/stores/quality";
import { useWorkbenchStore } from "@/stores/workbench";
import type { QualityAction } from "@/types/ipc";

const props = defineProps<{ projectId: string; path: string }>();
const quality = useQualityStore();
const workbench = useWorkbenchStore();
const guard = useGuard();
const titleId = useId();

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
  <section v-if="q" class="qual" :aria-labelledby="titleId">
    <p class="qual__intro">
      La note dit ce que le test vérifie vraiment : elle se calcule sur ses assertions et ses
      étapes, sans l'exécuter.
    </p>
    <div class="qual__card">
      <header class="qual__head">
        <span :id="titleId" class="qual__label">Note de qualité</span>
        <span class="qual__spacer" />
        <span class="qual__muted">{{ toResume(q) }}</span>
      </header>
      <ul class="qual__list">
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
    </div>
  </section>
  <p v-else class="qual__muted qual__empty">
    Aucune étape requête : la note se calcule sur les requêtes du test.
  </p>
</template>

<style scoped>
.qual {
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
  padding: 0.75rem 1.25rem 1rem;
}

.qual__intro,
.qual__muted {
  margin: 0;
  color: var(--color-muted);
}

.qual__empty {
  padding: 0.75rem 1.25rem;
}

.qual__card {
  border: 1px solid var(--color-border);
  border-radius: var(--radius-lg);
  background-color: var(--color-surface);
}

.qual__head {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  min-height: var(--control-lg);
  padding: 0 1rem;
  border-bottom: 1px solid var(--color-border);
  background-color: var(--color-chip);
  border-radius: var(--radius-lg) var(--radius-lg) 0 0;
}

.qual__label {
  font-size: var(--text-caption);
  font-weight: 600;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  color: var(--color-muted);
}

.qual__spacer {
  flex: 1;
}

.qual__list {
  margin: 0;
  padding: 0;
  list-style: none;
}

.qual__row {
  display: grid;
  grid-template-columns: 1.25rem minmax(0, 1.2fr) minmax(0, 1.2fr) 5rem minmax(0, 0.9fr);
  gap: 0.625rem;
  align-items: center;
  min-height: 2.5rem;
  padding: 0.25rem 1rem;
}

.qual__row + .qual__row {
  border-top: 1px solid var(--color-border);
}

.qual__mark {
  text-align: center;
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
.qual__points {
  font-size: var(--text-small);
  color: var(--color-muted);
}

.qual__action {
  justify-self: start;
}
</style>
