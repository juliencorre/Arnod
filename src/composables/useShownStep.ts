/**
 * Étape montrée par la page d'un test (docs/plan-test-une-page.md, R1, R5).
 *
 * L'étape choisie le reste : ni un envoi ni une exécution n'en change. Tant qu'aucune ne l'est, la
 * page montre celle qui attend une réponse, sinon la première en échec, sinon la première.
 *
 * Le cœur retient l'étape de l'onglet (`Tab.step`) : la requête active, que suit la fenêtre de la
 * réponse, en vient, et ce qui ouvre une étape (barre latérale, recherche, run) la pose. La page lui
 * dit donc ce qu'elle montre, et prend pour un choix une étape qu'elle n'a pas demandée.
 */
import { computed, watch, type ComputedRef } from "vue";

import { defaultStep, findShown, sameShown, shownStep, type StepMark } from "@/lib/flow";
import { useFlowsStore } from "@/stores/flows";
import { useWindowsStore } from "@/stores/windows";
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
  const windows = useWindowsStore();

  const chosen = computed(() => {
    const { projectId, path } = source();
    return flows.chosen(projectId, path);
  });
  const shown = computed(() => {
    const steps = flow();
    return steps === null ? null : (chosen.value ?? defaultStep(steps, markOf));
  });

  function choose(id: string): void {
    const { projectId, path } = source();
    flows.select(projectId, path, id);
  }

  /** Demandes en cours : l'étape de l'onglet n'est pas encore celle qui a été demandée. */
  let running = 0;

  /**
   * Accorde l'onglet et la page. `settled` : le schéma vient d'être relu, une étape demandée qui n'y
   * est pas n'existe plus ; sinon elle peut encore y arriver (étape ajoutée, renommée).
   */
  function sync(settled = false): void {
    const steps = flow();
    if (steps === null || running > 0) return;
    const { tabId, path, given } = source();
    const asked = flows.asked[tabId];
    if (given !== null && (asked === undefined || !sameShown(given, asked))) {
      const step = findShown(steps, path, given);
      if (step === null && !settled) return;
      flows.asked[tabId] = given;
      if (step) choose(step.id);
    }
    const wanted = shown.value === null ? null : shownStep(path, shown.value);
    if (sameShown(wanted, given)) {
      flows.asked[tabId] = wanted;
      return;
    }
    const known = flows.asked[tabId];
    if (!settled && known !== undefined && sameShown(wanted, known)) return;
    flows.asked[tabId] = wanted;
    running += 1;
    void windows.showStep(tabId, wanted).then((done) => {
      running -= 1;
      if (done) sync();
    });
  }

  watch(
    () => {
      const { tabId, given } = source();
      const files = flow()?.steps.map((step) => ("file" in step ? step.file : step.id)) ?? null;
      return JSON.stringify([tabId, given, shown.value?.id ?? null, files]);
    },
    () => {
      sync();
    },
    { immediate: true },
  );

  return {
    shown,
    isChosen: computed(() => chosen.value !== null),
    choose,
    settle: () => {
      sync(true);
    },
  };
}
