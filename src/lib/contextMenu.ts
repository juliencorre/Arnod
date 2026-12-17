/**
 * Clic droit sur une ligne de la barre latérale (gestes Apple, G2 et G10) : il ouvre le menu ⋯
 * de la ligne, le même qu'au clic sur ⋯, à Maj+F10 ou à la touche Menu. Sous macOS, Ctrl+clic
 * émet aussi `contextmenu`. Le déclencheur du menu porte l'attribut `data-context-menu` ; la
 * ligne écoute `@contextmenu="openContextMenu"`. La sélection en cours n'est pas touchée.
 */

/** Attribut posé sur le bouton ⋯ qu'ouvre le clic droit de sa ligne. */
export const CONTEXT_MENU_ATTR = "data-context-menu";

/**
 * Ouvre le menu de la ligne `event.currentTarget` : le premier déclencheur marqué qu'elle
 * contient, hors des lignes imbriquées. Sans déclencheur, l'événement poursuit son chemin.
 */
export function openContextMenu(event: MouseEvent): void {
  const row = event.currentTarget;
  if (!(row instanceof HTMLElement)) return;
  const trigger = Array.from(row.querySelectorAll<HTMLElement>(`[${CONTEXT_MENU_ATTR}]`)).find(
    (candidate) => candidate.closest("[data-context-row]") === row,
  );
  if (!trigger) return;
  event.preventDefault();
  event.stopPropagation();
  if (trigger.getAttribute("aria-expanded") !== "true") trigger.click();
}
