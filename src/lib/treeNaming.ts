/**
 * Nom saisi sur place dans l'arbre du référentiel (étude des parcours, X6, T1, T4, T5) : une
 * création (test, dossier, requête libre, utilisation d'un template) ajoute sa ligne en saisie,
 * nom proposé et sélectionné ; Entrée valide par la commande de renommage et ouvre l'élément,
 * Échap garde le nom proposé. « Renommer » (F2) passe par la même saisie. `TreePanel` fournit
 * l'état ; la ligne concernée (`TreeRow`) affiche le champ.
 */
import type { ComputedRef, InjectionKey } from "vue";

/** Ce qui se nomme : une création, ou un renommage. */
export type NamingKind = "test" | "folder" | "request" | "instance" | "rename";

/** Fin de la saisie : Entrée, Échap ou sortie du champ. */
export type NamingEnd = "enter" | "escape" | "blur";

export interface TreeNaming {
  /** Ligne en saisie de son nom, ou `null`. */
  path: ComputedRef<string | null>;
  /** Nom accessible du champ (« Nom du nouveau test »). */
  label: ComputedRef<string>;
  /** Ce que fait Entrée (« ouvrir l'étape 1 ») et Échap (« garder ce nom »). */
  keys: ComputedRef<{ enter: string; escape: string }>;
  /** Refus du cœur (nom déjà pris), sous le champ. */
  error: ComputedRef<string | null>;
  done: (name: string, end: NamingEnd) => void;
}

export const TREE_NAMING: InjectionKey<TreeNaming> = Symbol("treeNaming");

/** Libellé du champ et touches, selon ce qui se nomme. */
export function namingTexts(
  kind: NamingKind,
  name: string,
): { label: string; enter: string; escape: string } {
  switch (kind) {
    case "test":
      return { label: "Nom du nouveau test", enter: "ouvrir l'étape 1", escape: "garder ce nom" };
    case "folder":
      return {
        label: "Nom du nouveau dossier",
        enter: "ouvrir le dossier",
        escape: "garder ce nom",
      };
    case "request":
      return {
        label: "Nom de la nouvelle requête",
        enter: "ouvrir la requête",
        escape: "garder ce nom",
      };
    case "instance":
      return {
        label: "Nom de l'utilisation du template",
        enter: "ouvrir l'utilisation",
        escape: "garder ce nom",
      };
    case "rename":
      return { label: `Nouveau nom de « ${name} »`, enter: "renommer", escape: "annuler" };
  }
}
