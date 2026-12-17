/**
 * Requête glissée dans la barre latérale (lot J, 4.1-f) : type de donnée propre à Arnod, pour que
 * seul un dépôt de requête soit accepté. Glisser déplace, Ctrl+glisser copie.
 */

import { isMac } from "@/lib/platform";

/** Type de la donnée glissée. */
export const REQUEST_DRAG = "application/x-arnod-request";

/**
 * Élément glissé depuis cette fenêtre, lisible pendant le survol (le contenu du glisser ne l'est
 * qu'au dépôt) : une cible refuse alors un dépôt impossible avant le lâcher, et le pointeur le
 * dit (gestes Apple, G4). Vidé à la fin du glisser ; un glisser venu d'une autre fenêtre n'en a
 * pas, le dépôt est alors vérifié au lâcher.
 */
let current: DraggedRequest | null = null;

/** Sélection glissée : son projet et ses chemins. */
export interface DraggedSelection {
  projectId: string;
  paths: string[];
}

/** Sélection glissée depuis cette fenêtre (voir `SELECTION_DRAG`). */
let selectionNow: DraggedSelection | null = null;

/** Élément glissé depuis cette fenêtre, ou `null`. */
export function currentDrag(): DraggedRequest | null {
  return current;
}

function track(source: DraggedRequest | null, chosen: DraggedSelection | null = null): void {
  current = source && { projectId: source.projectId, path: source.path, name: source.name };
  selectionNow = chosen;
  document.addEventListener(
    "dragend",
    () => {
      current = null;
      selectionNow = null;
    },
    { once: true, capture: true },
  );
}

/** Requête glissée : son projet, son chemin et son nom. */
export interface DraggedRequest {
  projectId: string;
  path: string;
  name: string;
}

/** Commence à glisser la requête `request`. */
export function startRequestDrag(event: DragEvent, request: DraggedRequest): void {
  if (!event.dataTransfer) return;
  event.dataTransfer.setData(REQUEST_DRAG, JSON.stringify(request));
  track(request);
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
  track(folder);
  if (folder.template) event.dataTransfer.setData(TEMPLATE_DRAG, folder.path);
  event.dataTransfer.setData("text/plain", folder.name);
  event.dataTransfer.effectAllowed = "copyMove";
}

/** Un dossier est glissé (lisible pendant le survol, sans son contenu). */
export function isFolderDrag(event: DragEvent): boolean {
  return Array.from(event.dataTransfer?.types ?? []).includes(FOLDER_DRAG);
}

/** Un template est glissé. */
export function isTemplateDrag(event: DragEvent): boolean {
  return Array.from(event.dataTransfer?.types ?? []).includes(TEMPLATE_DRAG);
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

/** Le dossier `path` est `folder` ou le contient : on n'y dépose pas `path`. */
export function containsPath(path: string, folder: string): boolean {
  return folder === path || folder.startsWith(`${path}/`);
}

/**
 * Sélection multiple glissée d'un coup (4.1-a quater ; gestes Apple, G8) : la ligne saisie fait
 * partie d'une sélection de plusieurs éléments. Elle se dépose sur un dossier du même projet ou
 * sur l'en-tête « Référentiel de tests » ; le cœur la déplace (`tree_batch`), « Annuler » la
 * remet. Une sélection est propre à la fenêtre : elle ne se lit qu'ici.
 */
export const SELECTION_DRAG = "application/x-arnod-selection";

/** Commence à glisser la sélection `chosen`, avec le nombre d'éléments sous le pointeur. */
export function startSelectionDrag(event: DragEvent, chosen: DraggedSelection): void {
  if (!event.dataTransfer) return;
  event.dataTransfer.setData(SELECTION_DRAG, JSON.stringify(chosen));
  event.dataTransfer.setData("text/plain", selectionLabel(chosen.paths.length));
  event.dataTransfer.effectAllowed = "move";
  showBadge(event.dataTransfer, chosen.paths.length);
  track(null, { projectId: chosen.projectId, paths: [...chosen.paths] });
}

/** « 3 éléments » : l'image glissée d'une sélection. */
export function selectionLabel(count: number): string {
  return `${String(count)} élément${count > 1 ? "s" : ""}`;
}

/** Image du glisser : une pastille qui compte les éléments (G8), retirée juste après. */
function showBadge(transfer: DataTransfer, count: number): void {
  if (typeof transfer.setDragImage !== "function") return;
  const badge = document.createElement("div");
  badge.className = "drag-badge";
  badge.textContent = selectionLabel(count);
  document.body.append(badge);
  transfer.setDragImage(badge, -8, -8);
  setTimeout(() => {
    badge.remove();
  }, 0);
}

/** Une sélection est glissée (lisible pendant le survol). */
export function isSelectionDrag(event: DragEvent): boolean {
  return Array.from(event.dataTransfer?.types ?? []).includes(SELECTION_DRAG);
}

/** Sélection glissée depuis cette fenêtre, ou `null`. */
export function currentSelectionDrag(): DraggedSelection | null {
  return selectionNow;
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
