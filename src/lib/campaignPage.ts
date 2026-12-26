/**
 * Page d'une campagne en liste et détail (docs/plan-recette-courte.md, RE4 à RE7 ; 6.3-c à 6.3-c ter,
 * 6.3-f, 4.6-c) : lignes, titres, cartes et détail d'un test, purs. Le cœur calcule les exécutions,
 * l'évolution de chaque test et la cause de ses échecs.
 */
import { evolutionLabel, evolutionTone, outcomeMark, stampLabel } from "@/lib/campaigns";
import { durationText } from "@/lib/dashboard";
import type {
  CampaignView,
  EvolutionRow,
  ExecutionSummary,
  FailureRow,
  HistoryPoint,
  ManualRun,
  RunItemStatus,
  RunView,
  TestFailure,
  TestOutcome,
} from "@/types/ipc";

// --- Ce que montre le détail --------------------------------------------------------------------

/** La suite des exécutions : première ligne de la liste. */
export const EXECUTIONS = "executions";
/** « Modifier » : les tests joués sur l'environnement montré. */
export const PLAYED = "played";
/** Le test `path`. */
export const testItem = (path: string): string => `test:${path}`;

// --- Lignes de la liste -------------------------------------------------------------------------

export type RowTone = "success" | "danger" | "muted" | "running";

/** Un résultat, en signe et en mots : jamais la couleur seule. */
export interface RowMark {
  mark: string;
  text: string;
  tone: RowTone;
}

/** Ceux en échec d'abord, puis les corrigés et ceux qui restent à jouer ; les stables se replient. */
type RowGroup = "failing" | "fixed" | "never" | "stable";
const GROUPS: readonly RowGroup[] = ["failing", "fixed", "never", "stable"];

export interface CampaignRow {
  id: string;
  path: string;
  name: string;
  /** Version métier du test, si elle n'est pas celle de la campagne. */
  version: string | null;
  /** Ses derniers résultats, le plus récent au bout ; les mêmes exécutions pour toutes les lignes. */
  marks: (RowMark & { number: number })[];
  /** « Régression à E3 », « En cours… » ; vide tant que le test attend son tour. */
  line: string;
  tone: RowTone;
  group: RowGroup;
}

/** Autant de résultats qu'une ligne en montre sans se serrer. */
const COLUMNS = 3;

const count = (n: number, one: string, several = `${one}s`): string =>
  `${String(n)} ${n > 1 ? several : one}`;

function outcomeCell(outcome: TestOutcome | null): RowMark {
  const tone = outcome === "passed" ? "success" : outcome === "failed" ? "danger" : "muted";
  return { ...outcomeMark(outcome), tone };
}

function groupOf({ evolution }: EvolutionRow): RowGroup {
  switch (evolution.kind) {
    case "stable":
    case "fixed":
      return evolution.kind;
    case "notRun":
      return "never";
    default:
      return "failing";
  }
}

/** Lignes de la campagne telle qu'elle est écrite, dans l'ordre de la liste. */
export function campaignRows(view: Pick<CampaignView, "executions" | "rows">): CampaignRow[] {
  const from = Math.max(0, view.executions.length - COLUMNS);
  const rows = view.rows.map((row): CampaignRow => ({
    id: testItem(row.path),
    path: row.path,
    name: row.name,
    version: row.version,
    marks: view.executions.slice(from).map(({ number }, i) => ({
      number,
      ...outcomeCell(row.results[from + i] ?? null),
    })),
    line: evolutionLabel(row.evolution),
    tone: evolutionTone(row.evolution),
    group: groupOf(row),
  }));
  return GROUPS.flatMap((group) => rows.filter((row) => row.group === group));
}

/** Test montré tant qu'aucun n'est choisi : le premier en échec. */
export function firstFailing(rows: readonly CampaignRow[]): string | null {
  return rows.find((row) => row.tone === "danger")?.id ?? null;
}

/** « + 5 tests stables, toujours réussis » ; vide quand rien ne se replie. */
export function stableLine(rows: readonly CampaignRow[], unfolded: boolean): string {
  const n = rows.filter((row) => row.group === "stable").length;
  if (n === 0 || n === rows.length) return "";
  const s = n > 1 ? "s" : "";
  if (unfolded) return `Masquer ${n > 1 ? "les tests stables" : "le test stable"}`;
  return `+ ${String(n)} test${s} stable${s}, toujours réussi${s}`;
}

