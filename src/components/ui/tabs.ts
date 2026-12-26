/** Onglet d'une rangée (`TabRow`). */
export interface RowTab<T extends string> {
  id: T;
  label: string;
  /** Ce qu'il contient, dans une pastille : un nombre, ou un texte court (« ✕ 1 », une note). */
  count?: number | string;
  /** Résultat que porte la pastille. */
  tone?: "ok" | "ko";
  /** Lu à la place de la pastille par un lecteur d'écran (« , 1 en échec »). */
  spoken?: string;
  /** Rien dedans : l'onglet est estompé, sauf quand il est choisi. */
  empty?: boolean;
}
