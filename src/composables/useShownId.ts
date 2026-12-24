/**
 * Élément montré par une page en liste et détail dont les éléments ont un identifiant : un test d'une
 * campagne, une exigence, une anomalie (docs/plan-recette-courte.md, R6, RE12). Le choix appartient à
 * l'onglet : le store `windows` le garde quand la page quitte l'écran, le cœur quand Arnod se ferme.
 */
import { computed, watch, type ComputedRef } from "vue";

import { useShownItem } from "@/composables/useShownItem";
import { useWindowsStore } from "@/stores/windows";
import type { ShownStep } from "@/types/ipc";

export interface ShownIdSource {
  tabId: string;
  /** Élément que le cœur retient pour l'onglet. */
  given: ShownStep | null;
  /** Tous les éléments, ceux qu'un filtre cache compris ; `null` tant qu'ils ne sont pas lus. */
  ids: readonly string[] | null;
}

export function useShownId(
  source: () => ShownIdSource,
  /** Élément montré tant qu'aucun n'est choisi. */
  fallback: () => string | null,
): {
  shown: ComputedRef<string | null>;
  /** `null` : plus de choix, la page montre de nouveau celui de `fallback`. */
  choose: (id: string | null) => void;
  /** Agir dans l'élément montré le choisit ; `true` s'il ne l'était pas déjà. */
  keep: () => boolean;
} {
  const windows = useWindowsStore();

  /** Un élément choisi qui n'existe plus laisse sa place, et la retrouve s'il revient. */
  const chosen = computed(() => {
    const { tabId, ids } = source();
    const id = windows.chosenItems[tabId];
    return id !== undefined && ids?.includes(id) ? id : null;
  });

  function choose(id: string | null): void {
    const { tabId } = source();
    windows.chosenItems = Object.fromEntries([
      ...Object.entries(windows.chosenItems).filter(([tab]) => tab !== tabId),
      ...(id === null ? [] : [[tabId, id] as const]),
    ]);
  }

  const { shown, isChosen, settle } = useShownItem<string>(
    () => {
      const { tabId, given, ids } = source();
      return { tabId, given, items: ids, chosen: chosen.value };
    },
    {
      refOf: (id) => ({ kind: "other", id }),
      find: (ids, given) => (given.kind === "other" && ids.includes(given.id) ? given.id : null),
      fallback,
      choose: (id, opening) => {
        if (!opening || id !== fallback()) choose(id);
      },
    },
  );

  // Éléments relus : celui que l'onglet retenait et qui n'y est pas n'existe plus.
  watch(
    () => source().ids,
    (ids) => {
      if (ids) settle();
    },
    { immediate: true, flush: "post" },
  );

  return {
    shown,
    choose,
    keep: () => {
      if (shown.value === null || isChosen.value) return false;
      choose(shown.value);
      return true;
    },
  };
}
