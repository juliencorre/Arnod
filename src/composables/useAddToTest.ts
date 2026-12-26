/**
 * « Ajouter à un test ▸ » (docs/plan-creer-en-glissant.md, CG5, CG6, R8) : l'équivalent, sans
 * glisser, d'un endpoint déposé sur un test. Première entrée du menu ⋯ d'un endpoint, d'une
 * opération sans requête, d'une requête liée et de l'éditeur : un nouveau test, les tests ouverts,
 * puis les autres tests du projet. L'étape est une copie, rangée à la fin du test (R1).
 */
import { computed, type ComputedRef } from "vue";

import type { MenuItem } from "@/components/ui/menu";
import { useGuard } from "@/composables/useGuard";
import type { StepSource } from "@/lib/requestDrag";
import { byUse } from "@/lib/tabs";
import { parentPath, testsIn } from "@/lib/tree";
import { useCatalogStore } from "@/stores/catalog";
import { useTransferStore } from "@/stores/transfer";
import { useWindowsStore, zonesOf } from "@/stores/windows";
import { useWorkbenchStore } from "@/stores/workbench";

const ID = "add-to-test";
const NEW = `${ID}:new`;
const OTHER = `${ID}:other`;
const TEST = `${ID}:test:`;

/** Tests montrés dans le sous-menu ; au-delà, « Autre test… » ouvre la recherche. */
const SHOWN = 8;

export function useAddToTest(projectId: () => string): {
  /** L'entrée et son sous-menu ; aucune dans « Non classés », qui a « Ranger ▾ » (2.2-a). */
  entry: ComputedRef<MenuItem | null>;
  /** Fait ce que l'entrée `id` demande de `source` ; `false` si elle n'est pas d'ici. */
  select: (id: string, source: StepSource) => boolean;
} {
  const catalog = useCatalogStore();
  const transfer = useTransferStore();
  const windows = useWindowsStore();
  const workbench = useWorkbenchStore();
  const guard = useGuard();

  const tests = computed(() => testsIn(workbench.trees[projectId()]?.tests ?? []));

  /** Tests dont l'onglet, ou celui d'une étape, est ouvert : le plus récent d'abord. */
  const opened = computed(() => {
    const zones = [
      ...(windows.activeZone ? [windows.activeZone] : []),
      ...windows.zones,
      ...windows.others.flatMap((w) => (w.layout ? zonesOf(w.layout.root) : [])),
    ];
    return zones.flatMap((zone) =>
      byUse(zone.tabs, zone.recent).flatMap(({ content }) => {
        if (content.kind !== "test" && content.kind !== "request") return [];
        if (content.projectId !== projectId()) return [];
        return [content.kind === "test" ? content.path : parentPath(content.path)];
      }),
    );
  });

  const sorted = computed(() => {
    const rank = (path: string): number => {
      const index = opened.value.indexOf(path);
      return index < 0 ? opened.value.length : index;
    };
    return [...tests.value].sort((a, b) => rank(a.path) - rank(b.path));
  });

  const entry = computed<MenuItem | null>(() => {
    if (catalog.isInbox(projectId())) return null;
    const names = tests.value.map((test) => test.name);
    const several = (name: string): boolean => names.indexOf(name) !== names.lastIndexOf(name);
    const children: MenuItem[] = [
      { id: NEW, label: "Nouveau test…" },
      ...sorted.value.slice(0, SHOWN).map((test, index) => ({
        id: `${TEST}${test.path}`,
        label: test.name,
        // Deux tests du même nom : leur dossier les distingue.
        ...(several(test.name) ? { hint: folderLabel(parentPath(test.path)) } : {}),
        separatorBefore: index === 0,
      })),
    ];
    if (names.length > SHOWN)
      children.push({ id: OTHER, label: "Autre test…", separatorBefore: true });
    return { id: ID, label: "Ajouter à un test", children };
  });

  function select(id: string, source: StepSource): boolean {
    if (id === NEW) transfer.openStepDialog({ source, mode: "new" });
    else if (id === OTHER) transfer.openStepDialog({ source, mode: "existing" });
    else if (id.startsWith(TEST))
      guard(() =>
        transfer.drop(source, projectId(), {
          kind: "step",
          test: id.slice(TEST.length),
          position: Number.MAX_SAFE_INTEGER,
        }),
      );
    else return false;
    return true;
  }

  return { entry, select };
}

/** « commandes / v2 » ; la racine porte le nom de sa section. */
function folderLabel(path: string): string {
  return path === "" ? "Référentiel de tests" : path.replaceAll("/", " / ");
}
