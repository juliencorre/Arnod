/**
 * Faux cœur des tests de charge (V9 lot D, 5.4-a et 5.4-b) : les étapes d'un test sont ses
 * requêtes ; une charge lancée répond « en cours », puis sa fin arrive par `arnod://charge`
 * avec les chiffres de la maquette (48 req/s, médiane 142 ms, 95e centile 610 ms au-delà du
 * seuil à partir de 45 utilisateurs). Un environnement protégé refuse sans confirmation (R5).
 */
import type {
  CommandError,
  LoadPlan,
  LoadReport,
  LoadSecond,
  LoadSettings,
  LoadThresholdResult,
} from "@/types/ipc";

import type { FakeWorkbench } from "./fakeWorkbench";

export interface FakeLoad {
  /** Charges gardées par projet et test, la plus récente en tête. */
  reports: Map<string, LoadReport[]>;
  /** Charge en cours, par identifiant. */
  running: Map<string, LoadReport>;
  /** Dernier export demandé (format). */
  exported: string | null;
  /** Faux : la fin n'arrive que par `finish` (tests de l'avancement). */
  manual: boolean;
}

export function createFakeLoad(): FakeLoad {
  return { reports: new Map(), running: new Map(), exported: null, manual: false };
}

export const DEFAULT_SETTINGS: LoadSettings = {
  profile: { users: 50, rampSecs: 30, durationSecs: 120, pauseMs: 1000 },
  thresholds: { p95Ms: 500, errorsPct: 1, throughput: 40 },
};

const fail = (kind: CommandError["kind"], message: string): never => {
  throw { kind, message } satisfies CommandError;
};

const key = (project: string, test: string): string => `${project}::${test}`;

function steps(wb: FakeWorkbench, test: string): string[] {
  const prefix = `${test}/`;
  return [...wb.requests]
    .filter(([path]) => path.startsWith(prefix) && !path.slice(prefix.length).includes("/"))
    .sort(([, a], [, b]) => (a.seq ?? 0) - (b.seq ?? 0))
    .map(([, r]) => r.name);
}

function plan(
  fl: FakeLoad,
  wb: FakeWorkbench,
  project: string,
  test: string,
  env: string,
): LoadPlan {
  const names = steps(wb, test);
  const last = fl.reports.get(key(project, test))?.[0];
  const running = [...fl.running.values()].find((r) => r.project === project && r.test === test);
  return {
    test,
    title: test.split("/").at(-1) ?? test,
    environment: env,
    protected: wb.envs.find((e) => e.name === env)?.protected === true,
    steps: names,
    settings: last?.settings ?? DEFAULT_SETTINGS,
    ...(names.length === 0 ? { refused: "Une charge se règle sur un test et ses étapes." } : {}),
    ...(last ? { last } : {}),
    ...(running ? { running } : {}),
  };
}

