/**
 * Infobulle d'un nom coupé (DE5) : au survol, l'élément reçoit son texte entier en `title` s'il
 * dépasse sa largeur ou le nombre de ses lignes (points de suspension), et le perd sinon ; le texte
 * d'un champ est sa valeur.
 * Le nom accessible porte déjà le texte entier ; l'infobulle sert à la souris.
 *
 * `<span v-title-if-cut class="row__name">…</span>`
 */
import type { Directive } from "vue";

const handlers = new WeakMap<HTMLElement, () => void>();

/** Moins qu'une ligne : l'arrondi d'une hauteur, ou un signe plus haut que les lettres. */
const HEIGHT_SLACK = 4;

function isCut(element: HTMLElement): boolean {
  return (
    element.scrollWidth > element.clientWidth ||
    element.scrollHeight > element.clientHeight + HEIGHT_SLACK
  );
}

function update(element: HTMLElement): void {
  if (isCut(element)) {
    const text = element instanceof HTMLInputElement ? element.value : element.textContent;
    element.title = text.trim();
  } else {
    element.removeAttribute("title");
  }
}

export const vTitleIfCut: Directive<HTMLElement> = {
  mounted(element) {
    const handler = (): void => {
      update(element);
    };
    handlers.set(element, handler);
    element.addEventListener("mouseenter", handler);
  },
  beforeUnmount(element) {
    const handler = handlers.get(element);
    if (handler) element.removeEventListener("mouseenter", handler);
    handlers.delete(element);
  },
};
