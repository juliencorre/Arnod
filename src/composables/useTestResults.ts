/**
 * Relire ce qui dépend du dernier résultat des tests (docs/plan-recette-courte.md, RE8) : l'état d'une
 * exigence, la couverture de ses critères. Une exécution en change beaucoup d'affilée : on relit une
 * fois le calme revenu.
 */
import { onScopeDispose, watch } from "vue";

import { useWorkbenchStore } from "@/stores/workbench";

const QUIET_MS = 500;

export function useTestResults(projectId: () => string, reload: () => void): void {
  const workbench = useWorkbenchStore();
  let timer: ReturnType<typeof setTimeout> | undefined;
  onScopeDispose(() => {
    clearTimeout(timer);
  });
  watch(
    () => ({ project: projectId(), statuses: workbench.statuses[projectId()] }),
    (now, before) => {
      // Un autre projet, ou le même qui vient d'être lu : aucun test n'a été rejoué.
      if (now.statuses === before.statuses || before.statuses === undefined) return;
      if (now.project !== before.project) return;
      clearTimeout(timer);
      timer = setTimeout(reload, QUIET_MS);
    },
  );
}
