/**
 * Ce qui devient une étape d'un test quand on le dépose dans sa page, en liste ou en schéma : une
 * requête ou une opération de la barre latérale (docs/plan-creer-en-glissant.md, CG1 à CG5), un test ou
 * un template que l'étape joue (docs/plan-glisser-partout.md, GP5). Ce que le cœur refuserait se refuse
 * au survol (R2) ; venu d'une autre fenêtre, ce qui est glissé ne se lit qu'au dépôt.
 */
import {
  containsPath,
  currentDrag,
  draggedFolder,
  droppedStep,
  isFolderDrag,
  isStepDrag,
  isTemplateDrag,
  stepDropMode,
  type DraggedFolder,
  type StepSource,
} from "@/lib/requestDrag";
import { findFolder } from "@/lib/tree";
import { useWorkbenchStore } from "@/stores/workbench";

/** Requête ou opération à copier, ou test ou template à jouer. */
export type StepDrop = StepSource | (DraggedFolder & { kind: "call" });

export interface StepDropTarget {
  /** Ce que l'on glisse peut devenir une étape du test. */
  accepts: (event: DragEvent) => boolean;
  /** Ce que montre le pointeur : un test et un template restent où ils sont (R1). */
  effect: (event: DragEvent) => "copy" | "move";
  dropped: (event: DragEvent) => StepDrop | null;
}

export function useStepDrop(test: () => { projectId: string; path: string }): StepDropTarget {
  const workbench = useWorkbenchStore();

  /** Un test ne joue ni lui-même, ni le template qui le range, ni un simple dossier. */
  function mayPlay(event: DragEvent): boolean {
    const source = currentDrag();
    if (source === null) return true;
    const { projectId, path } = test();
    if (source.projectId !== projectId || containsPath(source.path, path)) return false;
    const tests = workbench.trees[projectId]?.tests ?? [];
    return isTemplateDrag(event) || findFolder(tests, source.path)?.test === true;
  }

  return {
    accepts: (event) => isStepDrag(event) || (isFolderDrag(event) && mayPlay(event)),
    effect: (event) => (isFolderDrag(event) ? "copy" : stepDropMode(event)),
    dropped: (event) => {
      const folder = draggedFolder(event);
      return folder ? { ...folder, kind: "call" } : droppedStep(event);
    },
  };
}
