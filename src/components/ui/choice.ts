/** Réponses d'un choix exclusif : court (`SegmentedControl`) ou expliqué (`ChoiceGroup`). */
import { nextTick, type Ref } from "vue";

import type { WorkspaceColor } from "@/types/ipc";

/** Segment d'un choix court. */
export interface Segment<T extends string> {
  id: T;
  label: string;
  /** Nombre écrit après le libellé (« En-têtes 4 »). */
  count?: number | string;
  /** Infobulle, quand le libellé ne dit pas tout. */
  title?: string;
  /** Couleur d'un workspace, avant son nom. */
  color?: WorkspaceColor;
}

/** Réponse d'un choix expliqué. */
export interface ChoiceOption<T extends string> {
  id: T;
  label: string;
  /** Ce que la réponse entraîne, sous son libellé ; d'une réponse impossible, pourquoi. */
  hint?: string;
  /** Le libellé est une adresse ou un nom de fichier. */
  mono?: boolean;
  disabled?: boolean;
}

/**
 * La page peut refuser un choix, ou ne le prendre qu'après une réponse : les boutons radio du groupe
 * `name` montrent alors ce qu'elle a gardé, pas ce qui vient d'être cliqué.
 */
export async function followModel(
  root: Readonly<Ref<HTMLElement | null>>,
  name: string,
  kept: () => string | null,
): Promise<void> {
  await nextTick();
  for (const input of root.value?.querySelectorAll<HTMLInputElement>(`input[name="${name}"]`) ??
    []) {
    input.checked = input.value === kept();
  }
}
