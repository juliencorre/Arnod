/**
 * Position fixe d'une liste ou d'une aide sous son ancre, sans sortir de la fenêtre (`placeBelow`) :
 * une colonne qui défile ne la rogne pas, et elle suit son ancre quand la page défile ou que la
 * fenêtre change de taille. Cachée tant qu'elle n'est pas mesurée.
 */
import { computed, onBeforeUnmount, ref, type ComputedRef } from "vue";

import { placeBelow, type Point } from "@/components/ui/menu";

export interface Placement {
  /** Style de l'élément placé, en position fixe. */
  style: ComputedRef<Record<string, string>>;
  /** Mesure et place : une fois l'élément affiché, puis à chaque changement de sa taille. */
  place: () => void;
  /** L'élément se referme : sa place est oubliée. */
  reset: () => void;
}

export function usePlacement(
  anchor: () => HTMLElement | null,
  placed: () => HTMLElement | null,
  align: "start" | "end" = "start",
  gap?: number,
): Placement {
  const at = ref<Point | null>(null);

  function follow(on: boolean): void {
    if (on) {
      document.addEventListener("scroll", place, true);
      window.addEventListener("resize", place);
    } else {
      document.removeEventListener("scroll", place, true);
      window.removeEventListener("resize", place);
    }
  }

  function place(): void {
    const from = anchor();
    const element = placed();
    if (!from || !element) return;
    at.value = placeBelow(
      from.getBoundingClientRect(),
      { width: element.offsetWidth, height: element.offsetHeight },
      { width: window.innerWidth, height: window.innerHeight },
      align,
      gap,
    );
    follow(true);
  }

  function reset(): void {
    at.value = null;
    follow(false);
  }

  onBeforeUnmount(() => {
    follow(false);
  });

  return {
    place,
    reset,
    style: computed((): Record<string, string> =>
      at.value
        ? { top: `${String(at.value.top)}px`, left: `${String(at.value.left)}px` }
        : { visibility: "hidden", top: "0", left: "0" },
    ),
  };
}
