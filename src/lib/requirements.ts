/**
 * Affichage des exigences (V7 lot B1, 6.2-a à 6.2-b) : libellés, arbre des dossiers, filtres et
 * comptes d'affichage. Le cœur tient les règles (identifiants, cycle de vie, liens) ; ici on ne
 * fait que trier, filtrer et compter ce qu'il a rendu.
 */
import type {
  Criticality,
  Product,
  Requirement,
  RequirementDraft,
  RequirementKind,
  RequirementRow,
  RequirementStatus,
} from "@/types/ipc";

export const KIND_LABELS: Record<RequirementKind, string> = {
  business: "Métier",
  security: "Sécurité",
  operations: "Exploitation",
  regulatory: "Réglementaire",
};

export const KINDS: RequirementKind[] = ["business", "security", "operations", "regulatory"];

export const CRITICALITY_LABELS: Record<Criticality, string> = {
  critical: "Critique",
  high: "Haute",
  medium: "Moyenne",
  low: "Basse",
};

export const CRITICALITIES: Criticality[] = ["critical", "high", "medium", "low"];

/** État en texte, précédé de sa marque (jamais la couleur seule). */
export const STATUS_LABELS: Record<RequirementStatus, { mark: string; text: string }> = {
  ended: { mark: "", text: "Terminée" },
  covered: { mark: "✓", text: "Couverte" },
  partial: { mark: "◐", text: "Partielle" },
  uncovered: { mark: "○", text: "Non couverte" },
};

/** « Paiement / Fractionné » ; la racine : « Exigences ». */
export function folderLabel(folder: string): string {
  return folder === "" ? "Exigences" : folder.split("/").join(" / ");
}

/** Dernier segment d'un dossier. */
export function folderName(folder: string): string {
  return folder.split("/").at(-1) ?? folder;
}

/** Dossier parent (`""` : la racine). */
export function parentFolder(folder: string): string {
  const at = folder.lastIndexOf("/");
  return at < 0 ? "" : folder.slice(0, at);
}

/** Sous-dossiers directs de `folder`. */
export function childFolders(folders: string[], folder: string): string[] {
  return folders.filter((f) => f !== "" && parentFolder(f) === folder);
}

/** `inner` est `folder` ou l'un de ses sous-dossiers. */
export function within(inner: string, folder: string): boolean {
  return folder === "" || inner === folder || inner.startsWith(`${folder}/`);
}

/** Numéro d'une version d'un produit (« v3 ») ; son identifiant s'il n'existe plus. */
export function versionNumber(product: Product | null, id: string): string {
  return product?.versions.find((v) => v.id === id)?.number ?? id;
}

/** « v3 → », « v1 → v2 ». */
export function versionRange(
  product: Product | null,
  row: { since: string; until?: string | null },
): string {
  const until = row.until ?? null;
  return `${versionNumber(product, row.since)} → ${until === null ? "" : versionNumber(product, until)}`.trimEnd();
}

/** Filtre de la liste (6.2-a). */
export interface RequirementFilter {
  product: string | null;
  text: string;
  type: RequirementKind | null;
  showEnded: boolean;
}

function fold(text: string): string {
  return text
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase();
}

/** Lignes qui passent le filtre ; une terminée n'est montrée que sur demande. */
export function filterRows(rows: RequirementRow[], filter: RequirementFilter): RequirementRow[] {
  const words = fold(filter.text).split(/\s+/).filter(Boolean);
  return rows.filter((row) => {
    if (filter.product !== null && row.product !== filter.product) return false;
    if (filter.type !== null && row.type !== filter.type) return false;
    if (!filter.showEnded && row.status === "ended") return false;
    const haystack = fold(`${row.id} ${row.title} ${row.folder}`);
    return words.every((w) => haystack.includes(w));
  });
}

/** Barre du référentiel : « 43 exigences dont 42 en vigueur · 35 couvertes ». */
export function summary(rows: RequirementRow[]): string {
  const live = rows.filter((r) => r.status !== "ended");
  const covered = live.filter((r) => r.status === "covered").length;
  return [
    `${String(rows.length)} exigence${rows.length > 1 ? "s" : ""}` +
      (live.length !== rows.length ? ` dont ${String(live.length)} en vigueur` : ""),
    `${String(covered)} couverte${covered > 1 ? "s" : ""}`,
  ].join(" · ");
}

/** Ce qui manque le plus : « 3 critiques sans test » ; vide s'il n'y en a pas. */
export function criticalUncovered(rows: RequirementRow[]): string {
  const count = rows.filter(
    (r) => r.status !== "ended" && r.criticality === "critical" && r.tests === 0,
  ).length;
  return count === 0 ? "" : `${String(count)} critique${count > 1 ? "s" : ""} sans test`;
}

/** Barre d'un dossier (6.2-a bis) : « 1 sous-dossier · 3 exigences dont 2 en vigueur ». */
export function folderSummary(subfolders: number, rows: RequirementRow[]): string {
  const live = rows.filter((r) => r.status !== "ended").length;
  const parts: string[] = [];
  if (subfolders > 0) parts.push(`${String(subfolders)} sous-dossier${subfolders > 1 ? "s" : ""}`);
  parts.push(
    `${String(rows.length)} exigence${rows.length > 1 ? "s" : ""}` +
      (live !== rows.length ? ` dont ${String(live)} en vigueur` : ""),
  );
  return parts.join(" · ");
}

/** Saisie d'une fiche, à partir d'une exigence (6.2-b ter) ou vide (6.2-a ter). */
export function draftOf(requirement: Requirement | null, folder: string): RequirementDraft {
  if (requirement === null) {
    return {
      title: "",
      description: "",
      type: "business",
      criticality: "medium",
      criteria: [{ id: null, text: "" }],
      folder,
      source: "",
      endpoints: [],
    };
  }
  return {
    title: requirement.title,
    description: requirement.description,
    type: requirement.type,
    criticality: requirement.criticality,
    criteria: requirement.criteria.map((c) => ({ id: c.id, text: c.text })),
    folder,
    source: requirement.source,
    endpoints: [...requirement.endpoints],
  };
}

/** Identifiant montré devant chaque critère saisi : le sien, ou celui qu'il prendra. */
export function criterionLabels(
  requirement: Requirement | null,
  draft: RequirementDraft,
): string[] {
  const known = requirement?.criteria ?? [];
  let next = Math.max(
    requirement?.lastCriterion ?? 0,
    ...known.map((c) => Number(c.id.slice(1)) || 0),
  );
  return draft.criteria.map((c) => {
    if (c.id !== null) return c.id;
    next += 1;
    return `C${String(next)}`;
  });
}
