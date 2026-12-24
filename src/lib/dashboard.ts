/**
 * Affichage du tableau de bord de la recette (docs/plan-v8.md, lot B). Pur : le cœur calcule
 * réussites, couvertures, catégories et instables ; ici on ne fait qu'écrire et filtrer.
 */
import type { StateTone } from "@/components/ui/stateTag";
import type {
  DashboardVersionState,
  EnvOutcome,
  FailureCategory,
  FailureRow,
  TestOutcome,
} from "@/types/ipc";

export const STATE_LABELS: Record<DashboardVersionState, string> = {
  planned: "prévue",
  inProgress: "en cours",
  validated: "validée",
  delivered: "livrée",
};

export const STATE_TONES: Record<DashboardVersionState, StateTone> = {
  planned: "neutral",
  inProgress: "current",
  validated: "ok",
  delivered: "ok",
};

export const CATEGORY_LABELS: Record<FailureCategory, string> = {
  product: "Défaut produit",
  test: "Défaut de test",
  environment: "Environnement",
};

/** Ce que range chaque catégorie (6.5-b bis, R5). */
export const CATEGORY_HINTS: Record<FailureCategory, string> = {
  product: "assertion en échec : l'API ne répond pas comme attendu",
  test: "erreur dans le test : variable absente, script en erreur",
  environment: "délai dépassé, connexion refusée, TLS",
};

export const CATEGORIES: FailureCategory[] = ["product", "test", "environment"];

export const ENV_LABELS: Record<EnvOutcome, string> = {
  passed: "validé",
  failed: "en échec",
  notRun: "à lancer",
};

export const OUTCOME_LABELS: Record<TestOutcome, string> = {
  passed: "réussi",
  failed: "échoué",
  notRun: "non joué",
};

/** Filtre des échecs (6.7-d). */
export type FailureFilter = "all" | FailureCategory | "flaky";

/** « 96 % », « — » sans exécution. */
export function percentText(value: number | null): string {
  return value === null ? "—" : `${String(value)} %`;
}

/** « 1 critique sans test », « 3 critiques sans test ». */
export function criticalText(n: number): string {
  return n > 1 ? `${String(n)} critiques sans test` : `${String(n)} critique sans test`;
}

/** « 2 échecs », « 1 échec ». */
export function failuresText(n: number): string {
  return n > 1 ? `${String(n)} échecs` : `${String(n)} échec`;
}

/** `2026-11-06T10:05` → « il y a 5 min », « il y a 3 h », « hier », sinon « 06/11 ». */
export function ago(stamp: string, now: number = Date.now()): string {
  const at = Date.parse(`${stamp}Z`);
  if (Number.isNaN(at)) return stamp;
  const minutes = Math.max(0, Math.round((now - at) / 60000));
  if (minutes < 60) return `il y a ${String(Math.max(1, minutes))} min`;
  if (minutes < 24 * 60) return `il y a ${String(Math.round(minutes / 60))} h`;
  if (minutes < 48 * 60) return "hier";
  const [date = ""] = stamp.split("T");
  const [, m = "", d = ""] = date.split("-");
  return `${d}/${m}`;
}

/** `2026-11-06T10:05` → « 06/11 10:05 ». */
export function dayTime(stamp: string): string {
  const [date = "", time = ""] = stamp.split("T");
  const [, m = "", d = ""] = date.split("-");
  return time ? `${d}/${m} ${time.slice(0, 5)}` : `${d}/${m}`;
}

/** Durée en millisecondes : « 64 ms », « 4,2 s ». */
export function durationText(ms: number | null): string {
  if (ms === null) return "—";
  if (ms < 1000) return `${String(ms)} ms`;
  return `${(ms / 1000).toFixed(1).replace(".", ",")} s`;
}

/** Échecs qui passent le filtre. */
export function filterFailures(rows: FailureRow[], filter: FailureFilter): FailureRow[] {
  if (filter === "all") return rows;
  if (filter === "flaky") return rows.filter((r) => r.flaky);
  return rows.filter((r) => r.category === filter);
}

/** Nombre d'échecs par filtre, pour les pastilles. */
export function filterCounts(rows: FailureRow[]): Record<FailureFilter, number> {
  return {
    all: rows.length,
    product: rows.filter((r) => r.category === "product").length,
    test: rows.filter((r) => r.category === "test").length,
    environment: rows.filter((r) => r.category === "environment").length,
    flaky: rows.filter((r) => r.flaky).length,
  };
}

/** En-tête du détail d'un échec : « DÉFAUT PRODUIT · DEPUIS E1 ». */
export function failureHeading(row: FailureRow): string {
  const since = row.since === null ? "" : ` · depuis E${String(row.since)}`;
  return `${CATEGORY_LABELS[row.category]}${since}`;
}

/** Hauteur d'une barre (0 à 100) d'après une part : 0 donne une barre vide. */
export function barHeight(value: number, max: number): number {
  if (max <= 0) return 0;
  return Math.round((value / max) * 100);
}

/** Point d'un graphe : « ✓ », « ✕ » ou « · » (jamais la couleur seule). */
export function outcomeMark(outcome: TestOutcome | null): string {
  if (outcome === "passed") return "✓";
  if (outcome === "failed") return "✕";
  return "·";
}
