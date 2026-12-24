/**
 * Exigence en cours d'écriture (docs/plan-recette-courte.md, R7, RE10) : nouvelle, ou modifiée. Rien
 * n'est écrit dans le projet avant « Créer l'exigence » ou « Enregistrer » ; la saisie se retrouve en
 * revenant à sa ligne, ou à son onglet. Pur : le store `requirements` garde les saisies.
 */
import type { RequirementDraftRow } from "@/lib/requirementList";
import { draftOf } from "@/lib/requirements";
import type { RequirementCheck, RequirementDetail, RequirementDraft } from "@/types/ipc";

/** « Le sens de l'exigence change-t-il ? » (6.2-b ter). */
export type Meaning = "correction" | "review" | "replace";

export interface RequirementEntry {
  /** `null` : une nouvelle exigence. */
  id: string | null;
  /** Dossier de la page où elle a commencé. */
  folder: string;
  draft: RequirementDraft;
  /** La saisie au départ, pour savoir si l'on y a touché. */
  start: string;
  // Fixés à la création.
  newId: string;
  /** Identifiant écrit à la main : il ne suit plus le dossier. */
  ownId: boolean;
  /** Produit ou version de création choisis à la main. */
  chosen: boolean;
  product: string;
  since: string;
  // Demandés par une modification.
  check: RequirementCheck | null;
  /** `null` : l'on n'a pas encore répondu. */
  meaning: Meaning | null;
  until: string;
  replacement: string;
}

/** Une exigence s'identifie par `EX-…` : cette marque ne peut pas en commencer une. */
const NEW = "+";

/** Clé d'une saisie : l'identifiant de l'exigence, ou le dossier où l'on en écrit une nouvelle. */
export function entryKey(id: string | null, folder: string): string {
  return id ?? `${NEW}${folder}`;
}

export function isNewKey(key: string): boolean {
  return key.startsWith(NEW);
}

/** Dossier où a commencé la nouvelle exigence de cette clé. */
export function entryFolder(key: string): string {
  return isNewKey(key) ? key.slice(NEW.length) : "";
}

function entryOf(
  id: string | null,
  folder: string,
  draft: RequirementDraft,
  product = "",
): RequirementEntry {
  return {
    id,
    folder,
    draft,
    start: JSON.stringify(draft),
    newId: "",
    ownId: false,
    chosen: false,
    product,
    since: "",
    check: null,
    meaning: null,
    until: "",
    replacement: "",
  };
}

/** `product` : celui que montre la page, sinon le premier du projet. */
export function newEntry(folder: string, product = ""): RequirementEntry {
  return entryOf(null, folder, draftOf(null, folder), product);
}

export function editEntry(detail: RequirementDetail): RequirementEntry {
  const { requirement, folder } = detail;
  return entryOf(requirement.id, folder, draftOf(requirement, folder));
}

/** Y a-t-il quelque chose à garder ? */
export function isTouched(entry: RequirementEntry): boolean {
  return entry.ownId || entry.chosen || JSON.stringify(entry.draft) !== entry.start;
}

/** Les saisies que montre une liste : les nouvelles, et les modifications commencées. */
export function draftRows(
  entries: readonly { key: string; entry: RequirementEntry }[],
): RequirementDraftRow[] {
  return entries
    .filter(({ entry }) => entry.id === null || isTouched(entry))
    .map(({ key, entry }) => ({
      key,
      id: entry.id,
      code: entry.id ?? entry.newId,
      title: entry.draft.title.trim(),
      folder: entry.draft.folder,
    }));
}

/** Une saisie suit son dossier ; `moved` rend ce qu'il devient. */
export function followFolder(
  entry: RequirementEntry,
  moved: (folder: string) => string,
): RequirementEntry {
  const draft = { ...entry.draft, folder: moved(entry.draft.folder) };
  return {
    ...entry,
    folder: moved(entry.folder),
    draft,
    start: JSON.stringify(entry.draft) === entry.start ? JSON.stringify(draft) : entry.start,
  };
}
