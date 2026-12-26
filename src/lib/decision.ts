/**
 * Affichage des critères de sortie, des décisions et du PV de recette (docs/plan-v8.md, lot A,
 * 6.5-a à e). Pur : le cœur calcule les critères et les décisions possibles, ici on ne fait que
 * les écrire.
 */
import type { StateTone } from "@/components/ui/stateTag";
import { countLabel } from "@/lib/format";
import type {
  DecisionKind,
  DecisionRecord,
  ExitCriterionKind,
  ExitCriterionResult,
  ExitExecution,
  ExitView,
} from "@/types/ipc";

/** Natures dans l'ordre de 6.5-a (« + Critère » propose celles qui manquent). */
export const CRITERION_KINDS: ExitCriterionKind[] = [
  "passRate",
  "blocking",
  "major",
  "criticalUncovered",
  "executed",
  "minor",
];

export const CRITERION_LABELS: Record<ExitCriterionKind, string> = {
  passRate: "Réussite des tests",
  blocking: "Anomalies bloquantes ouvertes",
  major: "Anomalies majeures ouvertes",
  minor: "Anomalies mineures ouvertes",
  criticalUncovered: "Exigences critiques sans test",
  executed: "Tests prévus exécutés",
};

/** Seuil « au moins N % » (pourcentage) plutôt que « au plus N » (nombre). */
export function atLeast(kind: ExitCriterionKind): boolean {
  return kind === "passRate" || kind === "executed";
}

/** Valeur par défaut d'un critère ajouté. */
export function defaultThreshold(kind: ExitCriterionKind): number {
  if (kind === "passRate") return 95;
  if (kind === "executed") return 100;
  if (kind === "minor") return 5;
  return 0;
}

/** « au moins 95 % », « tous », « aucune », « au plus 3 » (6.5-b). */
export function thresholdText(kind: ExitCriterionKind, threshold: number): string {
  if (atLeast(kind)) return threshold === 100 ? "tous" : `au moins ${String(threshold)} %`;
  return threshold === 0 ? "aucune" : `au plus ${String(threshold)}`;
}

/** Valeur obtenue : « 89 % · 16 / 18 », « 18 / 18 », « 2 ». */
export function valueText(r: ExitCriterionResult): string {
  if (r.value === null) return "non exécuté";
  if (r.kind === "passRate") return `${String(r.value)} % · ${r.detail}`;
  if (r.kind === "executed") return r.detail;
  return String(r.value);
}

export const DECISION_LABELS: Record<DecisionKind, string> = {
  validated: "Validée",
  withReserves: "Avec réserves",
  refused: "Refusée",
};

/** Teinte d'une décision (`StateTag`). */
export const DECISION_TONES: Record<DecisionKind, StateTone> = {
  validated: "ok",
  withReserves: "current",
  refused: "ko",
};

export const DECISION_HINTS: Record<DecisionKind, string> = {
  validated: "tous les critères sont atteints",
  withReserves: "les écarts deviennent des réserves",
  refused: "la version repart en correction",
};

/** `2026-11-06T10:05` → `06/11`. */
export function day(stamp: string): string {
  const [date = ""] = stamp.split("T");
  const [, m = "", d = ""] = date.split("-");
  return `${d}/${m}`;
}

/** `2026-11-06T10:05` → `06/11/2026 10:05`. */
export function fullStamp(stamp: string): string {
  const [date = "", time = ""] = stamp.split("T");
  const [y = "", m = "", d = ""] = date.split("-");
  return time ? `${d}/${m}/${y} ${time}` : `${d}/${m}/${y}`;
}

/** Nom du fichier d'un PV : `PV-BOUTIQUE-V3-01.pdf`. */
export function fileName(path: string): string {
  return path.split("/").at(-1) ?? path;
}

/** Titre d'une version d'après sa décision : « Boutique v3 — paiement en plusieurs fois ». */
export function versionTitle(record: DecisionRecord): string {
  const base = `${record.productName} ${record.versionNumber}`;
  return record.label ? `${base} — ${record.label}` : base;
}

/** La dernière décision, et si son PV signé est rattaché. */
export function latestDecision(view: ExitView | null): DecisionRecord | null {
  return view?.decisions.at(-1) ?? null;
}

/** Résultats du PV (6.5-d) : « campagne Complète : 18 tests, 16 réussis, 2 en échec ». */
export function resultsText(execution: ExitExecution): string {
  const played = countLabel(execution.played, "test", "tests");
  const passed = countLabel(execution.passed, "réussi", "réussis");
  const failed = execution.played - execution.passed;
  return `campagne ${execution.campaign} : ${played}, ${passed}, ${String(failed)} en échec`;
}

/** « 2 critères non atteints ». */
export function missedText(view: ExitView): string {
  const n = view.results.filter((r) => !r.met).length;
  return n > 1 ? `${String(n)} critères non atteints` : `${String(n)} critère non atteint`;
}

/** En-tête de l'encadré : « exécution E3 du 06/11 · 3 sur 5 atteints ». */
export function exitSummary(view: ExitView): string {
  const met = view.results.filter((r) => r.met).length;
  const run = view.execution
    ? `exécution E${String(view.execution.number)} du ${day(view.execution.started)}`
    : "aucune exécution terminée";
  return `${run} · ${String(met)} sur ${String(view.results.length)} atteints`;
}
