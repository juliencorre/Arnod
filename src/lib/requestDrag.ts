/**
 * Requête glissée dans la barre latérale (lot J, 4.1-f) : type de donnée propre à Arnod, pour que
 * seul un dépôt de requête soit accepté. Glisser déplace, Ctrl+glisser copie ; un endpoint déposé
 * dans le référentiel est toujours copié (docs/plan-creer-en-glissant.md, R1).
 */

import { onDragEnd } from "@/lib/dragEnd";
import { isMac } from "@/lib/platform";
import type { FlowStep } from "@/types/ipc";

/** Type de la donnée glissée. */
export const REQUEST_DRAG = "application/x-arnod-request";

/**
 * Marque d'un endpoint glissé, une requête liée à un contrat : lisible pendant le survol, elle fait
 * annoncer une copie par la cible (le contenu ne se lit qu'au dépôt).
 */
export const ENDPOINT_DRAG = "application/x-arnod-endpoint";

/** Opération d'un contrat qui n'a pas encore de requête (CG5) : elle est créée au dépôt. */
export const OPERATION_DRAG = "application/x-arnod-operation";

/** Sélection glissée : son projet et ses chemins. */
export interface DraggedSelection {
  projectId: string;
  paths: string[];
}

/** Ce que glisse une fenêtre. */
interface Dragging {
  /** Requête, dossier, test ou template saisi seul. */
  element?: DraggedRequest;
  /** Sélection multiple (voir `SELECTION_DRAG`). */
  selection?: DraggedSelection;
  /** Ce qui peut rejoindre la recette (voir `isItemsDrag`). */
  items?: DraggedSelection;
}

/**
 * Ce que glisse cette fenêtre, lisible pendant le survol (le contenu du glisser ne l'est qu'au
 * dépôt) : une cible refuse alors un dépôt impossible avant le lâcher, et le pointeur le dit
 * (gestes Apple, G4). Vidé à la fin du glisser ; un glisser venu d'une autre fenêtre n'en a pas, le
 * dépôt est alors vérifié au lâcher.
 */
let now: Dragging = {};

/** Élément glissé depuis cette fenêtre, ou `null`. */
export function currentDrag(): DraggedRequest | null {
  return now.element ?? null;
}

function track(dragging: Dragging): void {
  now = dragging;
  onDragEnd(() => {
    now = {};
  });
}

/** Requête glissée : son projet, son chemin et son nom. */
export interface DraggedRequest {
  projectId: string;
  path: string;
  name: string;
}

/** Commence à glisser la requête `request` ; `endpoint` : elle est liée à un contrat. */
export function startRequestDrag(
  event: DragEvent,
  request: DraggedRequest,
  endpoint = false,
): void {
  if (!event.dataTransfer) return;
  event.dataTransfer.setData(REQUEST_DRAG, JSON.stringify(request));
  if (endpoint) event.dataTransfer.setData(ENDPOINT_DRAG, request.path);
  track({ element: request });
  event.dataTransfer.setData("text/plain", request.name);
  event.dataTransfer.effectAllowed = "copyMove";
}

/** Requête déposée, ou `null` si la donnée n'en est pas une. */
export function dragged(event: DragEvent): DraggedRequest | null {
  const raw = event.dataTransfer?.getData(REQUEST_DRAG);
  if (!raw) return null;
  try {
    const value = JSON.parse(raw) as Partial<DraggedRequest>;
    return typeof value.projectId === "string" &&
      typeof value.path === "string" &&
      typeof value.name === "string"
      ? { projectId: value.projectId, path: value.path, name: value.name }
      : null;
  } catch {
    return null;
  }
}

/** Opération sans requête glissée : son projet, son contrat, sa clé et son nom. */
export interface DraggedOperation {
  projectId: string;
  contract: string;
  operation: string;
  name: string;
}

/** Commence à glisser l'opération sans requête `operation`. */
export function startOperationDrag(event: DragEvent, operation: DraggedOperation): void {
  if (!event.dataTransfer) return;
  event.dataTransfer.setData(OPERATION_DRAG, JSON.stringify(operation));
  event.dataTransfer.setData("text/plain", operation.name);
  event.dataTransfer.effectAllowed = "copy";
  track({});
}

/** Opération déposée, ou `null` si la donnée n'en est pas une. */
function draggedOperation(event: DragEvent): DraggedOperation | null {
  const raw = event.dataTransfer?.getData(OPERATION_DRAG);
  if (!raw) return null;
  try {
    const value = JSON.parse(raw) as Partial<DraggedOperation>;
    return typeof value.projectId === "string" &&
      typeof value.contract === "string" &&
      typeof value.operation === "string" &&
      typeof value.name === "string"
      ? {
          projectId: value.projectId,
          contract: value.contract,
          operation: value.operation,
          name: value.name,
        }
      : null;
  } catch {
    return null;
  }
}

