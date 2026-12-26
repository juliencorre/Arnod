/**
 * Élément montré par une page dont la liste se filtre (docs/plan-recette-courte.md, R6, R8) : sans
 * choix, la première ligne, qui le reste tant que la liste l'affiche. Une ligne qui s'en va laisse sa
 * place à celle qui la prend ; un filtre qui vide la liste laisse à droite ce qui y était, au lieu de
 * vider la page.
 */
import { ref, watch } from "vue";

import { useShownId, type ShownIdSource } from "@/composables/useShownId";

export interface ShownRowSource extends ShownIdSource {
  /** Lignes affichées, dans leur ordre. */
  listed: readonly string[];
}

export function useShownRow(source: () => ShownRowSource): ReturnType<typeof useShownId> {
  /** Place de la ligne montrée, et dernier élément montré. */
  const place = ref(0);
  const last = ref<string | null>(null);

  const row = useShownId(source, () => {
    const { ids, listed } = source();
    const before = last.value;
    if (before !== null && listed.includes(before)) return before;
    return (
      listed[Math.min(place.value, listed.length - 1)] ?? ids?.find((id) => id === before) ?? null
    );
  });
  watch(
    row.shown,
    (id) => {
      last.value = id;
    },
    { immediate: true },
  );
  watch(
    () => (row.shown.value === null ? -1 : source().listed.indexOf(row.shown.value)),
    (at) => {
      if (at >= 0) place.value = at;
    },
    { immediate: true },
  );
  return row;
}
