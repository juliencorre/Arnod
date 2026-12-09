/**
 * Faux cœur des validations, campagnes et plans de test (V7 lot C1, docs/plan-v7.md), en
 * mémoire. Les règles sont testées côté Rust (`core/src/recette/campaigns_tests.rs`) : il
 * reproduit la forme des réponses du cœur (`recette::camp_files`) et ses refus principaux.
 */
import type {
  CampaignEdit,
  CampaignReport,
  CampaignSource,
  CampaignSummary,
  CampaignView,
  CampaignsChange,
  CommandError,
  Coverage,
  EnvResult,
  Evolution,
  EvolutionRow,
  MatrixCell,
  MatrixRow,
  NewCampaign,
  PlanView,
  Product,
  RunView,
  TestOutcome,
  TestPlanDraft,
  ValidationProposal,
  ValidationView,
  ValidationsView,
  Verdict,
} from "@/types/ipc";

import type { FakeRecette } from "./fakeRecette";
import { runOf, type FakeWorkbench } from "./fakeWorkbench";

export interface FakeCampaign {
  name: string;
  tests: string[];
  tags: string[];
  plan: string | null;
  excluded: Record<string, string[]>;
  conclusions: Record<string, string>;
  closed: boolean;
}

export interface FakeExecution {
  environment: string;
  number: number;
  started: string;
  finished: string;
  cancelled: boolean;
  tests: { path: string; outcome: TestOutcome }[];
}

interface Validation {
  product: string;
  campaigns: Map<string, FakeCampaign>;
  /** Exécutions, par campagne. */
  executions: Map<string, FakeExecution[]>;
}

interface Store {
  validations: Map<string, Validation>;
  plans: Map<string, TestPlanDraft>;
}

export interface FakeCampaigns {
  projects: Record<string, Store>;
  undo: Map<string, { project: string; store: Store }>;
  /** Dernier compte rendu « exporté » (le cœur ouvre un sélecteur natif). */
  exported?: string;
  /** Horodatage des exécutions écrites par le faux cœur. */
  now: string;
  /**
   * Run d'une campagne laissé en cours (6.3-f) : les tests après `held` restent « en attente »
   * et l'exécution n'est pas écrite.
   */
  hold?: number;
}

export function createFakeCampaigns(): FakeCampaigns {
  return { projects: {}, undo: new Map(), now: "2026-11-06T10:05" };
}

const fail = (kind: CommandError["kind"], message: string): never => {
  throw { kind, message } satisfies CommandError;
};

const same = (a: string, b: string): boolean => a.trim().toLowerCase() === b.trim().toLowerCase();

function store(c: FakeCampaigns, project: string): Store {
  c.projects[project] ??= { validations: new Map(), plans: new Map() };
  return c.projects[project];
}

function copyStore(s: Store): Store {
  return structuredClone(s);
}

