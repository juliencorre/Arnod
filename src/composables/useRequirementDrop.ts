/**
 * Dépôt d'une exigence, ou d'un dossier d'exigences, sur un dossier : dans la barre latérale et dans la
 * liste d'une page (6.2-a, 6.2-a bis). La cible se marque au survol ; un dépôt qui ne changerait rien se
 * refuse ; ce qui est déposé y est rangé.
 */
import { ref, type Ref } from "vue";

import { useGuard } from "@/composables/useGuard";
import { acceptsRequirement, droppedRequirement } from "@/lib/requirementDrag";
import { useRequirementsStore } from "@/stores/requirements";

export function useRequirementDrop(projectId: () => string): {
  /** Dossier survolé, qui accepte ce que l'on glisse. */
  over: Ref<string | null>;
  onDragOver: (event: DragEvent, folder: string) => void;
  onDragLeave: (event: DragEvent) => void;
  onDrop: (event: DragEvent, folder: string) => void;
} {
  const requirements = useRequirementsStore();
  const guard = useGuard();
  const over = ref<string | null>(null);

  return {
    over,
    onDragOver: (event, folder) => {
      if (!acceptsRequirement(event, projectId(), folder)) return;
      event.preventDefault();
      over.value = folder;
    },
    onDragLeave: ({ currentTarget, relatedTarget }) => {
      // D'une ligne à l'autre du même dossier : on le survole encore.
      if (
        currentTarget instanceof Element &&
        relatedTarget instanceof Node &&
        currentTarget.contains(relatedTarget)
      )
        return;
      over.value = null;
    },
    onDrop: (event, folder) => {
      over.value = null;
      const dropped = droppedRequirement(event);
      if (dropped === null || !acceptsRequirement(event, projectId(), folder)) return;
      event.preventDefault();
      guard(() =>
        dropped.kind === "folder"
          ? requirements.moveFolder(projectId(), dropped.path, folder)
          : requirements.move(projectId(), dropped.id, folder),
      );
    },
  };
}
