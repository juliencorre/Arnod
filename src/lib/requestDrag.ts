/**
 * Requête glissée dans la barre latérale (lot J, 4.1-f) : type de donnée propre à Arnod, pour que
 * seul un dépôt de requête soit accepté. Glisser déplace, Ctrl+glisser copie.
 */

/** Type de la donnée glissée. */
export const REQUEST_DRAG = "application/x-arnod-request";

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

/** Ctrl (Cmd sous macOS) pendant le glisser copie ; sinon, glisser déplace. */
export function dropMode(event: DragEvent): "copy" | "move" {
  return event.ctrlKey || event.metaKey ? "copy" : "move";
}

/** Le dossier `path` est `folder` ou le contient : on n'y dépose pas `path`. */
export function containsPath(path: string, folder: string): boolean {
  return folder === path || folder.startsWith(`${path}/`);
}
