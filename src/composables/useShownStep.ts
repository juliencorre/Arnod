/**
 * Étape montrée par la page d'un test (docs/plan-test-une-page.md, R1, R5) : celle qu'on a choisie,
 * sinon celle qui attend une réponse, la première en échec ou la première (`useShownItem`).
 */
import { computed, type ComputedRef } from "vue";

import { useShownItem } from "@/composables/useShownItem";
import { defaultStep, findShown, shownStep, type StepMark } from "@/lib/flow";
import { useFlowsStore } from "@/stores/flows";
import type { Flow, FlowStep, ShownStep } from "@/types/ipc";

export interface ShownStepSource {
  tabId: string;
  projectId: string;
  path: string;
  /** Étape que le cœur retient pour l'onglet. */
  given: ShownStep | null;
}

export function useShownStep(
  source: () => ShownStepSource,
  flow: () => Flow | null,
  markOf: (step: FlowStep) => StepMark | null,
): {
  shown: ComputedRef<FlowStep | null>;
  isChosen: ComputedRef<boolean>;
  choose: (id: string) => void;
  settle: () => void;
} {
  const flows = useFlowsStore();
  const chosen = computed(() => {
    const { projectId, path } = source();
    return flows.chosen(projectId, path);
  });

  function choose(id: string): void {
    const { projectId, path } = source();
    flows.select(projectId, path, id);
  }

  const { shown, isChosen, settle } = useShownItem<FlowStep>(
    () => ({
      tabId: source().tabId,
      given: source().given,
      items: flow()?.steps ?? null,
      chosen: chosen.value,
    }),
    {
      refOf: (step) => shownStep(source().path, step),
      find: (steps, given) => findShown(steps, source().path, given),
      fallback: (steps) => defaultStep(steps, markOf),
      choose: (step) => {
        choose(step.id);
      },
    },
  );

  return { shown, isChosen, choose, settle };
}
