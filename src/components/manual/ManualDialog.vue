<script setup lang="ts">
/**
 * Fenêtre « Répondre » (4.6-c) : l'étape manuelle choisie depuis la barre d'état ou la campagne.
 * Elle se ferme d'elle-même quand l'étape n'attend plus (réponse donnée ailleurs, run arrêté).
 */
import { computed } from "vue";

import ManualAnswerCard from "@/components/manual/ManualAnswerCard.vue";
import BaseDialog from "@/components/ui/BaseDialog.vue";
import { stepPosition } from "@/lib/manual";
import { useManualStore } from "@/stores/manual";
import { useWorkbenchStore } from "@/stores/workbench";

const manual = useManualStore();
const workbench = useWorkbenchStore();

const title = computed(() => {
  const c = manual.current;
  if (!c) return "Étape manuelle";
  const test = c.manual.test.split("/").at(-1) ?? c.manual.test;
  return `${c.manual.name} · ${test}`;
});

const position = computed(() => {
  const c = manual.current;
  const run = c ? workbench.runs[c.projectId] : null;
  return c && run ? stepPosition(run, c.item) : null;
});
</script>

<template>
  <BaseDialog :open="manual.current !== null" :title="title" @close="manual.close()">
    <p v-if="position" class="manual-dialog__muted">Étape manuelle · {{ position }}</p>
    <ManualAnswerCard
      v-if="manual.current"
      :key="`${manual.current.runId}-${String(manual.current.index)}`"
      :run-id="manual.current.runId"
      :index="manual.current.index"
      :manual="manual.current.manual"
      bare
    />
  </BaseDialog>
</template>

<style scoped>
.manual-dialog__muted {
  margin: 0 0 0.5rem;
  color: var(--color-muted);
}
</style>
