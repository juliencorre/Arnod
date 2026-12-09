/**
 * Agent (docs/plan-v9.md, lot A) : libellés d'affichage, purs. Le cœur décide de tout le reste.
 */
import type {
  AgentEffort,
  AnalysisCategory,
  AnalysisConfidence,
  Generation,
  Proposal,
} from "@/types/ipc";

export const EFFORT_LABELS: Record<AgentEffort, string> = {
  low: "Faible",
  medium: "Moyen",
  high: "Élevé",
  max: "Maximal",
};

export const CATEGORY_LABELS: Record<AnalysisCategory, string> = {
  product: "Défaut produit probable",
  test: "Défaut de test probable",
  environment: "Problème d'environnement probable",
};

export const CONFIDENCE_LABELS: Record<AnalysisConfidence, string> = {
  high: "confiance haute",
  medium: "confiance moyenne",
  low: "confiance faible",
};

/** 4.10-a : ce qui part chez Claude (R1). */
export function sentSummary(operations: number): string {
  const ops =
    operations > 1
      ? `Les ${String(operations)} opérations cochées du contrat`
      : operations === 1
        ? "L'opération cochée du contrat"
        : "Aucune opération cochée";
  return `${ops} et les noms des variables de l'environnement. Jamais un secret ni une réponse enregistrée.`;
}

/** « 4 tests · 3 opérations », « 4 tests · 3 critères ». */
export function generationSummary(g: Generation): string {
  const n = g.proposals.length;
  const groups = g.groups.filter((x) => x.key !== "").length;
  const unit = g.source.kind === "contract" ? "opération" : "critère";
  return `${String(n)} test${n > 1 ? "s" : ""} · ${String(groups)} ${unit}${groups > 1 ? "s" : ""}`;
}

/** « Créer 3 tests », « Créer 1 test ». */
export function createLabel(n: number): string {
  return n === 1 ? "Créer 1 test" : `Créer ${String(n)} tests`;
}

/** « 3 propositions ». */
export function proposalCount(n: number): string {
  if (n === 0) return "aucune proposition";
  return n > 1 ? `${String(n)} propositions` : `${String(n)} proposition`;
}

/** Une proposition par son identifiant. */
export function proposalOf(g: Generation, id: string): Proposal | null {
  return g.proposals.find((p) => p.id === id) ?? null;
}

/** « 3 assertions · extrait order.id ». */
export function stepSummary(assertions: number, extracted: string[]): string {
  const a = assertions === 1 ? "1 assertion" : `${String(assertions)} assertions`;
  return extracted.length === 0 ? a : `${a} · extrait ${extracted.join(", ")}`;
}
