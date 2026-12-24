/**
 * Affichage des anomalies (docs/plan-v7.md, lot E1, 6.4-a à 6.4-e) : libellés, filtres du
 * tableau, âge et dates. Les règles (cycle, clôture par rejeu) sont dans le cœur.
 */
import type { StateTone } from "@/components/ui/stateTag";
import type {
  AnomalyCause,
  AnomalyResolutionKind,
  AnomalySeverity,
  AnomalyStatus,
  AnomalySummary,
} from "@/types/ipc";

export const STATUS_LABELS: Record<AnomalyStatus, string> = {
  created: "Créée",
  acknowledged: "Prise en compte",
  inProgress: "En correction",
  toVerify: "Corrigée · à vérifier",
  closed: "Clôturée",
  rejected: "Rejetée",
};

/** Teinte d'un statut : à traiter, en main, acquis ; « Rejetée » n'attend plus rien. */
export const STATUS_TONES: Record<AnomalyStatus, StateTone> = {
  created: "ko",
  acknowledged: "ko",
  inProgress: "current",
  toVerify: "current",
  closed: "ok",
  rejected: "neutral",
};

/** Le cycle, dans l'ordre (6.4-c) ; « Rejetée » en sort. */
export const CYCLE: AnomalyStatus[] = [
  "created",
  "acknowledged",
  "inProgress",
  "toVerify",
  "closed",
];

export const SEVERITY_LABELS: Record<AnomalySeverity, string> = {
  blocking: "Bloquante",
  major: "Majeure",
  minor: "Mineure",
};

export const CAUSE_LABELS: Record<AnomalyCause, string> = {
  code: "Défaut de code",
  specification: "Spécification",
  data: "Données",
  environment: "Environnement",
  other: "Autre",
};

export const RESOLUTION_LABELS: Record<AnomalyResolutionKind, string> = {
  fixed: "Corrigée",
  workaround: "Contournée",
};

export const ATTACHMENT_LABELS: Record<string, string> = {
  "requete-envoyee.txt": "requête envoyée",
  "reponse-complete.txt": "réponse complète",
  "chronologie.txt": "chronologie",
  "test.yml": "test (YAML)",
};

export function attachmentLabel(name: string): string {
  return ATTACHMENT_LABELS[name] ?? name;
}

export const isOpen = (status: AnomalyStatus): boolean =>
  status !== "closed" && status !== "rejected";

/** Statuts que « Changer le statut ▾ » propose : jamais « Clôturée » (rejeu, R7). */
export function nextStatuses(status: AnomalyStatus): AnomalyStatus[] {
  if (!isOpen(status)) return ["inProgress"];
  return (["acknowledged", "inProgress", "toVerify", "rejected"] as AnomalyStatus[]).filter(
    (s) => s !== status,
  );
}

/** Filtres du tableau (6.4-b). */
export type AnomalyFilter = "open" | "created" | "inProgress" | "toVerify" | "closed" | "all";

export const FILTERS: { id: AnomalyFilter; label: string }[] = [
  { id: "open", label: "Ouvertes" },
  { id: "created", label: "Créées" },
  { id: "inProgress", label: "En correction" },
  { id: "toVerify", label: "À vérifier" },
  { id: "closed", label: "Clôturées" },
  { id: "all", label: "Toutes" },
];

export function matches(a: AnomalySummary, filter: AnomalyFilter): boolean {
  switch (filter) {
    case "open":
      return isOpen(a.status);
    case "created":
      return a.status === "created" || a.status === "acknowledged";
    case "inProgress":
      return a.status === "inProgress";
    case "toVerify":
      return a.status === "toVerify";
    case "closed":
      return !isOpen(a.status);
    case "all":
      return true;
  }
}

/** Anomalies d'une version et d'un environnement (nuls : toutes). */
export function scoped(
  list: AnomalySummary[],
  version: string | null,
  environment: string | null,
): AnomalySummary[] {
  return list.filter(
    (a) =>
      (version === null || a.version === version) &&
      (environment === null || a.environment === environment),
  );
}

function parse(stamp: string): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?/.exec(stamp);
  if (!m) return null;
  return Date.UTC(
    Number(m[1]),
    Number(m[2]) - 1,
    Number(m[3]),
    Number(m[4]),
    Number(m[5]),
    Number(m[6] ?? "0"),
  );
}

const two = (n: number): string => String(n).padStart(2, "0");

/** « 06/11 10:05 » à l'heure du poste. */
export function shortDate(stamp: string): string {
  const t = parse(stamp);
  if (t === null) return stamp;
  const d = new Date(t);
  return `${two(d.getDate())}/${two(d.getMonth() + 1)} ${two(d.getHours())}:${two(d.getMinutes())}`;
}

/** « 06/11/2026 à 10:05:12 » à l'heure du poste. */
export function longDate(stamp: string): string {
  const t = parse(stamp);
  if (t === null) return stamp;
  const d = new Date(t);
  const time = `${two(d.getHours())}:${two(d.getMinutes())}`;
  const seconds = stamp.length > 16 ? `:${two(d.getSeconds())}` : "";
  return `${two(d.getDate())}/${two(d.getMonth() + 1)}/${String(d.getFullYear())} à ${time}${seconds}`;
}

/** Âge depuis la création : « 12 min », « 2 h », « 4 j ». */
export function age(createdAt: string, now: number = Date.now()): string {
  const t = parse(createdAt);
  if (t === null) return "";
  const minutes = Math.max(0, Math.floor((now - t) / 60_000));
  if (minutes < 60) return `${String(minutes)} min`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${String(hours)} h`;
  return `${String(Math.floor(hours / 24))} j`;
}

/** « 4 ouvertes · 3 clôturées », « 0 ouverte ». */
export function openClosed(open: number, closed: number): string {
  const o = `${String(open)} ${open > 1 ? "ouvertes" : "ouverte"}`;
  if (closed === 0) return o;
  return `${o} · ${String(closed)} ${closed > 1 ? "clôturées" : "clôturée"}`;
}