function hasType(event: DragEvent, type: string): boolean {
  return Array.from(event.dataTransfer?.types ?? []).includes(type);
}

/** Une requête, ou une opération qui n'en a pas : ce qui peut devenir une étape (R7). */
export function isStepDrag(event: DragEvent): boolean {
  return hasType(event, REQUEST_DRAG) || hasType(event, OPERATION_DRAG);
}

/** Ce qui entre dans le référentiel de tests par un dépôt, ou par « Ajouter à un test ». */
export type StepSource =
  /** Requête copiée ou déplacée. */
  | (DraggedRequest & { kind: "request"; mode: "copy" | "move" })
  /** Opération sans requête : sa requête est créée dans le contrat, puis copiée (CG5). */
  | (DraggedOperation & { kind: "operation" });

/** Requête ou opération déposée, ou `null`. */
export function droppedStep(event: DragEvent): StepSource | null {
  const request = dragged(event);
  if (request) return { ...request, kind: "request", mode: stepDropMode(event) };
  const operation = draggedOperation(event);
  return operation && { ...operation, kind: "operation" };
}

/**
 * Dossier, test ou template glissé dans la barre latérale : vers un dossier du référentiel ou
 * vers « Templates », du même projet ou d'un autre projet ouvert.
 */
export const FOLDER_DRAG = "application/x-arnod-folder";

/** Marque d'un template glissé, lisible pendant le survol (le contenu ne l'est qu'au dépôt). */
export const TEMPLATE_DRAG = "application/x-arnod-template";

/** Dossier glissé : son projet, son chemin, son nom, et s'il est un template. */
export interface DraggedFolder extends DraggedRequest {
  template: boolean;
}

/** Commence à glisser le dossier, le test ou le template `folder`. */
export function startFolderDrag(event: DragEvent, folder: DraggedFolder): void {
  if (!event.dataTransfer) return;
  event.dataTransfer.setData(FOLDER_DRAG, JSON.stringify(folder));
  if (folder.template) {
    event.dataTransfer.setData(TEMPLATE_DRAG, folder.path);
    track({ element: folder });
  } else {
    track({ element: folder, items: { projectId: folder.projectId, paths: [folder.path] } });
  }
  event.dataTransfer.setData("text/plain", folder.name);
  event.dataTransfer.effectAllowed = "copyMove";
}

/** Un dossier est glissé (lisible pendant le survol, sans son contenu). */
export function isFolderDrag(event: DragEvent): boolean {
  return hasType(event, FOLDER_DRAG);
}

/** Un template est glissé. */
export function isTemplateDrag(event: DragEvent): boolean {
  return hasType(event, TEMPLATE_DRAG);
}

/** Dossier déposé, ou `null` si la donnée n'en est pas un. */
export function draggedFolder(event: DragEvent): DraggedFolder | null {
  const raw = event.dataTransfer?.getData(FOLDER_DRAG);
  if (!raw) return null;
  try {
    const value = JSON.parse(raw) as Partial<DraggedFolder>;
    return typeof value.projectId === "string" &&
      typeof value.path === "string" &&
      typeof value.name === "string" &&
      typeof value.template === "boolean"
      ? {
          projectId: value.projectId,
          path: value.path,
          name: value.name,
          template: value.template,
        }
      : null;
  } catch {
    return null;
  }
}

/**
 * Ctrl pendant le glisser copie, Option (Alt) sous macOS comme dans le Finder ; sinon, glisser
 * déplace.
 */
export function dropMode(
  event: Pick<DragEvent, "ctrlKey" | "metaKey" | "altKey">,
  mac = isMac(),
): "copy" | "move" {
  const copy = mac ? event.altKey : event.ctrlKey || event.metaKey;
  return copy ? "copy" : "move";
}

/**
 * Ce que fait un dépôt dans le référentiel de tests (R1) : un endpoint et une opération sont
 * copiés et restent dans leur contrat ; une requête du référentiel suit `dropMode`.
 */
export function stepDropMode(event: DragEvent): "copy" | "move" {
  return hasType(event, ENDPOINT_DRAG) || hasType(event, OPERATION_DRAG) ? "copy" : dropMode(event);
}

/**
 * Rang de l'étape du test `test` que ce glisser déplacerait, saisie dans la barre latérale ; -1 si
 * ce n'est pas une étape de ce test, ou si elle est copiée. La déposer où elle est déjà ne
 * changerait rien : la cible le refuse au survol (R7).
 */