// --- Exécution en cours (6.3-f, 4.6-c) ----------------------------------------------------------

/** Où en est un test de l'exécution en cours. */
type LiveStatus = "passed" | "failed" | "running" | "waiting" | "pending" | "skipped";

/** Étape manuelle qui attend sa réponse : sa ligne dans le run, et ce qu'elle demande. */
export interface WaitingStep {
  index: number;
  manual: ManualRun;
}

export interface LiveRow extends CampaignRow {
  now: LiveStatus;
  /** Son dernier résultat avant cette exécution. */
  before: TestOutcome | null;
  /** Pourquoi il vient d'échouer. */
  failure: TestFailure | null;
  waiting: WaitingStep | null;
}

/** L'exécution lancée depuis la page, tant que le cœur ne l'a pas écrite. */
export interface LiveCampaign {
  runId: string;
  environment: string;
  number: number;
  /** Celle d'avant, sur le même environnement. */
  previous: number | null;
  finished: boolean;
  rows: LiveRow[];
}

const LIVE_MARKS: Record<LiveStatus, RowMark> = {
  passed: { mark: "✓", text: "réussi", tone: "success" },
  failed: { mark: "✕", text: "en échec", tone: "danger" },
  running: { mark: "◐", text: "en cours", tone: "running" },
  waiting: { mark: "◐", text: "en attente de votre réponse", tone: "running" },
  pending: { mark: "○", text: "à jouer", tone: "muted" },
  skipped: { mark: "○", text: "pas joué", tone: "muted" },
};

function liveStatus(status: RunItemStatus | undefined): LiveStatus {
  switch (status) {
    case "passed":
    case "running":
      return status;
    case "failed":
    case "error":
      return "failed";
    case "cancelled":
    case "skipped":
      return "skipped";
    default:
      return "pending";
  }
}

function lineNow(now: LiveStatus, before: TestOutcome | null): string {
  switch (now) {
    case "passed":
      return before === "failed" ? "Corrigé" : "Stable";
    case "failed":
      if (before === "passed") return "Régression";
      return before === "failed" ? "Toujours en échec" : "En échec";
    case "running":
      return "En cours…";
    case "waiting":
      return "En attente de votre réponse";
    default:
      return "";
  }
}

/** Un test sans résultat connu. */
const unplayed = ({ path, name, version }: CampaignView["tests"][number]): EvolutionRow => ({
  path,
  name,
  version,
  results: [],
  evolution: { kind: "notRun" },
  covers: [],
  history: [],
  failure: null,
});

/**
 * L'exécution en cours, comparée à la précédente. Les lignes gardent la place qu'elles avaient au
 * lancement : `view` peut déjà contenir l'exécution, écrite un instant avant que son run ne se dise
 * fini. Elle peut aussi montrer un autre environnement, où tous ses tests ne sont pas : ils comptent
 * quand même.
 */
export function liveCampaign(
  view: Pick<CampaignView, "executions" | "rows" | "tests">,
  run: Pick<RunView, "id" | "finished" | "items" | "tests">,
  launched: { environment: string; previous: number | null },
): LiveCampaign {
  const number = (launched.previous ?? 0) + 1;
  const executions = view.executions.filter((e) => e.number < number);
  const played = new Map(
    view.tests.filter((t) => !t.excluded.includes(launched.environment)).map((t) => [t.path, t]),
  );
  const known = view.rows.filter((row) => played.has(row.path));
  for (const { path } of known) played.delete(path);
  const rows = campaignRows({
    executions,
    rows: [...known, ...[...played.values()].map(unplayed)],
  });
  return {
    runId: run.id,
    environment: launched.environment,
    number,
    previous: launched.previous,
    finished: run.finished,
    rows: rows.map((row): LiveRow => {
      const results = view.rows.find((r) => r.path === row.path)?.results ?? [];
      const before =
        results
          .slice(0, executions.length)
          .filter((result) => result === "passed" || result === "failed")
          .at(-1) ?? null;
      const test = run.tests.find((t) => t.path === row.path);
      const index = run.items.findIndex((i) => i.test === row.path && i.manual?.waiting === true);
      const manual = run.items[index]?.manual;
      const now = manual ? "waiting" : liveStatus(test?.status);
      const line = lineNow(now, before);
      return {
        ...row,
        marks: [...row.marks.slice(1 - COLUMNS), { number, ...LIVE_MARKS[now] }],
        line,
        tone: line === "Stable" ? "muted" : LIVE_MARKS[now].tone,
        now,
        before,
        failure: test?.failure ?? null,
        waiting: manual ? { index, manual } : null,
      };
    }),
  };
}

