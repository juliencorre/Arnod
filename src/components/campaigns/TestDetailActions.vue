<script setup lang="ts">
/**
 * Où mène le détail d'un test (docs/plan-recette-courte.md, RE5 ; 6.3-c, 6.7-d) : son anomalie, ou de
 * quoi en créer une depuis l'échec, puis le test, sur l'étape fautive quand le cœur la connaît.
 */
import { computed } from "vue";

import BaseButton from "@/components/ui/BaseButton.vue";
import { useGuard } from "@/composables/useGuard";
import { findNode } from "@/lib/tree";
import { useAnomaliesStore } from "@/stores/anomalies";
import { useWorkbenchStore } from "@/stores/workbench";
import type { FailureRow } from "@/types/ipc";

const props = defineProps<{
  projectId: string;
  /** Chemin du test. */
  path: string;
  failure: FailureRow | null;
}>();

const anomalies = useAnomaliesStore();
const workbench = useWorkbenchStore();
const guard = useGuard();

/** Un projet dont l'arborescence n'est pas lue ne dit rien : on laisse ouvrir. */
const exists = computed(() => {
  const tree = workbench.trees[props.projectId];
  return !tree || findNode(tree.nodes, props.path) !== null;
});

function openTest(): void {
  const request = props.failure?.request;
  guard(() =>
    request
      ? workbench.openRequest(props.projectId, request)
      : workbench.openTest(props.projectId, props.path),
  );
}
</script>

<template>
  <BaseButton
    v-if="failure?.anomaly"
    @click="guard(() => anomalies.openAnomaly(projectId, failure?.anomaly ?? ''))"
    >Voir {{ failure.anomaly }}</BaseButton
  >
  <BaseButton
    v-else-if="failure?.request && exists"
    @click="guard(() => anomalies.startCreate(projectId, failure?.request ?? ''))"
    >Créer une anomalie</BaseButton
  >
  <BaseButton v-if="exists" @click="openTest">Ouvrir le test</BaseButton>
  <span v-else class="page__muted">N'existe plus dans le référentiel</span>
</template>
