/**
 * Statuts du faux cœur : celui de chaque requête, et le résultat de chaque test sous le chemin de son
 * dossier (docs/plan-accueil-du-projet.md, R1). Mêmes règles que `StatusBook` du cœur, testées côté
 * Rust (`statuses.rs`).
 */
import type { RequestStatuses, RunItem, StatusFailure, TestEnd } from "@/types/ipc";

/** Ce que le faux cœur retient. */
export interface FakeStatuses {
  /** Dernière exécution de chaque requête. */
  statuses: RequestStatuses;
  /** Fin des tests que le statut de leurs requêtes ne dit pas. */
  testEnds: RequestStatuses;
}

/** Statuts des requêtes d'un même dossier. */
interface Played {
  at: number;
  failedAt: number | null;
}

/** Requêtes jouées de chaque dossier, sans celles de ses sous-dossiers. */
function playedByFolder(statuses: RequestStatuses): Map<string, Played> {
  const folders = new Map<string, Played>();
  for (const [path, status] of Object.entries(statuses)) {
    const slash = path.lastIndexOf("/");
    if (slash < 0) continue;
    const played = folders.get(path.slice(0, slash)) ?? { at: 0, failedAt: null };
    played.at = Math.max(played.at, status.at);
    if (!status.passed) played.failedAt = Math.max(played.failedAt ?? 0, status.at);
    folders.set(path.slice(0, slash), played);
  }
  return folders;
}

/** Statuts à montrer (`StatusBook::published`) : la fin gardée d'un test l'emporte, sauf sur un échec plus récent. */
export function publishedStatuses(book: FakeStatuses): RequestStatuses {
  const found: RequestStatuses = { ...book.testEnds, ...book.statuses };
  for (const [folder, { at, failedAt }] of playedByFolder(book.statuses)) {
    const end = book.testEnds[folder];
    if (end && !end.passed) found[folder] = end;
    else if (end && (failedAt ?? 0) <= end.at) found[folder] = { ...end, at: Math.max(end.at, at) };
    else found[folder] = { passed: failedAt === null, at: failedAt ?? at };
  }
  return JSON.parse(JSON.stringify(found)) as RequestStatuses;
}

/** Fin d'un test (`StatusBook::record_test`) : gardée si ses requêtes ne la disent pas. */
function recordTest(
  book: FakeStatuses,
  test: string,
  passed: boolean,
  failure: StatusFailure | null,
  at: number,
): void {
  const played = playedByFolder(book.statuses).get(test);
  const told = passed ? played?.failedAt === null : failure === null;
  book.testEnds = Object.fromEntries(Object.entries(book.testEnds).filter(([t]) => t !== test));
  if (!told) book.testEnds[test] = { passed, at, ...(failure ? { failure } : {}) };
}

/** Fin de chaque test d'un run dont toutes les étapes sont jouées (`Workbench::end_test`). */
export function recordTestEnds(
  book: FakeStatuses,
  items: RunItem[],
  ends: TestEnd[],
  at: number,
): void {
  for (const test of new Set(items.map((item) => item.test))) {
    if (test === null) continue;
    const lines = items.filter((item) => item.test === test);
    if (lines.some((line) => line.status === "running" || line.status === "pending")) continue;
    const end = ends.find((e) => e.test === test);
    const failed = lines.find((line) =>
      end ? line.stepId === end.failedStep : line.status === "failed" || line.status === "error",
    );
    const passed = end?.passed ?? failed === undefined;
    // Le statut d'une requête dit déjà son échec.
    const failure =
      passed || failed?.kind === "request"
        ? null
        : { step: failed?.stepId ?? null, reason: failed?.error ?? end?.reason ?? null };
    recordTest(book, test, passed, failure, at);
  }
}

/** L'échec de l'étape `test#étape` est ignoré : le test se lit de nouveau sur ses requêtes. */
export function ignoreFailure(book: FakeStatuses, path: string): void {
  const [test = "", step] = path.split("#");
  if (book.testEnds[test]?.failure?.step !== step) return;
  book.testEnds = Object.fromEntries(Object.entries(book.testEnds).filter(([t]) => t !== test));
}
