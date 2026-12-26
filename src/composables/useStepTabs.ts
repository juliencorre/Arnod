/**
 * Une étape n'a pas de page à elle (docs/plan-test-une-page.md, R2) : l'onglet d'une requête qui est,
 * ou devient, l'étape d'un test devient celui de ce test, l'étape montrée. C'est le cas d'un onglet
 * gardé par une version précédente d'Arnod, d'une requête déliée de son contrat ou rangée dans un
 * test ailleurs que dans cette fenêtre. À l'inverse, la requête montrée qui n'est plus une étape
 * (reliée à son contrat, test devenu un dossier ordinaire) reprend son onglet. Monté par `App` dans
 * chaque fenêtre.
 */
import { computed, watch } from "vue";

import { stepTestOf } from "@/lib/tree";
import { useWindowsStore } from "@/stores/windows";
import { findRequest, useWorkbenchStore } from "@/stores/workbench";

export function useStepTabs(): void {
  const windows = useWindowsStore();
  const workbench = useWorkbenchStore();

  /** Onglets de la fenêtre qui ne montrent pas leur requête à sa place, et le test voulu s'il en est un. */
  const misplaced = computed(() =>
    windows.zones
      .flatMap((zone) => zone.tabs)
      .flatMap(({ id, content, step }) => {
        if (content.kind !== "request" && content.kind !== "test") return [];
        const tree = workbench.trees[content.projectId];
        const path =
          content.kind === "request" ? content.path : step?.kind === "request" ? step.path : null;
        if (!tree || path === null || findRequest(tree.nodes, path) === null) return [];
        const test = stepTestOf(tree.tests, path)?.path ?? null;
        return (test === null) === (content.kind === "request") ? [] : [{ id, path, test }];
      }),
  );
  /** Onglets dont la conversion est demandée : le cœur n'a pas encore répondu. */
  const converting = new Set<string>();

  watch(
    misplaced,
    (found) => {
      for (const { id, path, test } of found) {
        if (converting.has(id)) continue;
        converting.add(id);
        const done =
          test === null
            ? windows.becomeRequest(id)
            : windows.becomeTest(id, test, { kind: "request", path });
        void done.finally(() => {
          converting.delete(id);
        });
      }
    },
    { immediate: true },
  );
}