export interface LiveCounts {
  passed: number;
  failed: number;
  waiting: number;
  done: number;
}

export function liveCounts({ rows }: LiveCampaign): LiveCounts {
  const having = (now: LiveStatus): number => rows.filter((row) => row.now === now).length;
  const passed = having("passed");
  const failed = having("failed");
  return { passed, failed, waiting: having("waiting"), done: passed + failed };
}

// --- Première ligne de la liste -----------------------------------------------------------------

export interface ExecutionsHead {
  mark: string;
  title: string;
  line: string;
}

/** « 3 exécutions », « dernière le 06/11 à 10:05 ». */
export function executionsHead(executions: readonly ExecutionSummary[]): ExecutionsHead {
  const last = executions.at(-1);
  if (!last) return { mark: "", title: "Aucune exécution", line: "" };
  const stopped = last.cancelled ? ", arrêtée" : "";
  const day = `le ${stampLabel(last.started).replace(" · ", " à ")}${stopped}`;
  return executions.length > 1
    ? { mark: "", title: count(executions.length, "exécution"), line: `dernière ${day}` }
    : { mark: "", title: "1 exécution", line: day };
}

/** « Exécution 4 », « 4 sur 10 · 1 en échec · 1 en attente ». */
export function liveHead(live: LiveCampaign): ExecutionsHead {
  const { done, failed, waiting } = liveCounts(live);
  const parts = [`${String(done)} sur ${String(live.rows.length)}`];
  if (failed > 0) parts.push(`${String(failed)} en échec`);
  if (waiting > 0) parts.push(`${String(waiting)} en attente`);
  return { mark: "◐", title: `Exécution ${String(live.number)}`, line: parts.join(" · ") };
}

// --- Suite des exécutions (6.3-c bis, 6.3-f) ----------------------------------------------------

/** Une catégorie de tests : combien, puis lesquels. */
export interface OverviewCard {
  title: string;
  text: string;
  tone: RowTone;
}

/** Trois noms, puis « et 4 autres ». */
function names(all: readonly string[]): string {
  const left = all.length - 3;
  const shown = all.slice(0, 3).join(", ");
  return left > 0 ? `${shown} et ${count(left, "autre")}` : shown;
}

/** Une catégorie sans test se tait. */
function card(n: number, one: string, several: string, text: string, tone: RowTone) {
  return n === 0 ? [] : [{ title: count(n, one, several), text, tone }];
}

/** Où en sont les tests après la dernière exécution. */
export function overviewCards(rows: readonly EvolutionRow[]): OverviewCard[] {
  const failing = rows.filter((row) => groupOf(row) === "failing");
  const fixed = rows.flatMap(({ name, evolution }) =>
    evolution.kind === "fixed" ? [`${name} à E${String(evolution.since)}`] : [],
  );
  const stable = rows.filter((row) => groupOf(row) === "stable").length;
  const never = rows.filter((row) => groupOf(row) === "never");
  const steady = stable > 1 ? "toujours réussis" : "toujours réussi";
  return [
    ...card(failing.length, "en échec", "en échec", names(failing.map((r) => r.name)), "danger"),
    ...card(fixed.length, "corrigé", "corrigés", names(fixed), "success"),
    ...card(stable, "stable", "stables", steady, "muted"),
    ...card(
      never.length,
      "pas encore joué",
      "pas encore joués",
      names(never.map((r) => r.name)),
      "muted",
    ),
  ];
}

