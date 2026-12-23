<script setup lang="ts">
/**
 * Onglet d'une requête (docs/plan-requete-allegee.md, RA1) : la requête et sa réponse, sur toute la
 * place. Une étape d'un test n'a pas d'onglet à elle : elle s'ouvre dans celui de son test
 * (docs/plan-test-une-page.md, R2).
 */
import RequestPane from "@/components/zones/RequestPane.vue";
import { useTabActions } from "@/composables/useTabActions";
import { useWindowsStore } from "@/stores/windows";
import { requestKey, useWorkbenchStore } from "@/stores/workbench";
import type { Placement } from "@/types/ipc";

const props = defineProps<{
  tabId: string;
  zoneId: string;
  projectId: string;
  path: string;
  placement: Placement;
}>();

const workbench = useWorkbenchStore();
const windows = useWindowsStore();
const tabs = useTabActions();

/** « Fermer l'onglet » : supprimée hors d'Arnod (lot I), son brouillon est abandonné. */
async function close(removed: boolean): Promise<void> {
  if (!removed) await tabs.close(props.tabId);
  else if (await windows.close(props.tabId))
    workbench.discardRemoved(requestKey(props.projectId, props.path));
}
</script>

<template>
  <RequestPane
    :zone-id="zoneId"
    :project-id="projectId"
    :path="path"
    :placement="placement"
    @close="close"
  />
</template>
