/**
 * Fin d'un glissé. L'élément saisi quitte parfois la page en route, quand une étape ou un onglet
 * survolé s'ouvre : son `dragend` n'arrive alors pas. Le dépôt, puis le premier mouvement sans bouton
 * enfoncé, le remplacent.
 */
export function onDragEnd(end: () => void): void {
  const ended = new AbortController();
  const options = { capture: true, signal: ended.signal };
  const finish = (): void => {
    if (ended.signal.aborted) return;
    ended.abort();
    end();
  };
  window.addEventListener("dragend", finish, options);
  // Le dépôt se lit d'abord.
  window.addEventListener("drop", () => setTimeout(finish), options);
  window.addEventListener(
    "mousemove",
    ({ buttons }) => {
      if (buttons === 0) finish();
    },
    options,
  );
}
