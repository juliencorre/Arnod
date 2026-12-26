/**
 * Tests et dossiers déposés sur la recette (docs/plan-glisser-partout.md, GP3, GP4) : un test couvre une
 * exigence ou un critère ; un test ou un dossier rejoint une campagne ou un plan de test. Un dépôt qui ne
 * changerait rien se refuse au survol (R2) ; il ajoute, sans rien retirer d'où il vient (R1).
 */
import { useDragMark } from "@/composables/useDragMark";
import { useGuard } from "@/composables/useGuard";
import { type RecetteTarget, targetKey } from "@/lib/recetteTargets";
import { currentItemsDrag, droppedItems, isItemsDrag } from "@/lib/requestDrag";
import { findFolder } from "@/lib/tree";
import { useCampaignsStore } from "@/stores/campaigns";
import { useRecetteTargetsStore } from "@/stores/recetteTargets";
import { useRequirementsStore } from "@/stores/requirements";
import { useWorkbenchStore } from "@/stores/workbench";

export interface RecetteDrop {
  /** `target` est survolée, et accepte ce que l'on glisse. */
  isOver: (target: RecetteTarget) => boolean;
  onDragOver: (event: DragEvent, target: RecetteTarget) => void;
  onDragLeave: () => void;
  onDrop: (event: DragEvent, target: RecetteTarget) => void;
}

export function useRecetteDrop(projectId: () => string): RecetteDrop {
  const requirements = useRequirementsStore();
  const campaigns = useCampaignsStore();
  const targets = useRecetteTargetsStore();
  const workbench = useWorkbenchStore();
  const guard = useGuard();
  const { mark, over, leave, take } = useDragMark<string>();

  const isTest = (path: string): boolean =>
    findFolder(workbench.trees[projectId()]?.tests ?? [], path)?.test === true;

  function accepts(target: RecetteTarget): boolean {
    const items = currentItemsDrag();
    // Venu d'une autre fenêtre, ce qui est glissé ne se lit qu'au dépôt.
    if (items === null) return true;
    if (items.projectId !== projectId()) return false;
    // Seul un test couvre une exigence.
    if (target.kind === "requirement" && !items.paths.every(isTest)) return false;
    return targets.accepts(items, target);
  }

  return {
    isOver: (target) => mark.value === targetKey(target),
    onDragOver: (event, target) => {
      if (!event.dataTransfer || !isItemsDrag(event)) return;
      // La cible la plus proche décide seule : un critère, dans la fiche de son exigence.
      event.stopPropagation();
      const accepted = accepts(target);
      over(accepted ? targetKey(target) : null);
      if (!accepted) return;
      event.preventDefault();
      event.dataTransfer.dropEffect = "copy";
    },
    onDragLeave: leave,
    onDrop: (event, target) => {
      if (!isItemsDrag(event)) return;
      event.stopPropagation();
      const taken = take() !== null;
      const items = droppedItems(event);
      if (!taken || items === null) return;
      event.preventDefault();
      guard(() => {
        if (items.projectId !== projectId())
          throw new Error("La recette d'un projet ne prend que ses propres tests.");
        return target.kind === "requirement"
          ? requirements.linkTests(projectId(), target.id, target.criterion, items.paths)
          : campaigns.addTests(projectId(), target, items.paths);
      });
    },
  };
}
