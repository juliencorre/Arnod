/**
 * Plateforme du poste, pour les gestes qui en dépendent (gestes Apple, G6) : sous macOS, Option
 * (Alt) copie pendant un glisser et Cmd ajoute à la sélection, Ctrl+clic étant le clic
 * secondaire ; ailleurs, Ctrl fait les deux.
 */

/** Le poste est un Mac (lu sur `navigator`). */
export function isMac(): boolean {
  const nav = globalThis.navigator as Navigator | undefined;
  if (!nav) return false;
  const data = (nav as Navigator & { userAgentData?: { platform?: string } }).userAgentData;
  const platform = data?.platform ?? nav.platform;
  return /mac/i.test(platform) || /Macintosh/.test(nav.userAgent);
}

/** Un clic qui ajoute ou retire de la sélection : Cmd sous macOS, Ctrl (ou Cmd) ailleurs. */
export function isToggleClick(event: MouseEvent | KeyboardEvent, mac = isMac()): boolean {
  return mac ? event.metaKey : event.ctrlKey || event.metaKey;
}
