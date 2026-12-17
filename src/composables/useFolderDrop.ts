/**
 * Dépôt d'un dossier, d'un test ou d'un template glissé sur l'en-tête d'une section de la barre
 * latérale : « Référentiel de tests » (racine du projet) ou « Templates » (le test en devient un
 * template). Glisser déplace, Ctrl+glisser copie ; le dépôt passe par le store `transfer`.
 */
import { ref } from "vue";

import {
  currentSelectionDrag,
  draggedFolder,
  dropMode,
  isFolderDrag,
  isSelectionDrag,
  isTemplateDrag,
  selectionFits,
} from "@/lib/requestDrag";
import { useSelectionStore } from "@/stores/selection";
import { useToastStore } from "@/stores/toasts";
import { useTransferStore } from "@/stores/transfer";

export function useFolderDrop(projectId: () => string, toTemplates: boolean) {
  const dropping = ref(false);

  /** « Templates » ne reçoit pas un template ; le référentiel reçoit tout dossier glissé. */
  function accepts(event: DragEvent): boolean {
    return isFolderDrag(event) && !(toTemplates && isTemplateDrag(event));
  }

  /** Une sélection glissée (G8) se range à la racine du référentiel de son projet. */
  function acceptsSelection(event: DragEvent): boolean {
    const chosen = currentSelectionDrag();
    return (
      !toTemplates &&
      isSelectionDrag(event) &&
      chosen !== null &&
      selectionFits(chosen, projectId(), "")
    );
  }

  function onDragOver(event: DragEvent): void {
    if (!event.dataTransfer) return;
    const selection = acceptsSelection(event);
    if (!selection && !accepts(event)) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = selection ? "move" : dropMode(event);
    dropping.value = true;
  }

  function onDragLeave(): void {
    dropping.value = false;
  }

  async function onDrop(event: DragEvent): Promise<void> {
    dropping.value = false;
    if (acceptsSelection(event)) {
      event.preventDefault();
      try {
        await useSelectionStore().apply({ kind: "move", target: "" });
      } catch (caught) {
        useToastStore().showError(caught);
      }
      return;
    }
    const folder = draggedFolder(event);
    if (!folder || !accepts(event)) return;
    event.preventDefault();
    const mode = dropMode(event);
    // Déplacé à la racine où il est déjà : rien ne change (Ctrl+glisser le copie, lui).
    if (
      mode === "move" &&
      !toTemplates &&
      !folder.template &&
      folder.projectId === projectId() &&
      !folder.path.includes("/")
    )
      return;
    try {
      await useTransferStore().moveFolder(folder, projectId(), "", mode, toTemplates);
    } catch (caught) {
      useToastStore().showError(caught);
    }
  }

  return { dropping, onDragOver, onDragLeave, onDrop };
}