function slug(name: string): string {
  return name
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

function cleanName(text: string, what: string): string {
  const name = text.split(/\s+/).filter(Boolean).join(" ");
  if (name === "") fail("invalidRequest", `Donnez un nom à ${what}.`);
  return name;
}

// --- Référentiel -----------------------------------------------------------------------------

interface Known {
  path: string;
  name: string;
  tags: string[];
  version: string | null;
}

function productsOf(recette: FakeRecette, project: string): Product[] {
  return recette.products[project] ?? [];
}

function versionOf(products: Product[], id: string) {
  for (const p of products) {
    const v = p.versions.find((x) => x.id === id);
    if (v) return { product: p, version: v };
  }
  return null;
}

/** Tests du référentiel : dossiers sans sous-dossier qui portent une requête. */
function knownTests(wb: FakeWorkbench, recette: FakeRecette, project: string): Known[] {
  const folders = [...wb.folders];
  const requests = [...wb.requests.keys()];
  const isTest = (f: string) =>
    !folders.some((o) => o.startsWith(`${f}/`)) &&
    requests.some((r) => r.startsWith(`${f}/`) && !r.slice(f.length + 1).includes("/"));
  const products = productsOf(recette, project);
  return folders
    .filter(isTest)
    .sort((a, b) => a.localeCompare(b))
    .map((path) => {
      const parts = path.split("/");
      const tags = parts.flatMap(
        (_, i) => wb.folderTags.get(parts.slice(0, i + 1).join("/")) ?? [],
      );
      const id = recette.testVersions.get(path);
      return {
        path,
        name: parts[parts.length - 1] ?? path,
        tags,
        version: id ? (versionOf(products, id)?.version.number ?? null) : null,
      };
    });
}

function planTests(plan: TestPlanDraft, known: Known[]): string[] {
  const under = (p: string, f: string) => f === "" || p === f || p.startsWith(`${f}/`);
  return known
    .filter((t) => plan.tests.includes(t.path) || plan.folders.some((f) => under(t.path, f)))
    .map((t) => t.path);
}

function campaignTests(
  campaign: FakeCampaign,
  plan: TestPlanDraft | undefined,
  known: Known[],
): { tests: string[]; missing: string[] } {
  const fromPlan = new Set(plan ? planTests(plan, known) : []);
  const tagged = (t: Known) =>
    campaign.tags.length > 0 && campaign.tags.some((w) => t.tags.some((x) => same(x, w)));
  return {
    tests: known
      .filter((t) => campaign.tests.includes(t.path) || fromPlan.has(t.path) || tagged(t))
      .map((t) => t.path),
    missing: campaign.tests.filter((p) => !known.some((t) => t.path === p)),
  };
}

function playedOn(campaign: FakeCampaign, tests: string[], env: string): string[] {
  const excluded = campaign.excluded[env] ?? [];
  return tests.filter((t) => !excluded.includes(t));
}

export function evolution(results: [number, TestOutcome | null][]): Evolution {
  const played = results.filter(
    (r): r is [number, "passed" | "failed"] => r[1] === "passed" || r[1] === "failed",
  );
  const last = played[played.length - 1];
  if (!last) return { kind: "notRun" };
  if (played.every(([, o]) => o === "passed")) return { kind: "stable" };
  if (played.every(([, o]) => o === "failed"))
    return played.length === 1 ? { kind: "failing", since: last[0] } : { kind: "alwaysFailed" };
  let since = last[0];
  for (let i = played.length - 1; i >= 0; i--) {
    const entry = played[i];
    if (!entry || entry[1] !== last[1]) break;
    since = entry[0];
  }
  return last[1] === "passed" ? { kind: "fixed", since } : { kind: "regressed", since };
}

const changed = (e: Evolution): boolean => e.kind !== "stable" && e.kind !== "notRun";

// --- Vues ------------------------------------------------------------------------------------

function validationOf(c: FakeCampaigns, project: string, version: string): Validation {
  return (
    store(c, project).validations.get(version) ??
    fail("notFound", "Cette validation n'existe plus.")
  );
}

function lastOn(execs: FakeExecution[], env: string): FakeExecution | undefined {
  return execs.filter((e) => e.environment === env).sort((a, b) => b.number - a.number)[0];
}

const passedOf = (e: FakeExecution) => e.tests.filter((t) => t.outcome === "passed").length;

function envResults(
  envs: string[],
  execs: FakeExecution[],
  played: (env: string) => number,
): EnvResult[] {
  return envs.map((environment) => {
    const e = lastOn(execs, environment);
    return e
      ? { environment, passed: passedOf(e), total: e.tests.length, last: e.number }
      : { environment, passed: 0, total: played(environment), last: null };
  });
}

function sourceOf(c: FakeCampaign, plans: Map<string, TestPlanDraft>): CampaignSource {
  if (c.plan !== null) return { kind: "plan", id: c.plan, name: plans.get(c.plan)?.name ?? c.plan };
  if (c.tags.length > 0) return { kind: "tags", tags: [...c.tags] };
  return { kind: "hand" };
}

function contractsOf(products: Product[], version: string): string[] {
  const v = versionOf(products, version)?.version;
  return (v?.contracts ?? []).map((ct) => {
    const name = (ct.file.split("/").pop() ?? ct.file).replace(/\.(ya?ml|json|wsdl)$/, "");
    return `${name} v${ct.version.replace(/^v/, "")}`;
  });
}

function envsOf(wb: FakeWorkbench): string[] {
  return wb.envs.map((e) => e.name);
}

function validationsView(
  c: FakeCampaigns,
  wb: FakeWorkbench,
  recette: FakeRecette,
  project: string,
): ValidationsView {
  const s = store(c, project);
  const products = productsOf(recette, project);
  const order = (version: string): [number, number] => {
    for (const [pi, p] of products.entries()) {
      const vi = p.versions.findIndex((v) => v.id === version);
      if (vi >= 0) return [pi, vi];
    }
    return [Number.MAX_SAFE_INTEGER, 0];
  };
  const validations = [...s.validations.entries()]
    .sort(([a], [b]) => {
      const [pa, va] = order(a);
      const [pb, vb] = order(b);
      return pa - pb || vb - va;
    })
    .map(([version, v]) => {
      const found = versionOf(products, version);
      return {
        version,
        productName: found?.product.name ?? v.product,
        versionNumber: found?.version.number ?? version,
        state: found?.version.state ?? "planned",
        campaigns: [...v.campaigns.entries()].map(([id, cp]) => ({ id, name: cp.name })),
      };
    });
  const known = knownTests(wb, recette, project);
  return {
    validations,
    plans: [...s.plans.entries()].map(([id, p]) => ({
      id,
      name: p.name,
      tests: planTests(p, known).length,
    })),
    problems: [],
  };
}

function validationView(
  c: FakeCampaigns,
  wb: FakeWorkbench,
  recette: FakeRecette,
  project: string,
  version: string,
): ValidationView {
  const v = validationOf(c, project, version);
  const s = store(c, project);
  const envs = envsOf(wb);
  const known = knownTests(wb, recette, project);
  const latest = new Map<string, Map<string, [string, TestOutcome]>>();
  const planned = new Map<string, string[]>();
  const campaigns: CampaignSummary[] = [];
  for (const [id, cp] of v.campaigns) {
    const { tests } = campaignTests(cp, cp.plan ? s.plans.get(cp.plan) : undefined, known);
    const execs = v.executions.get(id) ?? [];
    for (const env of envs)
      for (const t of playedOn(cp, tests, env)) {
        const list = planned.get(t) ?? [];
        if (!list.includes(env)) list.push(env);
        planned.set(t, list);
      }
    for (const e of execs)
      for (const t of e.tests) {
        if (t.outcome === "notRun") continue;
        const cell = latest.get(t.path) ?? new Map<string, [string, TestOutcome]>();
        const prev = cell.get(e.environment);
        if (!prev || prev[0] <= e.started) cell.set(e.environment, [e.started, t.outcome]);
        latest.set(t.path, cell);
      }
    campaigns.push({
      id,
      name: cp.name,
      tests: tests.length,
      excluded: envs
        .map((environment) => ({
          environment,
          count: tests.length - playedOn(cp, tests, environment).length,
        }))
        .filter((e) => e.count > 0),
      source: sourceOf(cp, s.plans),
      closed: cp.closed,
      launched: execs.length > 0,
      results: envResults(envs, execs, (env) => playedOn(cp, tests, env).length),
    });
  }
  const matrix: MatrixRow[] = known
    .filter((t) => planned.has(t.path) || latest.has(t.path))
    .map((t) => ({
      path: t.path,
      name: t.name,
      version: t.version,
      cells: envs.map((env): MatrixCell => {
        const cell = latest.get(t.path)?.get(env);
        if (cell) return cell[1] === "passed" ? "passed" : "failed";
        return planned.get(t.path)?.includes(env) ? "planned" : "excluded";
      }),
    }));
  const found =
    versionOf(productsOf(recette, project), version) ??
    fail("notFound", "La version métier de cette validation n'existe plus.");
  return {
    version,
    product: found.product.id,
    productName: found.product.name,
    versionNumber: found.version.number,
    label: found.version.label,
    state: found.version.state,
    due: found.version.due,
    validated: found.version.validated,
    contracts: contractsOf(productsOf(recette, project), version),
    environments: envs,
    campaigns,
    matrix,
    problems: [],
  };
}

function campaignOf(c: FakeCampaigns, project: string, version: string, id: string) {
  const v = validationOf(c, project, version);
  const cp = v.campaigns.get(id) ?? fail("notFound", "Cette campagne n'existe plus.");
  return { v, cp };
}

function campaignView(
  c: FakeCampaigns,
  wb: FakeWorkbench,
  recette: FakeRecette,
  project: string,
  version: string,
  id: string,
  environment: string,
): CampaignView {
  const validation = validationView(c, wb, recette, project, version);
  const { v, cp } = campaignOf(c, project, version, id);
  const s = store(c, project);
  const known = knownTests(wb, recette, project);
  const { tests, missing } = campaignTests(cp, cp.plan ? s.plans.get(cp.plan) : undefined, known);
  const execs = v.executions.get(id) ?? [];
  const mine = execs.filter((e) => e.environment === environment);
  const paths = playedOn(cp, tests, environment);
  for (const e of mine) for (const t of e.tests) if (!paths.includes(t.path)) paths.push(t.path);
  const nameOf = (p: string) => known.find((t) => t.path === p)?.name ?? p.split("/").pop() ?? p;
  const versionOfTest = (p: string) => known.find((t) => t.path === p)?.version ?? null;
  const rows: EvolutionRow[] = paths.map((path) => {
    const results = mine.map((e) => e.tests.find((t) => t.path === path)?.outcome ?? null);
    return {
      path,
      name: nameOf(path),
      version: versionOfTest(path),
      results,
      evolution: evolution(mine.map((e, i) => [e.number, results[i] ?? null])),
    };
  });
  rows.sort((a, b) => Number(!changed(a.evolution)) - Number(!changed(b.evolution)));
  return {
    version,
    id,
    name: cp.name,
    productName: validation.productName,
    versionNumber: validation.versionNumber,
    closed: cp.closed,
    source: sourceOf(cp, s.plans),
    tags: [...cp.tags],
    tests: tests.map((path) => ({
      path,
      name: nameOf(path),
      version: versionOfTest(path),
      excluded: Object.entries(cp.excluded)
        .filter(([, l]) => l.includes(path))
        .map(([env]) => env),
    })),
    missing,
    contracts: validation.contracts,
    environments: validation.environments,
    results: envResults(validation.environments, execs, (env) => playedOn(cp, tests, env).length),
    environment,
    executions: mine.map((e) => ({
      number: e.number,
      started: e.started,
      finished: e.finished,
      passed: passedOf(e),
      total: e.tests.length,
      cancelled: e.cancelled,
    })),
    rows,
  };
}

function verdictOf(last: FakeExecution | undefined): Verdict {
  if (!last) return "notRun";
  if (last.tests.every((t) => t.outcome === "passed")) return "validated";
  return last.tests.some((t) => t.outcome === "passed") ? "withReserves" : "notValidated";
}

function reportOf(
  c: FakeCampaigns,
  wb: FakeWorkbench,
  recette: FakeRecette,
  project: string,
  version: string,
  id: string,
  environment: string,
): CampaignReport {
  const view = campaignView(c, wb, recette, project, version, id, environment);
  const { v, cp } = campaignOf(c, project, version, id);
  const mine = (v.executions.get(id) ?? []).filter((e) => e.environment === environment);
  const last = mine[mine.length - 1];
  const first = view.executions[0]?.number ?? 1;
  const remaining = view.rows.flatMap((r) => {
    const base = { path: r.path, name: r.name, version: r.version };
    switch (r.evolution.kind) {
      case "alwaysFailed":
        return [{ ...base, since: `E${String(first)} (toujours)` }];
      case "regressed":
        return [{ ...base, since: `E${String(r.evolution.since)} (régression)` }];
      case "failing":
        return [{ ...base, since: `E${String(r.evolution.since)}` }];
      default:
        return [];
    }
  });
  const fixed = view.rows.flatMap((r) =>
    r.evolution.kind === "fixed" ? [{ path: r.path, name: r.name, since: r.evolution.since }] : [],
  );
  return {
    version,
    campaignId: id,
    campaign: view.name,
    productName: view.productName,
    versionNumber: view.versionNumber,
    environment,
    contracts: view.contracts,
    tests: last ? last.tests.length : view.tests.length,
    passed: last ? passedOf(last) : 0,
    remaining,
    fixed,
    executions: mine.length,
    from: mine[0]?.started ?? null,
    to: last ? last.finished || last.started : null,
    verdict: verdictOf(last),
    conclusion: cp.conclusions[environment] ?? "",
    results: view.results,
    generated: c.now,
  };
}

function planView(
  c: FakeCampaigns,
  wb: FakeWorkbench,
  recette: FakeRecette,
  project: string,
  id: string,
): PlanView {
  const s = store(c, project);
  const plan = s.plans.get(id) ?? fail("notFound", "Ce plan de test n'existe plus.");
  const known = knownTests(wb, recette, project);
  const usedBy = [];
  for (const [version, v] of s.validations)
    for (const [cid, cp] of v.campaigns) {
      if (cp.plan !== id) continue;
      const view = campaignView(c, wb, recette, project, version, cid, envsOf(wb)[0] ?? "");
      usedBy.push({
        version,
        campaign: cid,
        title: `${view.productName} ${view.versionNumber} · ${cp.name}`,
        results: view.results,
      });
    }
  return { id, plan: structuredClone(plan), tests: planTests(plan, known), usedBy };
}

// --- Écritures -------------------------------------------------------------------------------

function pushUndo(c: FakeCampaigns, project: string, before: Store): string {
  const token = `annuler-campagne-${String(c.undo.size + 1)}`;
  c.undo.set(token, { project, store: before });
  return token;
}

function freeId(base: string, taken: (id: string) => boolean, fallback: string): string {
  const root = base === "" ? fallback : base;
  let id = root;
  let n = 2;
  while (taken(id)) id = `${root}-${String(n++)}`;
  return id;
}

/** Enregistre une exécution numérotée à l'écriture (R5) ; rend son numéro. */
export function recordExecution(
  c: FakeCampaigns,
  project: string,
  version: string,
  id: string,
  environment: string,
  tests: FakeExecution["tests"],
  stamps: { started?: string; finished?: string } = {},
): number {
  const v = validationOf(c, project, version);
  const execs = v.executions.get(id) ?? [];
  const number =
    Math.max(0, ...execs.filter((e) => e.environment === environment).map((e) => e.number)) + 1;
  execs.push({
    environment,
    number,
    started: stamps.started ?? c.now,
    finished: stamps.finished ?? c.now,
    cancelled: false,
    tests,
  });
  v.executions.set(id, execs);
  return number;
}

function launch(
  c: FakeCampaigns,
  wb: FakeWorkbench,
  recette: FakeRecette,
  project: string,
  version: string,
  id: string,
  environment: string,
): RunView {
  const view = campaignView(c, wb, recette, project, version, id, environment);
  if (view.closed)
    fail("invalidRequest", "Cette campagne est clôturée : rouvrez-la pour la lancer.");
  const { cp } = campaignOf(c, project, version, id);
  const tests = playedOn(
    cp,
    view.tests.map((t) => t.path),
    environment,
  );
  if (tests.length === 0)
    fail("invalidRequest", `Aucun test de cette campagne n'est joué sur « ${environment} ».`);
  const only = [...wb.requests.keys()].filter((k) =>
    tests.some((t) => k.startsWith(`${t}/`) && !k.slice(t.length + 1).includes("/")),
  );
  const run = runOf(wb, "", only, project);
  run.environment = environment;
  if (c.hold !== undefined) {
    // 6.3-f : le run reste en cours, les tests après `hold` attendent.
    const held = new Set(tests.slice(c.hold));
    const running = tests[c.hold];
    for (const item of run.items) {
      if (item.test !== null && held.has(item.test)) {
        item.status = item.test === running ? "running" : "pending";
        item.httpStatus = null;
        item.durationMs = null;
      }
    }
    run.finished = false;
    run.finishedAt = null;
    for (const t of run.tests)
      if (held.has(t.path)) t.status = t.path === running ? "running" : "pending";
    return run;
  }
  recordExecution(
    c,
    project,
    version,
    id,
    environment,
    tests.map((path) => {
      const verdict = run.tests.find((t) => t.path === path)?.status;
      const outcome: TestOutcome =
        verdict === "passed"
          ? "passed"
          : verdict === "failed" || verdict === "error"
            ? "failed"
            : "notRun";
      return { path, outcome };
    }),
  );
  return run;
}

export const CAMPAIGN_COMMANDS = new Set([
  "recette_validations",
  "recette_validation",
  "recette_validation_proposal",
  "recette_validation_create",
  "recette_validation_delete",
  "recette_campaign",
  "recette_campaign_create",
  "recette_campaign_edit",
  "recette_campaign_delete",
  "recette_campaign_undo",
  "recette_campaign_launch",
  "recette_campaign_report",
  "recette_campaign_report_export",
  "recette_plan",
  "recette_plan_save",
  "recette_plan_delete",
]);

export function handleCampaigns(
  c: FakeCampaigns,
  recette: FakeRecette,
  wb: FakeWorkbench,
  cmd: string,
  args: Record<string, unknown>,
  coverage: (project: string, product: string, version: string) => Coverage,
): unknown {
  if (!CAMPAIGN_COMMANDS.has(cmd)) return undefined;
  const project = args.project as string;
  const s = store(c, project);
  const version = args.version as string;
  const id = args.id as string;
  const change = (created: string | null = null, undo: string | null = null): CampaignsChange => ({
    view: validationsView(c, wb, recette, project),
    id: created,
    undo,
  });
  switch (cmd) {
    case "recette_validations":
      return validationsView(c, wb, recette, project);
    case "recette_validation":
      return validationView(c, wb, recette, project, version);
    case "recette_validation_proposal": {
      const found =
        versionOf(productsOf(recette, project), version) ??
        fail("notFound", "Cette version métier n'existe plus.");
      const cov = coverage(project, found.product.id, version);
      const first = found.product.versions[0]?.id === version;
      const tests = knownTests(wb, recette, project).filter((t) => {
        const tag = recette.testVersions.get(t.path);
        return tag === version || (tag === undefined && first);
      }).length;
      return {
        product: found.product.id,
        version,
        inForce: cov.inForce,
        ended: cov.excluded.length,
        uncovered: cov.uncovered,
        criticalUncovered: cov.criticalUncovered,
        tests,
        contracts: contractsOf(productsOf(recette, project), version),
        exists: s.validations.has(version),
      } satisfies ValidationProposal;
    }
    case "recette_validation_create": {
      const found =
        versionOf(productsOf(recette, project), version) ??
        fail("notFound", "Cette version métier n'existe plus.");
      if (s.validations.has(version))
        fail("nameTaken", "Cette version métier a déjà sa validation.");
      s.validations.set(version, {
        product: found.product.id,
        campaigns: new Map(),
        executions: new Map(),
      });
      return change(version);
    }
    case "recette_validation_delete": {
      validationOf(c, project, version);
      const token = pushUndo(c, project, copyStore(s));
      s.validations.delete(version);
      return change(null, token);
    }
    case "recette_campaign":
      return campaignView(c, wb, recette, project, version, id, args.environment as string);
    case "recette_campaign_create": {
      const v = validationOf(c, project, version);
      const asked = args.campaign as NewCampaign;
      const name = cleanName(asked.name, "la campagne");
      if ([...v.campaigns.values()].some((x) => same(x.name, name)))
        fail("nameTaken", `La campagne « ${name} » existe déjà dans cette validation.`);
      const cp: FakeCampaign = {
        name,
        tests: [],
        tags: [],
        plan: null,
        excluded: {},
        conclusions: {},
        closed: false,
      };
      const source = asked.source;
      if (source.kind === "plan") {
        if (!s.plans.has(source.id)) fail("notFound", "Ce plan de test n'existe plus.");
        cp.plan = source.id;
      } else if (source.kind === "tags") {
        cp.tags = source.tags.map((t) => t.trim().replace(/^#+/, "")).filter((t) => t !== "");
        if (cp.tags.length === 0) fail("invalidRequest", "Choisissez au moins une étiquette.");
      } else if (source.kind === "campaign") {
        const other =
          v.campaigns.get(source.id) ?? fail("notFound", "Cette campagne n'existe plus.");
        cp.tests = [...other.tests];
        cp.tags = [...other.tags];
        cp.plan = other.plan;
        cp.excluded = structuredClone(other.excluded);
      } else cp.tests = [...source.paths];
      const created = freeId(
        slug(name),
        (x) => x === "validation" || x === "executions" || v.campaigns.has(x),
        "campagne",
      );
      v.campaigns.set(created, cp);
      return change(created);
    }
    case "recette_campaign_edit": {
      const { cp } = campaignOf(c, project, version, id);
      const edit = args.edit as CampaignEdit;
      if (edit.name !== undefined) cp.name = cleanName(edit.name, "la campagne");
      if (edit.tests !== undefined) cp.tests = [...edit.tests];
      if (edit.tags !== undefined) cp.tags = [...edit.tags];
      if (edit.excluded !== undefined) {
        if (edit.excluded.tests.length === 0) {
          cp.excluded = Object.fromEntries(
            Object.entries(cp.excluded).filter(([env]) => env !== edit.excluded?.environment),
          );
        } else cp.excluded[edit.excluded.environment] = [...edit.excluded.tests];
      }
      if (edit.closed !== undefined) cp.closed = edit.closed;
      if (edit.conclusion !== undefined) {
        const text = edit.conclusion.text.trim();
        if (text === "") {
          cp.conclusions = Object.fromEntries(
            Object.entries(cp.conclusions).filter(([env]) => env !== edit.conclusion?.environment),
          );
        } else cp.conclusions[edit.conclusion.environment] = text;
      }
      return change(id);
    }
    case "recette_campaign_delete": {
      campaignOf(c, project, version, id);
      const token = pushUndo(c, project, copyStore(s));
      const v = validationOf(c, project, version);
      v.campaigns.delete(id);
      v.executions.delete(id);
      return change(null, token);
    }
    case "recette_plan_delete": {
      if (!s.plans.has(id)) fail("notFound", "Ce plan de test n'existe plus.");
      const token = pushUndo(c, project, copyStore(s));
      s.plans.delete(id);
      return change(null, token);
    }
    case "recette_campaign_undo": {
      const entry = c.undo.get(args.token as string);
      if (!entry || entry.project !== project)
        fail("undoExpired", "Cette suppression ne peut plus être annulée.");
      c.undo.delete(args.token as string);
      if (entry) c.projects[project] = entry.store;
      return change();
    }
    case "recette_campaign_launch":
      return launch(c, wb, recette, project, version, id, args.environment as string);
    case "recette_campaign_report":
      return reportOf(c, wb, recette, project, version, id, args.environment as string);
    case "recette_campaign_report_export": {
      const report = reportOf(c, wb, recette, project, version, id, args.environment as string);
      c.exported = `compte-rendu-${report.versionNumber}-${id}-${report.environment}.md`;
      return c.exported;
    }
    case "recette_plan":
      return planView(c, wb, recette, project, id);
    case "recette_plan_save": {
      const draft = args.plan as TestPlanDraft;
      const name = cleanName(draft.name, "le plan de test");
      const existing = (args.id as string | null) ?? null;
      if ([...s.plans.entries()].some(([pid, p]) => pid !== existing && same(p.name, name)))
        fail("nameTaken", `Le plan de test « ${name} » existe déjà.`);
      if (existing !== null && !s.plans.has(existing))
        fail("notFound", "Ce plan de test n'existe plus.");
      const saved = existing ?? freeId(slug(name), (x) => s.plans.has(x), "plan");
      s.plans.set(saved, {
        name,
        description: draft.description.trim(),
        folders: [...draft.folders],
        tests: [...draft.tests],
      });
      return change(saved);
    }
    default:
      return undefined;
  }
}

/**
 * Démonstration de 6.3 : validation de Boutique v3, campagne « Complète » jouée trois fois sur
 * Recette fonctionnelle, « Smoke » d'après le plan du même nom, plan « Non-régression paiements ».
 */
export function boutiqueCampaigns(
  c: FakeCampaigns,
  wb: FakeWorkbench,
  recette: FakeRecette,
  project: string,
): void {
  const s = store(c, project);
  s.plans.set("smoke", {
    name: "Smoke",
    description: "Les parcours essentiels, joués à chaque livraison.",
    folders: [],
    tests: ["commandes/Créer une commande", "paiements/Échéancier"],
  });
  s.plans.set("non-regression-paiements", {
    name: "Non-régression paiements",
    description:
      "Tout ce qui touche à la commande et au paiement. Un dossier coché en entier suit ses évolutions : un test ajouté dans le dossier entre dans le plan.",
    folders: ["paiements"],
    tests: ["commandes/Créer une commande"],
  });
  const known = knownTests(wb, recette, project);
  const v: Validation = { product: "boutique", campaigns: new Map(), executions: new Map() };
  s.validations.set("boutique-v3", v);
  v.campaigns.set("complete", {
    name: "Complète",
    tests: known.map((t) => t.path),
    tags: [],
    plan: null,
    excluded: { Local: known.filter((t) => t.path.startsWith("clients/")).map((t) => t.path) },
    conclusions: {},
    closed: false,
  });
  v.campaigns.set("smoke", {
    name: "Smoke",
    tests: [],
    tags: [],
    plan: "smoke",
    excluded: {},
    conclusions: {},
    closed: false,
  });
  const env = "Recette fonctionnelle";
  const outcome = (path: string, n: number): TestOutcome => {
    if (path.endsWith("Créer une commande")) return "failed";
    if (path.endsWith("Refusé") || path.endsWith("Rembourser")) return n < 3 ? "passed" : "failed";
    if (path.endsWith("Paiement en 3 fois")) return n < 3 ? "failed" : "passed";
    if (path.endsWith("Échéancier")) return n < 2 ? "failed" : "passed";
    return "passed";
  };
  const days = ["2026-11-04T09:12", "2026-11-05T14:40", "2026-11-06T10:05"];
  for (const [i, day] of days.entries()) {
    recordExecution(
      c,
      project,
      "boutique-v3",
      "complete",
      env,
      known.map((t) => ({ path: t.path, outcome: outcome(t.path, i + 1) })),
      { started: day, finished: day },
    );
  }
  recordExecution(
    c,
    project,
    "boutique-v3",
    "complete",
    "Local",
    known
      .filter((t) => !t.path.startsWith("clients/"))
      .map((t) => ({ path: t.path, outcome: "passed" })),
    { started: "2026-11-03T17:20", finished: "2026-11-03T17:21" },
  );
}

/** Campagnes d'une validation et leurs exécutions (critères de sortie, V8 lot A). */
export function campaignRuns(
  c: FakeCampaigns,
  project: string,
  version: string,
): { campaign: FakeCampaign; executions: FakeExecution[] }[] {
  const v = validationOf(c, project, version);
  return [...v.campaigns.entries()].map(([id, campaign]) => ({
    campaign,
    executions: v.executions.get(id) ?? [],
  }));
}

/** Produit, version et contrats d'une version (critères de sortie, V8 lot A). */
export function versionInfo(recette: FakeRecette, project: string, version: string) {
  const products = productsOf(recette, project);
  const found = versionOf(products, version);
  return found ? { ...found, contracts: contractsOf(products, version) } : null;
}
