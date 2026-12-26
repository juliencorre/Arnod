/**
 * Valeur d'une réponse, glissée là où elle sert (docs/plan-test-une-page.md, PT8 à PT10, R6, R7) :
 * un champ d'une étape qui suit, l'onglet « Assertions » ou l'onglet « Variables ».
 *
 * Le navigateur insère lui-même le texte glissé, `{{nom}}`, là où est le pointeur : le champ qui
 * l'accepte laisse donc passer le survol, et arrête l'évènement. Partout ailleurs, la fenêtre le
 * refuse (`refuseValue`), y compris une valeur venue d'une autre fenêtre.
 */
import { shallowRef, type InjectionKey } from "vue";

import { showBadge } from "@/lib/requestDrag";
import type { FilterMatch } from "@/types/ipc";

/** Type de la donnée glissée, propre à Arnod. */
const VALUE_DRAG = "application/x-arnod-value";

/** Au-delà, la valeur est coupée sous le pointeur. */
const SHOWN_LENGTH = 40;

/** Valeur lue dans la réponse d'une requête ouverte. */
export interface ReceivedValue {
  editorKey: string;
  /** Sa place, comme l'écrit une extraction (`body.items[0].sku`) ; `null` si elle ne s'écrit pas. */
  source: string | null;
  /** La valeur, telle qu'on la lit. */
  text: string;
  /** L'assertion qu'elle donne, lue au besoin : le cœur la tire du corps. */
  match: () => Promise<FilterMatch | null>;
}

/** Valeur en train d'être glissée, et la variable qui la rangera. */
export interface DraggedValue extends ReceivedValue {
  source: string;
  name: string;
}

/** Étapes d'un test qui peuvent recevoir une valeur (« Utiliser dans », PT10). */
export interface ValueSteps {
  /** Celles qui suivent la requête `editorKey`, dans l'ordre. */
  after: (editorKey: string) => { id: string; number: number; name: string }[];
  /** Range la valeur dans la variable `name`, ouvre l'étape et laisse `{{nom}}` prêt à coller. */
  use: (value: ReceivedValue, step: string, name: string) => Promise<void>;
}

/** Fournies par la page d'un test ; absentes ailleurs. */
export const VALUE_STEPS: InjectionKey<ValueSteps> = Symbol("étapes suivantes");

const dragged = shallowRef<DraggedValue | null>(null);

/** Valeur glissée depuis cette fenêtre, ou `null` ; se surveille. */
export function draggedValue(): DraggedValue | null {
  return dragged.value;
}

/** Commence à glisser `value` ; `nom : valeur` suit le pointeur. */
export function startValueDrag(event: DragEvent, value: DraggedValue): void {
  const transfer = event.dataTransfer;
  if (!transfer) return;
  transfer.setData(VALUE_DRAG, value.name);
  transfer.setData("text/plain", `{{${value.name}}}`);
  transfer.effectAllowed = "copy";
  const text =
    value.text.length > SHOWN_LENGTH ? `${value.text.slice(0, SHOWN_LENGTH)}…` : value.text;
  showBadge(transfer, `${value.name} : ${text}`);
  dragged.value = value;
  watchEnd();
}

/**
 * Fin du glisser. La valeur saisie quitte la page quand une autre étape s'ouvre : son `dragend`
 * n'arrive alors pas, et le premier mouvement sans bouton enfoncé le remplace.
 */
function watchEnd(): void {
  const ended = new AbortController();
  const options = { capture: true, signal: ended.signal };
  const end = (): void => {
    ended.abort();
    dragged.value = null;
  };
  window.addEventListener("dragend", end, options);
  // Le dépôt se lit d'abord.
  window.addEventListener("drop", () => setTimeout(end), options);
  window.addEventListener(
    "mousemove",
    ({ buttons }) => {
      if (buttons === 0) end();
    },
    options,
  );
}

/** Survol qu'aucune cible n'a pris : la fenêtre refuse la valeur, et le pointeur le dit (R6). */
export function refuseValue(event: DragEvent): void {
  if (event.defaultPrevented || !event.dataTransfer?.types.includes(VALUE_DRAG)) return;
  event.preventDefault();
  event.dataTransfer.dropEffect = "none";
}
