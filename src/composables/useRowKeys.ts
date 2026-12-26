/**
 * Clavier d'une liste qui choisit ce que montre le détail (docs/plan-recette-courte.md, R6) : la liste
 * n'a qu'un arrêt de tabulation, sa ligne montrée ; ↑ ↓, Début et Fin choisissent une ligne et y
 * mènent le curseur. La ligne montrée reste visible quand la page en change, ou change sa place.
 *
 * Chaque ligne porte son identifiant dans l'attribut `data-item`.
 */
import { computed, nextTick, onMounted, watch, type ComputedRef } from "vue";

export interface RowKeysSource {
  list: () => HTMLElement | null;
  /** Lignes affichées, dans leur ordre. */
  ids: () => readonly string[];
  shown: () => string | null;
  choose: (id: string) => void;
  /** Attribut qui porte l'identifiant, si ce n'est pas `data-item`. */
  attribute?: string;
}

export function useRowKeys(source: RowKeysSource): {
  /** Seul arrêt de tabulation : la ligne montrée, sinon la première. */
  stop: ComputedRef<string | null>;
  onKeydown: (event: KeyboardEvent, id: string) => void;
  focusRow: (id: string) => void;
  /** Fait défiler la liste jusqu'à cette ligne. */
  showRow: (id: string) => void;
  /** Le bouton utilisé dans le détail a disparu : le focus revient à la ligne montrée. */
  focusShown: () => Promise<void>;
} {
  const attribute = source.attribute ?? "data-item";

  function rowElement(id: string): HTMLElement | null {
    return source.list()?.querySelector(`[${attribute}="${CSS.escape(id)}"]`) ?? null;
  }

  const stop = computed(() => {
    const ids = source.ids();
    const shown = source.shown();
    return shown !== null && ids.includes(shown) ? shown : (ids[0] ?? null);
  });

  function onKeydown(event: KeyboardEvent, id: string): void {
    if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    const ids = source.ids();
    const index = ids.indexOf(id);
    const targets: Record<string, number> = {
      ArrowUp: index - 1,
      ArrowDown: index + 1,
      Home: 0,
      End: ids.length - 1,
    };
    const to = targets[event.key];
    if (to === undefined) return;
    event.preventDefault();
    const target = ids[to];
    if (target === undefined) return;
    source.choose(target);
    rowElement(target)?.focus();
  }

  function showRow(id: string): void {
    rowElement(id)?.scrollIntoView({ block: "nearest" });
  }

  /** Place de la ligne montrée ; -1 : la liste ne l'affiche pas. */
  function place(): number {
    const shown = source.shown();
    return shown === null ? -1 : source.ids().indexOf(shown);
  }

  function reveal(): void {
    const shown = source.shown();
    if (shown !== null) showRow(shown);
  }
  onMounted(reveal);
  watch([source.shown, place], reveal, { flush: "post" });

  return {
    stop,
    onKeydown,
    focusRow: (id) => {
      rowElement(id)?.focus();
    },
    showRow,
    focusShown: async () => {
      await nextTick();
      if (document.activeElement === document.body && stop.value !== null) {
        rowElement(stop.value)?.focus();
      }
    },
  };
}
