/**
 * Faux cœur des critères de sortie, décisions et PV (V8 lot A, docs/plan-v8.md), en mémoire.
 * Les règles sont testées côté Rust (`core/src/recette/criteria.rs`, `decision_tests.rs`) : il
 * reproduit la forme des réponses du cœur (`recette::decision`) et ses refus principaux.
 */
import type {
  CommandError,
  Coverage,
  CriteriaSettings,
  DecisionDraft,
  DecisionKind,
  DecisionRecord,
  ExitCriteriaModel,
  ExitCriterion,
  ExitCriterionResult,
  ExitExecution,
  ExitView,
  Reserve,
} from "@/types/ipc";

import type { FakeAnomalies } from "./fakeAnomalies";
import { campaignRuns, versionInfo, type FakeCampaigns } from "./fakeCampaigns";
import type { FakeRecette } from "./fakeRecette";
import type { FakeWorkbench } from "./fakeWorkbench";

interface ValidationExit {
  environment: string | null;
  criteria: ExitCriterion[] | null;
  decisions: DecisionRecord[];
}

export interface FakeDecisions {
  models: Record<string, ExitCriteriaModel>;
  validations: Record<string, ValidationExit>;
  /** Horodatage des décisions (`AAAA-MM-JJTHH:MM`). */
  now: string;
  by: string;
  /** Fichier choisi par « Rattacher le PV signé… » (`null` : sélecteur fermé). */
  picked: string | null;
  /** Dernier PV « enregistré sous » ou « ouvert ». */
  saved?: string;
  opened?: string;
}

export function createFakeDecisions(): FakeDecisions {
  return {
    models: {},
    validations: {},
    now: "2026-11-07T14:52",
    by: "Julien",
    picked: "PV-recette-Boutique-v3-signé.pdf",
  };
}

const fail = (kind: CommandError["kind"], message: string): never => {
  throw { kind, message } satisfies CommandError;
};

export const DEFAULT_MODEL: ExitCriteriaModel = {
  criteria: [
    { kind: "passRate", threshold: 95 },
    { kind: "blocking", threshold: 0 },
    { kind: "major", threshold: 0 },
    { kind: "criticalUncovered", threshold: 0 },
    { kind: "executed", threshold: 100 },
  ],
  environment: null,
};

const LABELS: Record<ExitCriterion["kind"], string> = {
  passRate: "Réussite des tests",
  blocking: "Anomalies bloquantes ouvertes",
  major: "Anomalies majeures ouvertes",
  minor: "Anomalies mineures ouvertes",
  criticalUncovered: "Exigences critiques sans test",
  executed: "Tests prévus exécutés",
};

const SEVERITY = { blocking: "Bloquante", major: "Majeure", minor: "Mineure" } as const;

function modelOf(d: FakeDecisions, project: string): ExitCriteriaModel {
  return d.models[project] ?? structuredClone(DEFAULT_MODEL);
}

function check(criteria: ExitCriterion[]): void {
  criteria.forEach((c, i) => {
    if (criteria.slice(0, i).some((o) => o.kind === c.kind))
      fail("invalidRequest", `« ${LABELS[c.kind]} » est déjà un critère.`);
    if ((c.kind === "passRate" || c.kind === "executed") && c.threshold > 100)
      fail("invalidRequest", `« ${LABELS[c.kind]} » : un pourcentage va de 0 à 100.`);
  });
}

const percent = (part: number, total: number) =>
  total === 0 ? 0 : Math.floor((part * 200 + total) / (2 * total));

interface Ctx {
  d: FakeDecisions;
  campaigns: FakeCampaigns;
  anomalies: FakeAnomalies;
  recette: FakeRecette;
  wb: FakeWorkbench;
  coverage: (project: string, product: string, version: string) => Coverage;
}

