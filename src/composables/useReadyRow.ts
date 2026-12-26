/**
 * Ligne prête à la saisie au bout d'un tableau (docs/plan-requete-allegee.md, R5) : elle remplace
 * le bouton d'ajout. Elle n'entre dans la liste qu'à la première lettre, sans perdre le curseur ;
 * une ligne redevenue vide s'en va quand le focus quitte le tableau.
 *
 * Le tableau rend `rows` dans une seule boucle, la ligne prête comprise : la clé d'une ligne (sa
 * place, ou l'identité de son objet) reste la même quand elle entre dans la liste, et son champ est
 * gardé. Il lie `onFocusout` et `onMousedown` à son élément racine.
 */
import { computed, type ComputedRef, type Ref } from "vue";

/** Ligne affichée : celle d'un élément de la liste, à sa place, ou la ligne prête, au bout. */
export interface TableRow<T> {
  item: T;
  index: number;
  ready: boolean;
}

export interface ReadyRow<T> {
  rows: ComputedRef<TableRow<T>[]>;
  /** Écrit un champ d'une ligne ; dans la ligne prête, l'ajoute à la liste. */
  edit: <K extends keyof T>(row: TableRow<T>, field: K, value: T[K]) => void;
  onFocusout: (event: FocusEvent) => void;
  onMousedown: (event: MouseEvent) => void;
}

export function useReadyRow<T extends object>(
  list: Ref<T[]>,
  options: {
    blank: () => T;
    isBlank: (item: T) => boolean;
    /** Restreint le tableau à une partie de la liste ; le reste n'est ni montré ni touché. */
    shown?: (item: T) => boolean;
  },
): ReadyRow<T> {
  const { blank, isBlank, shown = () => true } = options;
  /** Élément de la ligne prête, remplacé quand il entre dans la liste. */
  let spare = blank();

  const rows = computed<TableRow<T>[]>(() => [
    ...list.value
      .map((item, index) => ({ item, index, ready: false }))
      .filter(({ item }) => shown(item)),
    { item: spare, index: list.value.length, ready: true },
  ]);

  function edit<K extends keyof T>(row: TableRow<T>, field: K, value: T[K]): void {
    row.item[field] = value;
    if (!row.ready) return;
    spare = blank();
    list.value = [...list.value, row.item];
  }

  function onFocusout(event: FocusEvent): void {
    // La fenêtre seule a perdu le focus : le champ le retrouvera avec elle.
    if (document.activeElement === event.target) return;
    const table = event.currentTarget;
    const next = event.relatedTarget;
    if (table instanceof Node && next instanceof Node && table.contains(next)) return;
    const kept = list.value.filter((item) => !shown(item) || !isBlank(item));
    if (kept.length < list.value.length) list.value = kept;
  }

  /**
   * Un clic sur un bouton du tableau ne prend pas le focus au champ : aucune ligne vide ne s'en va,
   * donc aucune ligne ne bouge sous le pointeur entre l'appui et le relâchement.
   */
  function onMousedown(event: MouseEvent): void {
    const target = event.target instanceof Element ? event.target : null;
    if (target?.closest("textarea, select, input:not([type='checkbox'])") === null) {
      event.preventDefault();
    }
  }

  return { rows, edit, onFocusout, onMousedown };
}
