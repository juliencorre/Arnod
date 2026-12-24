/**
 * Fiches affichées par les pages d'une fenêtre (docs/plan-recette-courte.md) : quand le projet change,
 * elles seules se relisent ; les autres le seront quand une page les montrera.
 */
export interface Holds {
  has: (key: string) => boolean;
  /** Une page montre cette fiche ; rend de quoi la lâcher. */
  hold: (key: string) => () => void;
}

export function createHolds(): Holds {
  /** Nombre de pages qui montrent chaque fiche. */
  const pages = new Map<string, number>();
  return {
    has: (key) => pages.has(key),
    hold: (key) => {
      pages.set(key, (pages.get(key) ?? 0) + 1);
      return () => {
        const left = (pages.get(key) ?? 1) - 1;
        if (left > 0) pages.set(key, left);
        else pages.delete(key);
      };
    },
  };
}
