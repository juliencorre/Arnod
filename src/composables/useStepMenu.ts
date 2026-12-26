/**
 * Place d'une étape dans son test, dans son « ⋯ » (docs/plan-test-une-page.md, PT6, R8) : les mêmes
 * entrées pour toutes les natures. « Monter » et « Descendre » valent le glisser de sa ligne ;
 * « Supprimer l'étape » reconnecte les liens (R3 du plan V4) et se rattrape par « Annuler ».
 */
import { computed, type ComputedRef } from "vue";

import type { MenuItem } from "@/components/ui/menu";
import { useGuard } from "@/composables/useGuard";
import { useFlowsStore } from "@/stores/flows";

const UP = "step:up";
const DOWN = "step:down";
const UNDO = "step:undo";
const REMOVE = "step:remove";

export function useStepMenu(
  /** L'étape, dans le test `test` du projet ; `null` hors d'un test. */
  step: () => { projectId: string; test: string; id: string } | null,
): {
  /** « Monter », « Descendre ». */
  moves: ComputedRef<MenuItem[]>;
  /** « Annuler l'insertion » d'une étape qui vient d'être ajoutée, « Supprimer l'étape ». */
  removal: ComputedRef<MenuItem[]>;
  /** Fait ce que l'entrée `id` demande ; `false` si elle n'est pas d'ici. */
  select: (id: string) => boolean;
} {
  const flows = useFlowsStore();
  const guard = useGuard();

  const place = computed(() => {
    const at = step();
    const steps = at === null ? [] : (flows.draft(at.projectId, at.test)?.steps ?? []);
    return { index: steps.findIndex((s) => s.id === at?.id), count: steps.length };
  });

  const moves = computed<MenuItem[]>(() => {
    const { index, count } = place.value;
    if (index < 0) return [];
    return [
      { id: UP, label: "Monter", shortcut: "Alt+↑", disabled: index === 0 },
      { id: DOWN, label: "Descendre", shortcut: "Alt+↓", disabled: index === count - 1 },
    ];
  });

  const removal = computed<MenuItem[]>(() => {
    const at = step();
    if (at === null || place.value.index < 0) return [];
    const inserted = flows.inserted[flows.key(at.projectId, at.test)] === at.id;
    const items: MenuItem[] = [
      ...(inserted ? [{ id: UNDO, label: "Annuler l'insertion", shortcut: "Ctrl+Z" }] : []),
      { id: REMOVE, label: "Supprimer l'étape", tone: "danger" },
    ];
    return items.map((item, index) => ({ ...item, separatorBefore: index === 0 }));
  });

  function select(id: string): boolean {
    const at = step();
    if (at === null) return false;
    const { projectId, test } = at;
    const { index } = place.value;
    if (id === UP) flows.move(projectId, test, at.id, index - 1);
    else if (id === DOWN) flows.move(projectId, test, at.id, index + 1);
    else if (id === UNDO) guard(() => flows.undoInsert(projectId, test));
    else if (id === REMOVE) guard(() => flows.remove(projectId, test, at.id));
    else return false;
    return true;
  }

  return { moves, removal, select };
}