/** Les chiffres de la maquette, pour les réglages donnés. */
export function finished(base: LoadReport, state: "finished" | "stopped" = "finished"): LoadReport {
  const { profile, thresholds } = base.settings;
  const seconds =
    state === "stopped" ? Math.max(1, Math.round(profile.durationSecs / 3)) : profile.durationSecs;
  const series: LoadSecond[] = Array.from({ length: seconds }, (_, i) => {
    const t = i + 1;
    const users = Math.min(
      profile.users,
      profile.rampSecs === 0 ? profile.users : Math.ceil((t * profile.users) / profile.rampSecs),
    );
    return {
      t,
      requests: Math.min(52, Math.round(users * 1.05)),
      errors: t % 25 === 0 ? 1 : 0,
      p95Ms: users >= 45 ? 600 + (t % 7) * 5 : 180 + users * 6,
      users,
    };
  });
  const p95 = 610;
  const errors = 0.4;
  const throughput = 48;
  const results: LoadThresholdResult[] = [];
  if (thresholds.p95Ms !== null)
    results.push({
      kind: "p95",
      limit: thresholds.p95Ms,
      actual: p95,
      passed: p95 <= thresholds.p95Ms,
    });
  if (thresholds.errorsPct !== null)
    results.push({
      kind: "errors",
      limit: thresholds.errorsPct,
      actual: errors,
      passed: errors <= thresholds.errorsPct,
    });
  if (thresholds.throughput !== null)
    results.push({
      kind: "throughput",
      limit: thresholds.throughput,
      actual: throughput,
      passed: throughput >= thresholds.throughput,
    });
  const breached = results.find((r) => !r.passed);
  const breach =
    breached?.kind === "p95"
      ? `95e centile à ${String(p95)} ms pour ${String(breached.limit)} ms au plus, à partir de 45 utilisateurs.`
      : breached?.kind === "errors"
        ? `0,4 % d'erreurs pour ${String(breached.limit).replace(".", ",")} % au plus.`
        : breached
          ? `Débit de 48 req/s pour ${String(breached.limit)} req/s au moins.`
          : undefined;
  const names = base.steps.map((s) => s.name);
  return {
    ...base,
    state,
    elapsedMs: seconds * 1000,
    requests: throughput * seconds,
    throughput,
    medianMs: 142,
    p95Ms: p95,
    p99Ms: 1900,
    errorsPct: errors,
    thresholds: results,
    passed: breached === undefined,
    ...(breach ? { breach } : {}),
    series,
    steps: names.map((name, i) => ({
      name,
      count: (throughput * seconds) / Math.max(1, names.length),
      medianMs: i === 0 ? 180 : 96,
      p95Ms: i === 0 ? 720 : 410,
      errorsPct: i === 0 ? 0.6 : 0.2,
    })),
  };
}

function keep(fl: FakeLoad, report: LoadReport): void {
  const k = key(report.project, report.test);
  fl.reports.set(k, [report, ...(fl.reports.get(k) ?? [])].slice(0, 20));
}

/** Fin d'une charge en cours (« Arrêter » ou fin de la durée) ; rend la charge finie. */
export function finish(
  fl: FakeLoad,
  id: string,
  emit: (event: string, payload: unknown) => void,
  state: "finished" | "stopped" = "finished",
): LoadReport | null {
  const running = fl.running.get(id);
  if (!running) return null;
  fl.running.delete(id);
  const done = finished(running, state);
  keep(fl, done);
  emit("arnod://charge", done);
  return done;
}

let counter = 0;

export function handleLoad(
  fl: FakeLoad,
  wb: FakeWorkbench,
  cmd: string,
  args: Record<string, unknown>,
  emit: (event: string, payload: unknown) => void,
): unknown {
  switch (cmd) {
    case "load_plan":
      return plan(fl, wb, args.project as string, args.test as string, args.environment as string);
    case "load_start": {
      const project = args.project as string;
      const test = args.test as string;
      const env = args.environment as string;
      const settings = args.settings as LoadSettings;
      if (wb.envs.find((e) => e.name === env)?.protected === true && args.confirmed !== true)
        fail(
          "protectedEnvironment",
          `L'environnement « ${env} » est protégé : confirmez pour y lancer une charge.`,
        );
      const names = steps(wb, test);
      if (names.length === 0)
        fail("invalidRequest", "Une charge se règle sur un test et ses étapes.");
      counter += 1;
      const report: LoadReport = {
        id: `charge-${String(counter)}`,
        project,
        test,
        title: test.split("/").at(-1) ?? test,
        environment: env,
        settings,
        state: "running",
        startedAt: Date.UTC(2026, 11, 9, 14, 0, 0),
        elapsedMs: 0,
        requests: 0,
        throughput: 0,
        medianMs: 0,
        p95Ms: 0,
        p99Ms: 0,
        errorsPct: 0,
        thresholds: [],
        passed: true,
        series: [],
        steps: names.map((name) => ({ name, count: 0, medianMs: 0, p95Ms: 0, errorsPct: 0 })),
      };
      fl.running.set(report.id, report);
      if (!fl.manual)
        setTimeout(() => {
          finish(fl, report.id, emit);
        }, 0);
      return report;
    }
    case "load_stop":
      return finish(fl, args.id as string, emit, "stopped") !== null;
    case "load_export":
      fl.exported = args.format as string;
      return `charge.${String(args.format)}`;
    default:
      return undefined;
  }
}
