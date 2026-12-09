// Affichage des tests de charge (V9 lot D : 5.4-a, 5.4-b) : nombres en français et tracé des
// courbes. Le cœur calcule les chiffres ; ici, seulement l'écriture et la géométrie du dessin.
import type { LoadReport, LoadSecond, LoadThresholdKind } from "@/types/ipc";

/** « 48 », « 0,4 », « 12,5 » : une décimale au plus, sans zéro inutile. */
export function numberText(value: number): string {
  const rounded = Math.round(value * 10) / 10;
  return Number.isInteger(rounded) ? String(rounded) : String(rounded).replace(".", ",");
}

/** « 142 ms », « 1,9 s ». */
export function durationText(ms: number): string {
  if (ms < 1000) return `${String(Math.round(ms))} ms`;
  return `${numberText(ms / 1000)} s`;
}

/** « 2 min », « 1 min 30 s », « 45 s ». */
export function secondsText(secs: number): string {
  const minutes = Math.floor(secs / 60);
  const rest = secs % 60;
  if (minutes === 0) return `${String(rest)} s`;
  return rest === 0 ? `${String(minutes)} min` : `${String(minutes)} min ${String(rest)} s`;
}

/** Libellé d'un seuil (5.4-a). */
export const THRESHOLD_LABELS: Record<LoadThresholdKind, string> = {
  p95: "Durée au 95e centile",
  errors: "Erreurs",
  throughput: "Débit",
};

/** État en tête du résultat : « terminée · 2 min · 50 utilisateurs · Recette ». */
export function headline(report: LoadReport): string {
  const state =
    report.state === "running" ? "en cours" : report.state === "stopped" ? "arrêtée" : "terminée";
  const elapsed = secondsText(Math.round(report.elapsedMs / 1000));
  const users = report.settings.profile.users;
  const people = `${String(users)} utilisateur${users > 1 ? "s" : ""}`;
  return [state, elapsed, people, report.environment].join(" · ");
}

/** Le seuil d'un chiffre, s'il est jugé : tenu ou non. */
export function verdictOf(report: LoadReport, kind: LoadThresholdKind): boolean | null {
  return report.thresholds.find((t) => t.kind === kind)?.passed ?? null;
}

/** Géométrie des courbes « Pendant la charge » : un tracé dans un cadre `width` × `height`. */
export type Chart = {
  p95: string;
  throughput: string;
  /** Ordonnée de la ligne du seuil de 95e centile ; `null` sans seuil. */
  threshold: number | null;
  maxMs: number;
  maxRate: number;
};

function points(
  series: LoadSecond[],
  value: (s: LoadSecond) => number,
  max: number,
  width: number,
  height: number,
): string {
  if (series.length === 0) return "";
  const step = series.length > 1 ? width / (series.length - 1) : 0;
  return series
    .map((s, i) => {
      const x = series.length > 1 ? i * step : width / 2;
      const y = height - (Math.min(value(s), max) / max) * height;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(" ");
}

export function chart(report: LoadReport, width: number, height: number): Chart {
  const limit = report.settings.thresholds.p95Ms;
  const peakMs = Math.max(0, ...report.series.map((s) => s.p95Ms));
  // Le seuil reste visible, avec de la marge au-dessus de la plus haute valeur.
  const maxMs = Math.max(1, Math.ceil(Math.max(peakMs, limit ?? 0) * 1.2));
  const maxRate = Math.max(
    1,
    Math.ceil(Math.max(0, ...report.series.map((s) => s.requests)) * 1.2),
  );
  return {
    p95: points(report.series, (s) => s.p95Ms, maxMs, width, height),
    throughput: points(report.series, (s) => s.requests, maxRate, width, height),
    threshold: limit === null ? null : height - (limit / maxMs) * height,
    maxMs,
    maxRate,
  };
}