/** Où en sont les tests pendant l'exécution. */
export function liveCards(live: LiveCampaign): OverviewCard[] {
  const { passed, failed, done } = liveCounts(live);
  const having = (now: LiveStatus): LiveRow[] => live.rows.filter((row) => row.now === now);
  const fixed = having("passed").filter((row) => row.before === "failed").length;
  const since = `corrigé${fixed > 1 ? "s" : ""} depuis E${String(live.previous)}`;
  const failing = having("failed").map((row) =>
    row.before === "passed" ? `${row.name} (régression)` : row.name,
  );
  const running = having("running").map((row) => row.name);
  const waiting = having("waiting").map((row) => row.name);
  const left = [
    ...(running.length > 0 ? [`${names(running)} en cours`] : []),
    ...(waiting.length > 0
      ? [`${names(waiting)} attend${waiting.length > 1 ? "ent" : ""} votre réponse`]
      : []),
  ];
  return [
    ...card(
      passed,
      "réussi",
      "réussis",
      fixed > 0 ? `dont ${String(fixed)} ${since}` : "",
      "success",
    ),
    ...card(failed, "en échec", "en échec", names(failing), "danger"),
    ...card(live.rows.length - done, "à jouer", "à jouer", left.join(" · "), "muted"),
  ];
}

// --- Tests joués (6.3-c ter) --------------------------------------------------------------------

/** « 9 tests · 1 exclu » sur l'environnement montré. */
export function playedLine(view: Pick<CampaignView, "tests" | "environment">): string {
  const excluded = view.tests.filter((t) => t.excluded.includes(view.environment)).length;
  const played = count(view.tests.length - excluded, "test");
  return excluded > 0 ? `${played} · ${count(excluded, "exclu")}` : played;
}

// --- Détail d'un test (6.3-c, 6.7-d) ------------------------------------------------------------

/** Un passage d'un test. */
export interface HistoryLine extends RowMark {
  number: number;
  /** « 06/11 · 10:05 », ou « en cours ». */
  date: string;
  cause: string;
  duration: string;
}

/** Passages d'un test, le plus récent d'abord. */
export function historyLines(history: readonly HistoryPoint[]): HistoryLine[] {
  return history.map((point) => ({
    number: point.number,
    ...outcomeCell(point.outcome),
    date: stampLabel(point.started),
    cause: point.cause ?? "",
    duration: point.durationMs === null ? "" : durationText(point.durationMs),
  }));
}

export interface TestPane {
  path: string;
  name: string;
  version: string | null;
  /** « ✕ », « Régression à E3 ». */
  state: Pick<RowMark, "mark" | "text" | "tone">;
  cause: TestFailure | null;
  /** L'échec écrit par le cœur : catégorie, endpoint, anomalie. */
  failure: FailureRow | null;
  covers: string[];
  history: HistoryLine[];
  waiting: WaitingStep | null;
}

/** « Étape 4 · Vérifier le SMS de confirmation ». */
export function stepLabel(number: number | null, name: string | null): string {
  return [number === null ? "" : `Étape ${String(number)}`, name ?? ""].filter(Boolean).join(" · ");
}

const capital = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);

/** Ce que le détail dit du test `path` ; pendant une exécution, où il en est dans celle-ci. */
export function testPane(
  view: Pick<CampaignView, "rows">,
  live: LiveCampaign | null,
  path: string,
): TestPane | null {
  const written = view.rows.find((row) => row.path === path);
  if (!written) return null;
  const { name, version, covers, evolution, failure } = written;
  const history = historyLines(written.history);
  const now = live?.rows.find((row) => row.path === path);
  if (!live || !now) {
    const tone = evolutionTone(evolution);
    const mark = evolution.kind === "notRun" ? "○" : tone === "danger" ? "✕" : "✓";
    const state = { mark, text: evolutionLabel(evolution), tone };
    return { path, name, version, state, cause: failure, failure, covers, history, waiting: null };
  }
  const { mark, text } = LIVE_MARKS[now.now];
  const step = now.waiting ? stepLabel(now.waiting.manual.step, now.waiting.manual.name) : "";
  const cause = now.now === "failed" ? now.failure : null;
  const started = now.now !== "pending" && now.now !== "skipped";
  const current: HistoryLine = {
    number: live.number,
    ...LIVE_MARKS[now.now],
    date: "en cours",
    cause: cause?.cause ?? "",
    duration: "",
  };
  return {
    path,
    name,
    version,
    state: { mark, text: step || now.line || capital(text), tone: now.tone },
    cause,
    failure: null,
    covers,
    history: [
      ...(started ? [current] : []),
      ...history.filter((passage) => passage.number < live.number),
    ],
    waiting: now.waiting,
  };
}
