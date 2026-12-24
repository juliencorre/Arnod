/**
 * Clavier d'un champ qui propose (motif « combobox ») : ↓ ouvre la liste puis la parcourt, ↑ la
 * remonte, Entrée prend la proposition choisie, Échap referme la liste avant la fenêtre qui la
 * contient. Le champ garde le focus ; ce qu'il propose et ce qu'il en fait sont à lui.
 */
import { computed, ref, type ComputedRef, type Ref } from "vue";

export interface Suggestions {
  /** La liste est montrée : demandée, et elle a de quoi répondre. */
  open: ComputedRef<boolean>;
  /** Proposition choisie (-1 : aucune). */
  active: Ref<number>;
  show: (active?: number) => void;
  close: () => void;
  /** Vrai si la touche a servi à la liste : son effet habituel est alors annulé. */
  onKeydown: (event: KeyboardEvent) => boolean;
}

export function useSuggestions(
  count: () => number,
  choose: (index: number) => void,
  /** ↓ sur une liste refermée ; par défaut, elle se montre. */
  ask?: () => void,
): Suggestions {
  const asked = ref(false);
  const active = ref(-1);
  const open = computed(() => asked.value && count() > 0);

  function show(at = -1): void {
    asked.value = true;
    active.value = at;
  }

  function close(): void {
    asked.value = false;
    active.value = -1;
  }

  function onKeydown(event: KeyboardEvent): boolean {
    const total = count();
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      if (!open.value) (ask ?? show)();
      else if (event.key === "ArrowDown") active.value = (active.value + 1) % total;
      else active.value = active.value <= 0 ? total - 1 : active.value - 1;
    } else if (event.key === "Escape" && open.value) {
      close();
    } else if (event.key === "Enter" && open.value && active.value >= 0) {
      choose(active.value);
    } else return false;
    event.preventDefault();
    return true;
  }

  return { open, active, show, close, onKeydown };
}