function exitOf(ctx: Ctx, project: string, version: string): ExitView {
  const { d } = ctx;
  const runs = campaignRuns(ctx.campaigns, project, version);
  const state = (d.validations[`${project}::${version}`] ??= {
    environment: null,
    criteria: null,
    decisions: [],
  });
  const model = modelOf(d, project);
  const environments = ctx.wb.envs.map((e) => e.name);
  const latestEnv = runs
    .flatMap((r) => r.executions)
    .sort((a, b) => b.started.localeCompare(a.started))[0]?.environment;
  const environment =
    [state.environment, model.environment, latestEnv].find(
      (e): e is string => e !== null && e !== undefined && environments.includes(e),
    ) ??
    environments[0] ??
    null;
  let execution: ExitExecution | null = null;
  for (const { campaign, executions } of runs) {
    const planned = campaign.tests.filter(
      (t) => !(campaign.excluded[environment ?? ""] ?? []).includes(t),
    ).length;
    for (const e of executions) {
      if (e.environment !== environment || e.finished === "" || e.cancelled) continue;
      if (execution && execution.started >= e.started) continue;
      const played = e.tests.filter((t) => t.outcome !== "notRun").length;
      execution = {
        campaign: campaign.name,
        number: e.number,
        started: e.started,
        passed: e.tests.filter((t) => t.outcome === "passed").length,
        played,
        planned: Math.max(planned, e.tests.length),
      };
    }
  }
  const open = [...(ctx.anomalies.projects[project]?.values() ?? [])]
    .filter(
      (a) =>
        a.version === version &&
        a.environment === environment &&
        a.status !== "closed" &&
        a.status !== "rejected",
    )
    .sort((a, b) => b.id.localeCompare(a.id));
  const info = versionInfo(ctx.recette, project, version);
  const critical = info ? ctx.coverage(project, info.product.id, version).criticalUncovered : 0;
  const criteria = state.criteria ?? model.criteria;
  const results: ExitCriterionResult[] = criteria.map((c) => {
    const r: ExitCriterionResult = {
      kind: c.kind,
      threshold: c.threshold,
      adjusted: !model.criteria.some((m) => m.kind === c.kind && m.threshold === c.threshold),
      met: false,
      value: null,
      detail: "",
      anomalies: [],
    };
    if (c.kind === "passRate" && execution) {
      r.value = percent(execution.passed, execution.played);
      r.detail = `${String(execution.passed)} / ${String(execution.played)}`;
      r.met = execution.played > 0 && execution.passed * 100 >= c.threshold * execution.played;
    } else if (c.kind === "executed" && execution) {
      r.value = execution.planned === 0 ? 100 : percent(execution.played, execution.planned);
      r.detail = `${String(execution.played)} / ${String(execution.planned)}`;
      r.met = execution.played * 100 >= c.threshold * execution.planned;
    } else if (c.kind === "criticalUncovered") {
      r.value = critical;
      r.met = critical <= c.threshold;
    } else if (c.kind === "blocking" || c.kind === "major" || c.kind === "minor") {
      r.anomalies = open.filter((a) => a.severity === c.kind).map((a) => a.id);
      r.value = r.anomalies.length;
      r.met = r.value <= c.threshold;
    }
    return r;
  });
  const allowed: DecisionKind[] = results.every((r) => r.met)
    ? ["validated", "withReserves", "refused"]
    : ["withReserves", "refused"];
  const proposed: Reserve[] = [];
  for (const r of results.filter((x) => !x.met)) {
    if (r.kind === "blocking" || r.kind === "major" || r.kind === "minor") continue;
    const value =
      r.value === null
        ? null
        : r.kind === "passRate" || r.kind === "executed"
          ? `${String(r.value)} %`
          : String(r.value);
    proposed.push({
      text:
        value === null
          ? `${LABELS[r.kind]} : rien d'exécuté sur l'environnement de décision`
          : r.kind === "passRate" || r.kind === "executed"
            ? `${LABELS[r.kind]} : ${value} au lieu de ${String(r.threshold)} %`
            : `${LABELS[r.kind]} : ${value} au lieu de ${String(r.threshold)} au plus`,
      anomaly: null,
    });
  }
  const minorMissed = results.some((r) => r.kind === "minor" && !r.met);
  for (const a of open) {
    if (a.severity === "minor" && !minorMissed) continue;
    proposed.push({ text: `${a.id} · ${SEVERITY[a.severity]} · ${a.title}`, anomaly: a.id });
  }
  const statuses = new Map(
    [...(ctx.anomalies.projects[project]?.values() ?? [])].map((a) => [a.id, a.status]),
  );
  const last = state.decisions.at(-1);
  return {
    version,
    environment,
    environments,
    execution,
    results,
    adjusted: state.criteria !== null,
    model: structuredClone(model.criteria),
    allowed,
    proposed,
    decisions: structuredClone(state.decisions),
    reserves: (last?.reserves ?? []).map((r) => ({
      ...r,
      status: r.anomaly ? (statuses.get(r.anomaly) ?? null) : null,
    })),
    problems: [],
  };
}

function reference(product: string, version: string, n: number): string {
  const slug = (s: string) =>
    s
      .normalize("NFD")
      .replace(/[̀-ͯ]/g, "")
      .toUpperCase()
      .replace(/[^A-Z0-9]+/g, "-")
      .replace(/^-|-$/g, "");
  return `PV-${slug(product)}-${slug(version)}-${String(n).padStart(2, "0")}`;
}

