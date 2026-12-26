/** Propositions d'un champ qui se complète (`SuggestList`, motif « combobox »). */

/** Une proposition : ce que le champ prendra, et ce qu'elle compte (« 6 tests »). */
export interface Suggestion {
  /** Valeur prise par le champ. */
  id: string;
  label: string;
  detail?: string;
}

/** Identifiant d'une proposition, visé par `aria-activedescendant` du champ. */
export const suggestionId = (listId: string, index: number): string => `${listId}-${String(index)}`;
