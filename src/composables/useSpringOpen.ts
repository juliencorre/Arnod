/**
 * Ouvrir en s'arrêtant dessus (docs/plan-glisser-partout.md, GP6, R9 ; gestes Apple). Pendant un
 * glissé, s'arrêter sur ce qui est replié, ou sur un onglet en arrière-plan, l'ouvre, pour y déposer
 * plus loin ; il le reste ensuite. L'élément porte `v-spring`, avec ce qui l'ouvre : jamais une action.
 */
import { onBeforeUnmount, onMounted, type FunctionDirective } from "vue";

import { hasFiles } from "@/lib/droppedFiles";
import { isFolderDrag, isSelectionDrag, isStepDrag } from "@/lib/requestDrag";
import { isRequirementDrag } from "@/lib/requirementDrag";

/** Assez long pour passer par-dessus sans rien ouvrir. */
export const SPRING_DELAY_MS = 700;

/** Ce qui ouvre chaque élément replié. */
const openers = new WeakMap<Element, () => void>();

/** `v-spring="ouvrir"` ; `null` : l'élément est déjà ouvert, ou n'a rien où déposer. */
export const vSpring: FunctionDirective<HTMLElement, (() => void) | null> = (
  element,
  { value },
) => {
  if (value) openers.set(element, value);
  else openers.delete(element);
};

/** Ce qui se dépose ailleurs que dans la page d'où il vient ; un onglet glissé n'en ouvre pas d'autre. */
function travels(event: DragEvent): boolean {
  return [isStepDrag, isFolderDrag, isSelectionDrag, isRequirementDrag, hasFiles].some((is) =>
    is(event),
  );
}

/** Monté une fois par fenêtre. */
export function useSpringOpen(): void {
  /** L'élément sous le pointeur, ouvert au bout du délai. */
  let on: Element | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  /** Dernier élément survolé : le quitter sans en survoler un autre, c'est quitter la fenêtre. */
  let entered: EventTarget | null = null;
  /** Ce que l'on glisse ne s'ouvre pas sous lui-même. */
  let source: Node | null = null;

  function aim(element: Element | null): void {
    if (element === on) return;
    clearTimeout(timer);
    on?.removeAttribute("data-spring");
    on = element;
    if (!element) return;
    element.setAttribute("data-spring", "");
    timer = setTimeout(() => {
      element.removeAttribute("data-spring");
      openers.get(element)?.();
    }, SPRING_DELAY_MS);
  }

  function closedUnder(target: EventTarget | null): Element | null {
    let element = target instanceof Element ? target : null;
    while (element && !openers.has(element)) element = element.parentElement;
    return element?.contains(source) === true ? null : element;
  }

  function onStart(event: DragEvent): void {
    source = event.target instanceof Node ? event.target : null;
  }

  function onOver(event: DragEvent): void {
    entered = event.target;
    aim(travels(event) ? closedUnder(event.target) : null);
  }

  function onLeave(event: DragEvent): void {
    if (event.target === entered) aim(null);
  }

  function onEnd(): void {
    aim(null);
    source = null;
  }

  // Avant toute cible, qui peut arrêter l'évènement.
  const listeners = {
    dragstart: onStart,
    dragenter: onOver,
    dragover: onOver,
    dragleave: onLeave,
    drop: onEnd,
    dragend: onEnd,
  } as const;
  const names = Object.keys(listeners) as (keyof typeof listeners)[];
  onMounted(() => {
    for (const name of names) window.addEventListener(name, listeners[name], { capture: true });
  });
  onBeforeUnmount(() => {
    onEnd();
    for (const name of names) window.removeEventListener(name, listeners[name], { capture: true });
  });
}