const COMMANDS = new Set([
  "recette_criteria",
  "recette_criteria_save",
  "recette_exit",
  "recette_exit_set",
  "recette_decide",
  "recette_pv_save",
  "recette_pv_open",
  "recette_pv_attach",
]);

export function handleDecisions(ctx: Ctx, cmd: string, args: Record<string, unknown>): unknown {
  if (!COMMANDS.has(cmd)) return undefined;
  const { d } = ctx;
  const project = args.project as string;
  const version = args.version as string;
  const settings = (): CriteriaSettings => ({
    model: structuredClone(modelOf(d, project)),
    environments: ctx.wb.envs.map((e) => e.name),
  });
  const stateOf = () => {
    exitOf(ctx, project, version);
    const s = d.validations[`${project}::${version}`];
    return s ?? fail("notFound", "Cette validation n'existe plus.");
  };
  const recordOf = (n: number) =>
    stateOf().decisions.find((x) => x.number === n) ??
    fail("notFound", "Cette décision n'existe plus.");
  switch (cmd) {
    case "recette_criteria":
      return settings();
    case "recette_criteria_save": {
      const model = JSON.parse(JSON.stringify(args.model)) as ExitCriteriaModel;
      check(model.criteria);
      d.models[project] = model;
      return settings();
    }
    case "recette_exit":
      return exitOf(ctx, project, version);
    case "recette_exit_set": {
      const s = stateOf();
      const environment = args.environment as string | null;
      const criteria = args.criteria as ExitCriterion[] | null;
      if (criteria) check(criteria);
      if (environment !== null) {
        if (!ctx.wb.envs.some((e) => e.name === environment))
          fail("notFound", `L'environnement « ${environment} » n'existe plus.`);
        s.environment = environment;
      }
      s.criteria = criteria ? structuredClone(criteria) : null;
      return exitOf(ctx, project, version);
    }
    case "recette_decide": {
      const draft = JSON.parse(JSON.stringify(args.draft)) as DecisionDraft;
      const view = exitOf(ctx, project, version);
      const reserves = draft.reserves
        .map((r) => ({ ...r, text: r.text.trim() }))
        .filter((r) => r.text !== "");
      if (!view.allowed.includes(draft.decision)) {
        const missed = view.results.filter((r) => !r.met).length;
        fail(
          "invalidRequest",
          `« Validée » n'est pas possible : ${String(missed)} critère${missed > 1 ? "s" : ""} non atteint${missed > 1 ? "s" : ""}.`,
        );
      }
      if (draft.decision === "withReserves" && reserves.length === 0)
        fail("invalidRequest", "Une décision avec réserves en porte au moins une.");
      const info =
        versionInfo(ctx.recette, project, version) ??
        fail("notFound", "La version métier de cette validation n'existe plus.");
      const s = stateOf();
      const number = s.decisions.length + 1;
      const ref = reference(info.product.name, info.version.number, number);
      const record: DecisionRecord = {
        number,
        decision: draft.decision,
        reserves: draft.decision === "validated" ? [] : reserves,
        comment: draft.comment.trim(),
        environment: view.environment ?? "",
        execution: view.execution,
        criteria: view.results,
        author: d.by,
        date: d.now,
        reference: ref,
        file: `pv/${ref}.pdf`,
        project: "boutique-tests",
        productName: info.product.name,
        versionNumber: info.version.number,
        label: info.version.label,
        contracts: info.contracts,
        signed: null,
      };
      s.decisions.push(record);
      return structuredClone(record);
    }
    case "recette_pv_save": {
      const r = recordOf(args.number as number);
      d.saved = r.file;
      return `/tmp/${r.reference}.pdf`;
    }
    case "recette_pv_open": {
      const r = recordOf(args.number as number);
      d.opened = args.signed ? r.signed?.file : r.file;
      return null;
    }
    case "recette_pv_attach": {
      const s = stateOf();
      const n = args.number as number;
      if (s.decisions.some((x) => x.number > n))
        fail(
          "invalidRequest",
          "Une décision plus récente a été prononcée : rattachez le PV signé à celle-ci.",
        );
      const r = recordOf(n);
      if (d.picked === null) return null;
      r.signed = {
        file: `pv/${r.reference}-signe.pdf`,
        original: d.picked,
        date: d.now,
        author: d.by,
      };
      return structuredClone(r);
    }
    default:
      return undefined;
  }
}
