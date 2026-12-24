/**
 * Exigence, ou dossier d'exigences, glissée dans la barre latérale ou dans le référentiel (6.2-a) :
 * déposée sur un dossier, elle y est rangée. Son contenu ne se lit qu'au dépôt ; ce module retient
 * ce que la fenêtre glisse, pour qu'un dépôt impossible se refuse dès le survol (gestes Apple, G4).
 */
import { onDragEnd } from "@/lib/dragEnd";
import { parentFolder, within } from "@/lib/requirements";

/** Type de la donnée glissée : seul un dossier d'exigences l'accepte. */
export const REQUIREMENT_DRAG = "application/x-arnod-exigence";

const FOLDER_PREFIX = "dossier:";

export type DraggedRequirement =
  | { kind: "requirement"; projectId: string; id: string; folder: string }
  | { kind: "folder"; projectId: string; path: string };

let current: DraggedRequirement | null = null;

/** Commence à glisser ; `event` vient de la ligne de l'exigence ou du dossier. */
export function startRequirementDrag(event: DragEvent, item: DraggedRequirement): void {
  if (!event.dataTransfer) return;
  event.dataTransfer.setData(
    REQUIREMENT_DRAG,
    item.kind === "folder" ? `${FOLDER_PREFIX}${item.path}` : item.id,
  );
  event.dataTransfer.effectAllowed = "move";
  current = item;
  onDragEnd(() => {
    current = null;
  });
}

/** Une exigence, ou un dossier d'exigences, est glissée (lisible pendant le survol). */
export function isRequirementDrag(event: DragEvent): boolean {
  return Array.from(event.dataTransfer?.types ?? []).includes(REQUIREMENT_DRAG);
}

/** Ce que la fenêtre glisse en ce moment ; `null` si cela vient d'ailleurs. */
export function draggedRequirement(): DraggedRequirement | null {
  return current;
}

/** Déposer dans `folder` changerait-il quelque chose ? */
function changes(item: DraggedRequirement, projectId: string, folder: string): boolean {
  if (item.projectId !== projectId) return false;
  if (item.kind === "requirement") return item.folder !== folder;
  return !within(folder, item.path) && parentFolder(item.path) !== folder;
}

/** `folder` accepte-t-il ce qui le survole ? */
export function acceptsRequirement(event: DragEvent, projectId: string, folder: string): boolean {
  if (!isRequirementDrag(event)) return false;
  return current === null || changes(current, projectId, folder);
}

/** Ce qui est déposé ; `null` si ce n'est ni une exigence ni un dossier d'exigences. */
export function droppedRequirement(
  event: DragEvent,
): { kind: "requirement"; id: string } | { kind: "folder"; path: string } | null {
  const data = event.dataTransfer?.getData(REQUIREMENT_DRAG) ?? "";
  if (data === "") return null;
  return data.startsWith(FOLDER_PREFIX)
    ? { kind: "folder", path: data.slice(FOLDER_PREFIX.length) }
    : { kind: "requirement", id: data };
}
