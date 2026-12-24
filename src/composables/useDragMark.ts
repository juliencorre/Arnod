/**
 * Marque de ce que survole un glissé (docs/plan-glisser-partout.md, R7). Il n'y a qu'un pointeur : une
 * seule marque à la fois dans la fenêtre, la dernière posée. D'un élément à l'autre d'une même cible,
 * le navigateur annonce une sortie avant l'entrée suivante : la marque attend un peu avant de
 * s'effacer, au lieu de clignoter.
 */
import { computed, onBeforeUnmount, shallowRef, type ComputedRef } from "vue";

/** Plus long que l'écart entre deux `dragover`, envoyés sans arrêt tant que le pointeur reste. */
const LEAVE_DELAY_MS = 100;

/** Ce qui est marqué, et par qui. */
const marked = shallowRef<{ owner: symbol; value: unknown } | null>(null);
let leaving: ReturnType<typeof setTimeout> | undefined;

export interface DragMark<T> {
  /** Ce qui est survolé et accepte ce qu'on glisse. */
  mark: ComputedRef<T | null>;
  /** À chaque `dragover` : marque `value`, ou rien. */
  over: (value: T | null) => void;
  /** Au `dragleave`. */
  leave: () => void;
  /** Au dépôt : efface la marque, et rend ce qu'elle désignait. */
  take: () => T | null;
}

export function useDragMark<T>(): DragMark<T> {
  const owner = Symbol("cible");
  const mark = computed(() => (marked.value?.owner === owner ? (marked.value.value as T) : null));

  function take(): T | null {
    const taken = mark.value;
    if (marked.value?.owner === owner) {
      clearTimeout(leaving);
      marked.value = null;
    }
    return taken;
  }

  function over(value: T | null): void {
    if (value === null) {
      take();
      return;
    }
    clearTimeout(leaving);
    marked.value = { owner, value };
  }

  function leave(): void {
    if (marked.value?.owner !== owner) return;
    clearTimeout(leaving);
    leaving = setTimeout(take, LEAVE_DELAY_MS);
  }

  onBeforeUnmount(take);

  return { mark, over, leave, take };
}