export function movedStep(
  event: DragEvent,
  projectId: string,
  test: string,
  steps: FlowStep[],
): number {
  const source = currentDrag();
  const path = source?.projectId === projectId ? source.path : null;
  if (path === null || stepDropMode(event) === "copy") return -1;
  return steps.findIndex((step) => step.kind === "request" && `${test}/${step.file}` === path);
}

/** Le dossier `path` est `folder` ou le contient : on n'y dépose pas `path`. */
export function containsPath(path: string, folder: string): boolean {
  return folder === path || folder.startsWith(`${path}/`);
}

/**
 * Sélection multiple glissée d'un coup (4.1-a quater ; gestes Apple, G8) : la ligne saisie fait
 * partie d'une sélection de plusieurs éléments. Elle se dépose sur un dossier du même projet ou
 * sur l'en-tête « Référentiel de tests » ; le cœur la déplace (`tree_batch`), « Annuler » la
 * remet. Une sélection est propre à la fenêtre : elle ne s'y range qu'ici.
 */
export const SELECTION_DRAG = "application/x-arnod-selection";

/** Commence à glisser la sélection `chosen`, avec le nombre d'éléments sous le pointeur. */
export function startSelectionDrag(event: DragEvent, chosen: DraggedSelection): void {
  if (!event.dataTransfer) return;
  event.dataTransfer.setData(SELECTION_DRAG, JSON.stringify(chosen));
  event.dataTransfer.setData("text/plain", selectionLabel(chosen.paths.length));
  // Rangée dans un dossier, elle se déplace ; dans la recette, elle s'ajoute.
  event.dataTransfer.effectAllowed = "copyMove";
  showBadge(event.dataTransfer, selectionLabel(chosen.paths.length));
  const selection = { projectId: chosen.projectId, paths: [...chosen.paths] };
  track({ selection, items: selection });
}

/** « 3 éléments » : l'image glissée d'une sélection. */
export function selectionLabel(count: number): string {
  return `${String(count)} élément${count > 1 ? "s" : ""}`;
}

/** Image du glisser : une pastille qui dit ce qui est glissé (G8), retirée juste après. */
export function showBadge(transfer: DataTransfer, text: string): void {
  if (typeof transfer.setDragImage !== "function") return;
  const badge = document.createElement("div");
  badge.className = "drag-badge";
  badge.textContent = text;
  document.body.append(badge);
  transfer.setDragImage(badge, -8, -8);
  setTimeout(() => {
    badge.remove();
  }, 0);
}

/** Une sélection est glissée (lisible pendant le survol). */
export function isSelectionDrag(event: DragEvent): boolean {
  return hasType(event, SELECTION_DRAG);
}

/** Sélection glissée depuis cette fenêtre, ou `null`. */
export function currentSelectionDrag(): DraggedSelection | null {
  return now.selection ?? null;
}

/**
 * Des tests et des dossiers sont glissés, seuls ou en sélection : ce qui peut couvrir une exigence ou
 * rejoindre une campagne (docs/plan-glisser-partout.md, GP3, GP4). Un template n'en est pas.
 */
export function isItemsDrag(event: DragEvent): boolean {
  return isSelectionDrag(event) || (isFolderDrag(event) && !isTemplateDrag(event));
}

/** Tests et dossiers glissés depuis cette fenêtre, ou `null`. */
export function currentItemsDrag(): DraggedSelection | null {
  return now.items ?? null;
}

/** Tests et dossiers déposés, d'où qu'ils viennent, ou `null`. */
export function droppedItems(event: DragEvent): DraggedSelection | null {
  const folder = draggedFolder(event);
  if (folder) return folder.template ? null : { projectId: folder.projectId, paths: [folder.path] };
  const raw = event.dataTransfer?.getData(SELECTION_DRAG);
  if (!raw) return null;
  try {
    const { projectId, paths } = JSON.parse(raw) as Partial<DraggedSelection>;
    return typeof projectId === "string" && Array.isArray(paths)
      ? { projectId, paths: paths.filter((path) => typeof path === "string") }
      : null;
  } catch {
    return null;
  }
}

/**
 * La sélection `chosen` se dépose-t-elle dans le dossier `target` du projet `projectId` ? Pas
 * dans un autre projet, ni dans un élément choisi ou un de ses sous-dossiers.
 */
export function selectionFits(
  chosen: DraggedSelection,
  projectId: string,
  target: string,
): boolean {
  return (
    chosen.projectId === projectId &&
    !chosen.paths.some((path) => target !== "" && containsPath(path, target))
  );
}
