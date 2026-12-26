/**
 * Faux cœur pour l'arborescence, les requêtes, les environnements et les runs :
 * en mémoire, sans les règles métier (testées côté Rust).
 */
import { emptyOAuth2 } from "@/lib/auth";
import { KIND_LABELS } from "@/lib/flow";
import type {
  WsSecurity,
  Assertion,
  DataTable,
  Example,
  Flow,
  FlowStep,
  FlowStepInfo,
  ProposalRow,
  RewriteProposal,
  FolderHooks,
  TemplateSummary,
  TemplateView,
  CommandError,
  EnvironmentDoc,
  EnvironmentView,
  EnvironmentsView,
  ProjectLastRun,
  RequestDoc,
  RequestResult,
  RunGroup,
  RunItem,
  RunView,
  RunTest,
  SendOutcome,
  StepView,
  TestEnd,
  TestView,
  TreeNode,
  TreeStep,
  VariableUser,
  NewEnvironment,
} from "@/types/ipc";
import {
  type FakeStatuses,
  ignoreFailure,
  publishedStatuses,
  recordTestEnds,
} from "./fakeStatuses";
import { BLANK_CAPTURE } from "./fakeSteps";

/** V5 lot B : options WS-Security par défaut (`WsSecurity::default`). */
export function defaultWsSecurity(): WsSecurity {
  return { usernameToken: true, digest: true, timestamp: true, ttl: 300, sign: false };
}

export function newRequest(name: string, overrides: Partial<RequestDoc> = {}): RequestDoc {
  return {
    name,
    description: "",
    tags: [],
    protocol: "http",
    method: "GET",
    url: "{{baseUrl}}/",
    params: [],
    headers: [],
    auth: {
      type: "none",
      username: "",
      password: "",
      token: "",
      name: "",
      value: "",
      location: "header",
      domain: "",
      other: "",
      oauth2: emptyOAuth2(),
    },
    body: { kind: "none", variants: [], selected: 0, other: "" },
    graphql: { query: "", variables: "" },
    websocket: { message: "", timeoutMs: 5000, close: true },
    soap: {
      service: "",
      operation: "",
      version: "1.1",
      action: "",
      addressing: false,
      attachments: [],
      security: defaultWsSecurity(),
    },
    settings: { timeoutMs: null, followRedirects: null, maxRedirects: null, encodeUrl: null },
    docs: "",
    assertions: [
      {
        id: "a0",
        target: "responseTime",
        operator: "lessThan",
        value: 500,
        origin: "default",
        enabled: true,
      },
    ],
    extractions: [],
    examples: [],
    preserved: [],
    inherited: {
      auth: null,
      headers: [],
      settings: { timeoutMs: 30000, followRedirects: true, maxRedirects: 5, encodeUrl: true },
      variables: [],
    },
    ...overrides,
  };
}

export function okOutcome(overrides: Partial<SendOutcome> = {}): SendOutcome {
  return {
    response: {
      status: 200,
      statusText: "OK",
      headers: [["content-type", "application/json"]],
      body: '{"id":1,"name":"Alice"}',
      truncated: false,
      sizeBytes: 23,
      waitMs: 40,
      receiveMs: 5,
      totalMs: 45,
      timeline: {
        dnsMs: null,
        connectMs: null,
        secure: false,
        serverMs: 40,
        receiveMs: 5,
        totalMs: 45,
      },
    },
    assertions: [
      {
        id: "a0",
        target: "responseTime",
        passed: true,
        message: null,
        actual: "45",
        ignored: false,
      },
    ],
    passed: true,
    slow: false,
    sent: null,
    ...overrides,
  };
}

/** Les statuts (`request_statuses`) : `publishedStatuses` dit ce que le cœur en montre. */
export interface FakeWorkbench extends FakeStatuses {
  /** Requêtes par chemin ; les dossiers se déduisent des chemins et de `folders`. */
  requests: Map<string, RequestDoc>;
  folders: Set<string>;
  /** Étiquettes des dossiers (`folder.yml`, V2 lot B), par chemin. */
  folderTags: Map<string, string[]>;
  /** Rang d'un dossier (`info.seq` de son `folder.yml`, AM38). */
  folderSeq: Map<string, number>;
  /** Fichiers de requête illisibles : listés sans méthode, comme `tree::read` (A10). */
  unreadable: Set<string>;
  envs: EnvironmentDoc[];
  active: string;
  collapsed: string[];
  /** Réponse du prochain envoi ; une erreur est levée telle quelle. */
  nextSend: SendOutcome | CommandError;
  lastRun: RunView | null;
  /** Résultat des requêtes d'un run, par chemin (réussie par défaut). */
  runStatus: Map<string, "passed" | "failed" | "error">;
  /** Réponse de `project_last_runs`. */
  projectLastRuns: ProjectLastRun[];
  /** Derniers résultats gardés par le cœur, par chemin (`request_result`, R5). */
  results: Map<string, RequestResult>;
  /** Vérifications en échec des lignes d'un run, par chemin. */
  runChecks: Map<string, RunItem["assertions"]>;
  /** Corps reçu par une ligne de run, par chemin (sinon celui d'`okOutcome`). */
  runBodies: Map<string, string>;
  /** Code HTTP reçu par une ligne de run, par chemin (sinon 200, ou 500 en échec). */
  runCodes: Map<string, number>;
  /**
   * V6 lot C : exécution d'une étape IHM jouée par un run, par `test#étape` (sinon chaque
   * action réussit, sans capture).
   */
  uiRuns: Map<string, Partial<RunItem> & { ui: NonNullable<RunItem["ui"]> }>;
  /**
   * V7 lot D1 : réponse déjà donnée à une étape manuelle (`<test>#<étape>`) ; sans elle, le run
   * reste en cours, l'étape en attente, jusqu'à `run_manual_answer`.
   */
  manualAnswers: Map<string, { verdict: "passed" | "failed" | "blocked"; comment: string }>;
  /**
   * Exécution d'un test en schéma telle que le cœur la rend : sa fin, et ce que chaque étape
   * (par identifiant) change à une ligne réussie. Sans elle, seules ses requêtes sont jouées.
   */
  flowRuns: Map<string, { end: Omit<TestEnd, "test">; items: Record<string, Partial<RunItem>> }>;
  /** Captures IHM rendues par `ui_capture`, par fichier (sinon une image vide). */
  uiCaptures: Map<string, string>;
  /** Rapports exportés (`run_export`) : chemin rendu, `null` pour un export annulé. */
  exportPath: string | null;
  /** Numéro du dernier run. */
  runNumber: number;
  /** Heure des statuts écrits (aperçu : l'heure réelle), sinon 1. */
  now?: number;
  // V4 (docs/plan-v4.md) : schémas, Avant / Après, propriétés, jeux de données, templates.
  /** Schéma écrit de chaque test (`extensions.arnod.tests`). */
  flows: Map<string, Flow>;
  /** Avant / Après de chaque dossier (`extensions.arnod.folders`). */
  hooks: Map<string, FolderHooks>;
  /** Propriétés de chaque dossier (`request.variables` de son `folder.yml`). */
  folderVars: Map<string, [string, string][]>;
  /** Tableau du jeu de données de chaque requête. */
  datasets: Map<string, DataTable>;
  /** Templates (`templates/…`) : leur vue. */
  templates: TemplateView[];
  /** Utilisations : dossier → template. */
  instances: Map<string, string>;
  /** Sections affichées depuis « Plus ». */
  sections: string[];
}

export function createFakeWorkbench(): FakeWorkbench {
  return {
    requests: new Map(),
    folders: new Set(),
    folderTags: new Map(),
    folderSeq: new Map(),
    unreadable: new Set(),
    envs: [
      {
        name: "Local",
        color: "gray",
        protected: false,
        variables: [{ name: "baseUrl", value: "" }],
        locals: [],
      },
    ],
    active: "Local",
    collapsed: [],
    nextSend: okOutcome(),
    results: new Map(),
    lastRun: null,
    runStatus: new Map(),
    projectLastRuns: [],
    statuses: {},
    testEnds: {},
    runChecks: new Map(),
    runBodies: new Map(),
    runCodes: new Map(),
    uiRuns: new Map(),
    manualAnswers: new Map(),
    flowRuns: new Map(),
    uiCaptures: new Map(),
    exportPath: "/home/julien/rapports/rapport",
    runNumber: 0,
    flows: new Map(),
    hooks: new Map(),
    folderVars: new Map(),
    datasets: new Map(),
    templates: [],
    instances: new Map(),
    sections: [],
  };
}

/** Copie profonde tolérante aux proxys réactifs de Vue (comme la sérialisation JSON de l'IPC). */
function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

const fail = (kind: CommandError["kind"], message: string): never => {
  throw { kind, message } satisfies CommandError;
};

/** Étiquettes effectives (V2, R4) : les siennes, puis celles des dossiers parents, sans doublon. */
function effectiveTags(wb: FakeWorkbench, path: string, own: string[]): string[] {
  const out = [...own];
  const parts = path.split("/").slice(0, -1);
  for (let i = parts.length; i > 0; i--) {
    for (const tag of wb.folderTags.get(parts.slice(0, i).join("/")) ?? []) {
      if (!out.some((t) => t.toLowerCase() === tag.toLowerCase())) out.push(tag);
    }
  }
  return out;
}

export function buildTree(wb: FakeWorkbench): TreeNode[] {
  const build = (parent: string): TreeNode[] => {
    const prefix = parent === "" ? "" : `${parent}/`;
    const folders = [...wb.folders]
      .filter((f) => f.startsWith(prefix) && !f.slice(prefix.length).includes("/"))
      .sort((a, b) => a.localeCompare(b));
    const nodes: TreeNode[] = folders.map((path) => {
      const children = build(path);
      const count = [...wb.requests.keys()].filter((r) => r.startsWith(`${path}/`)).length;
      return {
        kind: "folder",
        name: path.split("/").at(-1) ?? path,
        path,
        children,
        requestCount: count,
        // Test : des requêtes sans contrat et aucun sous-dossier (lot E, R1).
        test:
          children.some((c) => c.kind === "request" && c.contract === null) &&
          !children.some((c) => c.kind === "folder"),
        tags: wb.folderTags.get(path) ?? [],
        template: wb.instances.get(path) ?? null,
        steps: 0,
        flowSteps: [],
      };
    });
    // Rang (`seq`) d'abord, puis le nom sans casse, comme `tree::read` (lot E, R1) ; un fichier
    // illisible n'a pas de rang.
    const here = (path: string): boolean =>
      path.startsWith(prefix) && !path.slice(prefix.length).includes("/");
    const requests: { seq: number; node: TreeNode }[] = [];
    const owned = ownedFiles(wb);
    for (const [path, request] of wb.requests) {
      if (!here(path) || owned.has(path)) continue;
      requests.push({
        seq: request.seq ?? Number.POSITIVE_INFINITY,
        node: {
          kind: "request",
          name: request.name,
          path,
          method: request.method,
          assertionCount: request.assertions.length,
          invalid: false,
          contract: request.contract?.file ?? null,
          url: request.url,
          tags: effectiveTags(wb, path, request.tags),
          step: null,
        },
      });
    }
    for (const path of wb.unreadable) {
      if (!here(path)) continue;
      requests.push({
        seq: Number.POSITIVE_INFINITY,
        node: {
          kind: "request",
          name: (path.split("/").at(-1) ?? path).replace(/\.yml$/, ""),
          path,
          method: null,
          assertionCount: 0,
          invalid: true,
          contract: null,
          url: "",
          tags: [],
          step: null,
        },
      });
    }
    // Comme `tree::read` (AM38) : rang d'abord, puis les dossiers avant les requêtes, puis le nom.
    const key = (node: TreeNode): string => node.name.toLowerCase();
    const all = [
      ...nodes.map((node) => ({
        seq: wb.folderSeq.get(node.path) ?? Number.POSITIVE_INFINITY,
        kind: 0,
        node,
      })),
      ...requests.map((r) => ({ ...r, kind: 1 })),
    ];
    all.sort((x, y) => {
      if (x.seq !== y.seq) return x.seq < y.seq ? -1 : 1;
      if (x.kind !== y.kind) return x.kind - y.kind;
      const a = key(x.node);
      const b = key(y.node);
      return a < b ? -1 : a > b ? 1 : 0;
    });
    return all.map((entry) => entry.node);
  };
  const nodes = build("");
  numberSteps(wb, nodes);
  return nodes;
}

/**
 * Une seule numérotation des étapes (4.2-a), comme `tree::read` : chaque requête d'un test prend
 * le numéro de son étape dans le schéma écrit, sinon dans l'ordre du dossier ; le test, le nombre
 * de ses étapes. Une requête liée à un contrat n'est jamais une étape.
 */
function numberSteps(wb: FakeWorkbench, nodes: TreeNode[]): void {
  for (const node of nodes) {
    if (node.kind !== "folder") continue;
    if (!node.test) {
      numberSteps(wb, node.children);
      continue;
    }
    const fileOf = (path: string): string => path.split("/").at(-1) ?? path;
    const files = node.children.flatMap((c) =>
      c.kind === "request" && c.contract === null && !c.invalid ? [fileOf(c.path)] : [],
    );
    const stored = wb.flows.get(node.path)?.steps ?? [];
    const known = new Set(
      stored.map((s) => (s.kind === "request" || s.kind === "wait" ? s.file : null)),
    );
    const order = [
      ...stored.map((s) => (s.kind === "request" ? s.file : null)),
      ...files.filter((f) => !known.has(f)),
    ];
    node.steps = order.length;
    node.flowSteps = [
      ...stored.map((step) => treeStepOf(step)),
      ...files
        .filter((f) => !known.has(f))
        .map((f) => treeStepOf({ id: `r:${f}`, name: "", kind: "request", file: f })),
    ];
    for (const child of node.children) {
      if (child.kind !== "request" || child.contract !== null || child.invalid) continue;
      const index = order.indexOf(fileOf(child.path));
      child.step = index < 0 ? null : index + 1;
    }
  }
}

/** Étape de la barre latérale, comme `TreeStep::of` du cœur. */
function treeStepOf(step: FlowStep): TreeStep {
  const last = (path: string): string | undefined => path.split("/").filter(Boolean).at(-1);
  const name =
    step.kind === "request"
      ? ""
      : step.name.trim() !== ""
        ? step.name
        : ((step.kind === "test"
            ? last(step.test)
            : step.kind === "template"
              ? last(step.template)
              : undefined) ?? KIND_LABELS[step.kind]);
  return { id: step.id, kind: step.kind, name, file: step.kind === "request" ? step.file : null };
}

/** Requêtes propres à une étape (Avant / Après, attente) : absentes de l'arborescence (R14). */
export function ownedFiles(wb: FakeWorkbench): Set<string> {
  const owned = new Set<string>();
  for (const [folder, hooks] of wb.hooks) {
    for (const step of [
      ...hooks.beforeAll,
      ...hooks.beforeEach,
      ...hooks.afterEach,
      ...hooks.afterAll,
    ]) {
      if ("file" in step && step.file) owned.add(`${folder}/${step.file}`);
    }
  }
  for (const [test, flow] of wb.flows) {
    for (const step of flow.steps) {
      if (step.kind === "wait" && step.file) owned.add(`${test}/${step.file}`);
    }
  }
  return owned;
}

/** Référentiel de tests : sans les requêtes liées à un contrat présent (R1, R5). */
export function testsView(nodes: TreeNode[], contracts: Set<string>): TreeNode[] {
  const kept: TreeNode[] = [];
  for (const node of nodes) {
    if (node.kind === "request") {
      if (node.contract === null || !contracts.has(node.contract)) kept.push(node);
      continue;
    }
    const children = testsView(node.children, contracts);
    const count = (list: TreeNode[]): number =>
      list.reduce((sum, n) => sum + (n.kind === "folder" ? count(n.children) : 1), 0);
    if (node.requestCount > 0 && children.length === 0) continue;
    kept.push({ ...node, children, requestCount: count(children) });
  }
  return kept;
}

function envView(wb: FakeWorkbench): EnvironmentsView {
  const environments: EnvironmentView[] = wb.envs.map((env) => ({
    ...structuredClone(env),
    localVars: env.locals.map((name) => ({ name, secret: false, value: null, hasValue: false })),
  }));
  return { environments, active: wb.active };
}

/** Résultat par dossier, comme `run_groups` du cœur (R2). */
export function groupsOf(folder: string, items: RunItem[]): RunGroup[] {
  const groups: RunGroup[] = [];
  for (const item of items) {
    const relative = folder === "" ? item.path : item.path.slice(folder.length + 1);
    const slash = relative.indexOf("/");
    const [name, path] =
      slash >= 0
        ? [
            relative.slice(0, slash),
            folder === "" ? relative.slice(0, slash) : `${folder}/${relative.slice(0, slash)}`,
          ]
        : folder === ""
          ? ["Projet", ""]
          : [folder.split("/").at(-1) ?? folder, folder];
    let group = groups.find((g) => g.path === path);
    if (!group) {
      group = { name, path, passed: 0, failed: 0, total: 0 };
      groups.push(group);
    }
    group.total += 1;
    if (item.status === "passed") group.passed += 1;
    if (item.status === "failed" || item.status === "error") group.failed += 1;
  }
  return groups;
}

/** Requêtes de l'arborescence, dans son ordre, avec leur test et leur numéro d'étape. */
function orderedRequests(wb: FakeWorkbench): { path: string; test: string | null; step: number }[] {
  const out: { path: string; test: string | null; step: number }[] = [];
  const walk = (nodes: TreeNode[], test: string | null): void => {
    let step = 0;
    for (const node of nodes) {
      if (node.kind === "folder") walk(node.children, node.test ? node.path : null);
      else out.push({ path: node.path, test, step: test === null ? 0 : (step += 1) });
    }
  };
  walk(buildTree(wb), null);
  return out;
}

/** Verdict des tests, comme `run_tests` du cœur (lot E, R4). */
export function testsOf(items: RunItem[]): RunTest[] {
  const tests: RunTest[] = [];
  for (const item of items) {
    if (item.test === null) continue;
    let test = tests.find((t) => t.path === item.test);
    if (!test) {
      test = {
        path: item.test,
        name: item.test.split("/").at(-1) ?? item.test,
        status: "passed",
        steps: 0,
        passed: 0,
        failedStep: null,
      };
      tests.push(test);
    }
    test.steps += 1;
    if (item.status === "passed") test.passed += 1;
    if ((item.status === "failed" || item.status === "error") && test.failedStep === null) {
      test.failedStep = item.step;
      test.status = "failed";
      const wrong = item.assertions.find((a) => !a.passed && !a.ignored);
      test.failure = {
        stepNumber: item.step,
        step: item.name,
        cause: wrong
          ? `${wrong.target} — ${wrong.message ?? "faux"}`
          : (item.error ?? "Étape en échec."),
      };
    }
    if (item.status === "running" && test.status === "passed") test.status = "running";
  }
  return tests;
}

/** Libellés des codes HTTP des lignes d'un run (réponse gardée, E9). */
const STATUS_TEXTS: Record<number, string> = {
  200: "OK",
  201: "Created",
  204: "No Content",
  409: "Conflict",
  500: "Internal Server Error",
};

/** Exécute un dossier, ou seulement ce que `only` y prend : des requêtes, des tests entiers. */
export function runOf(wb: FakeWorkbench, folder: string, only?: string[], project = ""): RunView {
  const chosen = (path: string): boolean =>
    [[folder], only ?? [""]].every((taken) =>
      taken.some((t) => t === "" || path === t || path.startsWith(`${t}/`)),
    );
  const entries = orderedRequests(wb).filter((r) => chosen(r.path));
  wb.runNumber += 1;
  const stopped = new Set<string>();
  const items: RunItem[] = entries.map(({ path, test, step }) => {
    const request = wb.requests.get(path) as RequestDoc;
    // Une étape après un échec de son test n'est pas jouée (lot E, R3).
    const status =
      test !== null && stopped.has(test) ? "skipped" : (wb.runStatus.get(path) ?? "passed");
    if (test !== null && (status === "failed" || status === "error")) stopped.add(test);
    return {
      path,
      name: request.name,
      method: request.method,
      status,
      httpStatus:
        status === "error" || status === "skipped"
          ? null
          : (wb.runCodes.get(path) ?? (status === "failed" ? 500 : 200)),
      durationMs: status === "skipped" ? null : 12,
      slow: false,
      assertions: structuredClone(wb.runChecks.get(path) ?? []),
      error: status === "error" ? "Variable « x » absente de l'environnement Local." : null,
      test,
      step: test === null ? null : step,
      extracted: [],
      ...runItemFlow(),
      stepId: test === null ? null : stepIdOf(wb, test, path),
      // Une requête à jeu de données compte une fois, avec son détail par cas (R12).
      cases: casesOf(wb, path, status),
    };
  });
  items.push(...uiItems(wb, chosen, stopped));
  items.push(...manualItems(wb, chosen, stopped));
  const ends = playFlows(wb, items);
  const startedAt = (wb.now ?? 0) + wb.runNumber;
  for (const item of items) {
    if (item.status === "skipped" || !wb.requests.has(item.path)) continue;
    wb.statuses[item.path] = {
      passed: item.status === "passed",
      at: wb.now ?? 1,
      ...(item.httpStatus === null ? {} : { httpStatus: item.httpStatus }),
    };
    // E9 : la ligne du run devient la dernière exécution de sa requête, comme un envoi.
    const base = okOutcome();
    const body = wb.runBodies.get(item.path) ?? base.response.body;
    wb.results.set(item.path, {
      projectId: project,
      path: item.path,
      sending: false,
      outcome:
        item.status === "error"
          ? null
          : okOutcome({
              response: {
                ...base.response,
                status: item.httpStatus ?? 200,
                statusText: STATUS_TEXTS[item.httpStatus ?? 200] ?? "",
                body,
                sizeBytes: new TextEncoder().encode(body).length,
                totalMs: item.durationMs ?? 0,
              },
              assertions: structuredClone(item.assertions),
              passed: item.status === "passed",
            }),
      error: item.error,
      receivedAt: startedAt + 4100,
      request: structuredClone(wb.requests.get(item.path) ?? null),
    });
  }
  holdAfterManual(wb, items);
  recordTestEnds(wb, items, ends, wb.now ?? 1);
  const waiting = items.some((i) => i.manual?.waiting === true);
  return {
    id: `run-${String(entries.length)}-${Math.random().toString(36).slice(2, 7)}`,
    number: wb.runNumber,
    folder,
    environment: wb.active,
    concurrency: 8,
    startedAt,
    finishedAt: waiting ? null : startedAt + 4100,
    finished: !waiting,
    cancelled: false,
    contract: null,
    items,
    revision: 1,
    groups: groupsOf(folder, items),
    tests: testsOf(items),
    ends,
  };
}

/** Lignes et fin de chaque test en schéma dont l'exécution est donnée (`flowRuns`). */
function playFlows(wb: FakeWorkbench, items: RunItem[]): TestEnd[] {
  const ends: TestEnd[] = [];
  for (const [test, given] of wb.flowRuns) {
    const at = items.findIndex((i) => i.test === test);
    if (at < 0) continue;
    const played = items.filter((i) => i.test === test);
    const steps = wb.flows.get(test)?.steps ?? [];
    const lines = steps.map((step, index): RunItem => {
      const request = played.find((i) => i.stepId === step.id);
      return {
        path: request?.path ?? `${test}#${step.id}`,
        name: request?.name ?? step.name,
        method: request?.method ?? "GET",
        status: "passed",
        httpStatus: request?.httpStatus ?? null,
        durationMs: request?.durationMs ?? 1,
        slow: false,
        assertions: request?.assertions ?? [],
        error: null,
        test,
        step: index + 1,
        extracted: [],
        ...runItemFlow(),
        kind: step.kind,
        stepId: step.id,
        ...given.items[step.id],
      };
    });
    for (const item of played) items.splice(items.indexOf(item), 1);
    items.splice(at, 0, ...lines);
    ends.push({ test, ...given.end });
  }
  return ends;
}

/** Ce que montre une ligne d'étape manuelle après sa réponse, comme `flow::engine`. */
const MANUAL_STATUS = { passed: "passed", failed: "failed", blocked: "error" } as const;
const MANUAL_LABEL = { passed: "Réussi", failed: "Échec", blocked: "Bloqué" } as const;

/** Applique une réponse à une ligne d'étape manuelle. */
export function answerManual(
  item: RunItem,
  answer: { verdict: "passed" | "failed" | "blocked"; comment: string },
): void {
  const label = MANUAL_LABEL[answer.verdict];
  const comment = answer.comment.trim();
  item.status = MANUAL_STATUS[answer.verdict];
  item.detail = label;
  item.durationMs = 42_000;
  item.error =
    answer.verdict === "passed" ? null : comment === "" ? label : `${label} : ${comment}`;
  if (item.manual) {
    item.manual = { ...item.manual, waiting: false, verdict: answer.verdict, comment };
  }
}

/** Lignes « à venir » d'un test qui attend une réponse : leur issue, rendue avec la réponse. */
const held = new WeakMap<RunItem, RunItem>();

/** Un test joue ses étapes une à une : celles d'après une étape manuelle qui attend sont à venir. */
function holdAfterManual(wb: FakeWorkbench, items: RunItem[]): void {
  for (const asked of items) {
    if (!asked.manual?.waiting) continue;
    for (const item of itemsAfter(wb, items, asked)) {
      held.set(item, structuredClone(item));
      delete item.manual;
      delete item.ui;
      Object.assign(item, { status: "pending", httpStatus: null, durationMs: null, detail: null });
      Object.assign(item, { error: null, assertions: [], extracted: [], cases: [] });
    }
  }
}

/** Lignes du même test après l'étape `asked`, dans l'ordre du schéma. */
function itemsAfter(wb: FakeWorkbench, items: RunItem[], asked: RunItem): RunItem[] {
  const order = wb.flows.get(asked.test ?? "")?.steps.map((s) => s.id) ?? [];
  const rank = (item: RunItem): number => order.indexOf(item.stepId ?? "");
  return items.filter((i) => i.test === asked.test && rank(i) > rank(asked));
}

/** Après la réponse, le test reprend jusqu'à la prochaine étape manuelle, ou s'arrête. */
function resumeAfterManual(wb: FakeWorkbench, items: RunItem[], asked: RunItem): void {
  for (const item of itemsAfter(wb, items, asked)) {
    const played = held.get(item);
    if (!played) continue;
    held.delete(item);
    if (asked.status === "passed") Object.assign(item, played);
    else item.status = "skipped";
  }
  holdAfterManual(wb, items);
}

/** V7 lot D1 : lignes des étapes manuelles des tests du dossier, comme `Runner::manual`. */
function manualItems(
  wb: FakeWorkbench,
  chosen: (path: string) => boolean,
  stopped: Set<string>,
): RunItem[] {
  const lines: RunItem[] = [];
  for (const [test, flow] of wb.flows) {
    if (!chosen(test)) continue;
    flow.steps.forEach((step, index) => {
      if (step.kind !== "manual") return;
      const skipped = stopped.has(test);
      const item: RunItem = {
        path: `${test}#${step.id}`,
        name: step.name,
        method: "GET",
        status: skipped ? "skipped" : "running",
        httpStatus: null,
        durationMs: null,
        slow: false,
        assertions: [],
        error: null,
        test,
        step: index + 1,
        extracted: [],
        ...runItemFlow(),
        kind: "manual",
        stepId: step.id,
        detail: skipped ? null : "en attente d'intervention",
      };
      if (!skipped) {
        item.manual = {
          name: step.name,
          test,
          step: index + 1,
          action: step.action,
          expected: step.expected.replace(/\{\{\s*(\w+)\s*\}\}/g, (_, n: string) =>
            n === "orderId" ? "ord_8F2kQ" : n === "total" ? "59,80" : `{{${n}}}`,
          ),
          waiting: true,
          verdict: null,
          comment: "",
        };
        const given = wb.manualAnswers.get(`${test}#${step.id}`);
        if (given) answerManual(item, given);
        if (item.status === "failed" || item.status === "error") stopped.add(test);
      }
      lines.push(item);
    });
  }
  return lines;
}

/** V6 lot C : lignes des étapes IHM des tests du dossier, comme `Runner::ui` du cœur. */
function uiItems(
  wb: FakeWorkbench,
  chosen: (path: string) => boolean,
  stopped: Set<string>,
): RunItem[] {
  const lines: RunItem[] = [];
  for (const [test, flow] of wb.flows) {
    if (!chosen(test)) continue;
    flow.steps.forEach((step, index) => {
      if (step.kind !== "ui") return;
      const given = wb.uiRuns.get(`${test}#${step.id}`);
      const skipped = stopped.has(test);
      const ui = given?.ui ?? {
        browser: "Chrome 131",
        headless: step.headless,
        actions: step.actions.map(() => ({ ok: true, durationMs: 120 })),
        console: [],
        network: [],
        url: "",
        title: "",
      };
      const status = skipped ? "skipped" : (given?.status ?? "passed");
      if (status === "failed" || status === "error") stopped.add(test);
      const played = ui.actions.filter((a) => a.ok).length;
      lines.push({
        path: `${test}#${step.id}`,
        name: step.name,
        method: "GET",
        status,
        httpStatus: null,
        durationMs: skipped ? null : (given?.durationMs ?? 2300),
        slow: false,
        assertions: [],
        error: given?.error ?? null,
        test,
        step: index + 1,
        extracted: given?.extracted ?? [],
        ...runItemFlow(),
        kind: "ui",
        stepId: step.id,
        detail: `${String(played)}/${String(step.actions.length)} actions`,
        ...(skipped ? {} : { ui }),
      });
    });
  }
  return lines;
}

/** Cas d'une requête à jeu de données dans un run : réussis, sauf le premier si elle échoue. */
function casesOf(wb: FakeWorkbench, path: string, status: RunItem["status"]): RunItem["cases"] {
  const table = wb.datasets.get(path);
  if (!table) return [];
  return table.rows.map((row, index) => {
    const failed = index === 0 && (status === "failed" || status === "error");
    return {
      number: index + 1,
      values: table.columns.map((name, i): [string, string] => [name, row[i] ?? ""]),
      status: failed ? "failed" : "passed",
      httpStatus: failed ? 400 : 200,
      durationMs: 12,
      assertions: failed
        ? [
            {
              id: "s",
              target: "status",
              passed: false,
              message: "attendu 200, reçu 400",
              actual: "400",
              ignored: false,
            },
          ]
        : [],
      error: null,
    };
  });
}

/** Identifiant de l'étape requête d'un fichier dans le schéma de son test (R2). */
function stepIdOf(wb: FakeWorkbench, test: string, path: string): string {
  const file = path.split("/").at(-1) ?? path;
  const stored = wb.flows.get(test)?.steps.find((s) => s.kind === "request" && s.file === file);
  return stored?.id ?? `r:${file}`;
}

/** Champs V4 d'une ligne de run : une requête, sans schéma. */
export function runItemFlow(): Pick<
  RunItem,
  "kind" | "stepId" | "detail" | "branch" | "passes" | "hook" | "folder" | "cases" | "network"
> {
  return {
    network: false,
    kind: "request",
    stepId: null,
    detail: null,
    branch: null,
    passes: 1,
    hook: null,
    folder: null,
    cases: [],
  };
}

/** Onglet d'un test, comme `test_read` du cœur (lot E, TE2). */
export function testView(wb: FakeWorkbench, path: string): TestView {
  const find = (nodes: TreeNode[]): TreeNode | null => {
    for (const node of nodes) {
      if (node.kind !== "folder") continue;
      if (node.path === path) return node;
      const found = find(node.children);
      if (found) return found;
    }
    return null;
  };
  const folder = find(buildTree(wb));
  if (folder?.kind !== "folder") return fail("notFound", "Ce test n'existe plus.");
  const steps: StepView[] = folder.children.flatMap((node) => {
    if (node.kind !== "request") return [];
    const request = wb.requests.get(node.path) as RequestDoc;
    return [stepViewOf(node.path, request)];
  });
  // Un dossier encore vide a déjà son schéma : il se remplit dans son onglet (CG3).
  const flow =
    folder.test || folder.children.length === 0
      ? flowOf(wb, path, steps)
      : { onFailure: "stop" as const, steps: [] };
  // Requêtes des attentes : absentes de l'arborescence (R14), montrées dans le test.
  for (const step of flow.steps) {
    if (step.kind !== "wait" || step.file === undefined) continue;
    const file = `${path}/${step.file}`;
    const request = wb.requests.get(file);
    if (request && !steps.some((s) => s.path === file)) steps.push(stepViewOf(file, request));
  }
  return { path, name: folder.name, test: folder.test, steps, flow, info: infoOf(flow, steps) };
}

/** Étape d'un fichier de requête, comme `tree::step_view`. */
export function stepViewOf(path: string, request: RequestDoc): StepView {
  return {
    path,
    file: path.split("/").at(-1) ?? path,
    name: request.name,
    method: request.method,
    url: request.url,
    extractions: request.extractions.filter((e) => e.enabled).map((e) => e.name),
    invalid: false,
    protocol: request.protocol,
    ...(request.protocol === "soap" ? { soap: request.soap } : {}),
  };
}

/** Schéma d'un test : celui écrit, sinon la liste de ses requêtes (R2, sans les retraits). */
export function flowOf(wb: FakeWorkbench, path: string, steps: StepView[]): Flow {
  const stored = wb.flows.get(path);
  if (stored) {
    const known = new Set(
      stored.steps.map((s) => (s.kind === "request" || s.kind === "wait" ? s.file : null)),
    );
    const added = steps
      .filter((s) => !known.has(s.file))
      .map((s): FlowStep => ({ id: `r:${s.file}`, name: "", kind: "request", file: s.file }));
    return { ...structuredClone(stored), steps: [...structuredClone(stored.steps), ...added] };
  }
  return {
    onFailure: "stop",
    steps: steps.map((s) => ({ id: `r:${s.file}`, name: "", kind: "request", file: s.file })),
  };
}

/**
 * Ce que lit et extrait chaque étape, comme `flow::edit::info` (sans les entrées lues) ; les
 * données disponibles sont celles des étapes d'avant.
 */
export function infoOf(flow: Flow, steps: StepView[]): FlowStepInfo[] {
  const provided = new Map<string, { from: string; source: string }>();
  return flow.steps.map((step) => {
    const request = "file" in step ? steps.find((s) => s.file === step.file) : undefined;
    const extracts = request?.extractions ?? (step.kind === "variable" ? [step.variable] : []);
    const available = [...provided.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([name, { from, source }]) => ({ name, from, source }));
    for (const name of extracts)
      provided.set(name, { from: step.id, source: request ? "extraite" : "valeur" });
    const info: FlowStepInfo = { id: step.id, inputs: [], extracts, available };
    if (step.rewrite) info.rewrite = fakeProposal(step.rewrite.code);
    return info;
  });
}

/**
 * Proposition sans code d'un script Groovy, comme `flow::rewrite::analyze` sur les scripts des
 * tests : une assertion sur `total` (et un renvoi) ; tout autre script se réécrit à la main.
 */
export function fakeProposal(code: string): RewriteProposal {
  if (code.includes("assert total > 0") && !code.includes("times")) {
    const rows: ProposalRow[] = [
      { kind: "Assertion", cells: ["total", "supérieur à", "0"], note: "variable du dossier" },
    ];
    const target = /gotoStepByName\("([^"]+)"\)/.exec(code)?.[1];
    if (target !== undefined)
      rows.push({ kind: "Enchaînement", cells: ["ensuite, aller à l'étape", target] });
    return { covered: rows.length, total: rows.length, rows };
  }
  return { covered: 0, total: 1, rows: [] };
}

/** Écrit une étape « name » de rang `seq` dans le dossier `folder`. */
function writeStep(wb: FakeWorkbench, folder: string, name: string, seq: number): string {
  const slug = name
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .replaceAll(" ", "-");
  const path = `${folder}/${slug}.yml`;
  wb.requests.set(path, createdRequest(name, { seq, assertions: [] }));
  return path;
}

/**
 * Requête créée par Arnod (S13, `tree::new_request`) : son adresse `{{baseUrl}}/` vise le projet,
 * elle hérite donc de son authentification.
 */
export function createdRequest(name: string, overrides: Partial<RequestDoc> = {}): RequestDoc {
  const request = newRequest(name, overrides);
  request.auth.type = "inherit";
  return request;
}

/** V3 lot A : requête GraphQL neuve, comme `Request::graphql` (POST, assertion « pas d'erreurs »). */
export function graphqlRequest(name: string, overrides: Partial<RequestDoc> = {}): RequestDoc {
  const request = createdRequest(name, {
    protocol: "graphql",
    method: "POST",
    url: "{{baseUrl}}/graphql",
    graphql: { query: "query {\n  \n}", variables: "" },
    ...overrides,
  });
  request.assertions.unshift({
    id: "erreurs",
    target: "body.errors",
    operator: "isUndefined",
    value: null,
    origin: "manual",
    enabled: true,
  });
  return request;
}

/** V3 lot C : connexion WebSocket neuve, comme `Request::websocket` (adresse wss://, rien d'autre). */
export function websocketRequest(name: string, overrides: Partial<RequestDoc> = {}): RequestDoc {
  const request = createdRequest(name, {
    protocol: "websocket",
    method: "GET",
    url: "wss://",
    ...overrides,
  });
  request.assertions = [];
  return request;
}

/** V5 lot A : requête SOAP neuve, comme `Request::soap` (POST, enveloppe 1.1, « SOAP Fault absent »). */
export function soapRequest(name: string, overrides: Partial<RequestDoc> = {}): RequestDoc {
  const request = createdRequest(name, {
    protocol: "soap",
    method: "POST",
    url: "{{baseUrl}}",
    body: {
      kind: "xml",
      selected: 0,
      other: "",
      variants: [
        {
          title: "",
          content:
            '<soap:Envelope xmlns:soap="http://schemas.xmlsoap.org/soap/envelope/">\n  <soap:Header/>\n  <soap:Body>\n    \n  </soap:Body>\n</soap:Envelope>\n',
          form: [],
          parts: [],
          file: "",
          contentType: "",
        },
      ],
    },
    ...overrides,
  });
  request.assertions.unshift({
    id: "soap-fault",
    target: "//Fault",
    operator: "isUndefined",
    origin: "manual",
    enabled: true,
  });
  return request;
}

/** Nom qui ressemble à un secret, comme `import::looks_secret` (S9) : portée locale proposée. */
function proposedScope(name: string): "shared" | "local" {
  const key = name.replace(/[^a-z0-9]/gi, "").toLowerCase();
  if (/(url|uri|endpoint|host|path|type|name|header|policy|expiry)$/.test(key)) return "shared";
  const secret =
    ["pwd", "pass", "key", "pin", "jwt", "auth"].includes(key) ||
    /token|password|passwd|secret|apikey|privatekey|accesskey|credential|bearer/.test(key);
  return secret ? "local" : "shared";
}

/** Environnements supprimés, à remettre par « Annuler » (ER1), par jeton. */
const deletedEnvs = new Map<string, FakeWorkbench["envs"]>();

/** Répond aux commandes du premier usage ; `undefined` pour une commande inconnue. */
export function handleWorkbench(
  wb: FakeWorkbench,
  cmd: string,
  args: Record<string, unknown>,
): unknown {
  switch (cmd) {
    case "tree_load": {
      // Sans contrat (le faux cœur des contrats répond quand il y en a) : tout est au référentiel.
      const nodes = buildTree(wb);
      return {
        nodes,
        tests: nodes,
        collapsed: wb.collapsed,
        templates: wb.templates.map(summaryOf),
        sections: [...wb.sections],
      };
    }
    case "tree_set_collapsed":
      wb.collapsed = args.collapsed as string[];
      return null;
    case "tree_set_folder_tags": {
      const tags: string[] = [];
      for (const tag of args.tags as string[]) {
        const clean = tag.trim();
        if (clean !== "" && !tags.some((t) => t.toLowerCase() === clean.toLowerCase()))
          tags.push(clean);
      }
      wb.folderTags.set(String(args.path), tags);
      return null;
    }
    case "tree_create_folder": {
      const parent = String(args.parent);
      const at = (n: string): string => (parent === "" ? n : `${parent}/${n}`);
      // X6 : sans nom, « Nouveau dossier », puis le nom libre suivant (tree::create_folder_named).
      let name = typeof args.name === "string" ? args.name : "Nouveau dossier";
      for (let n = 2; args.name === null && wb.folders.has(at(name)); n += 1)
        name = `Nouveau dossier ${String(n)}`;
      const path = at(name);
      if (wb.folders.has(path)) fail("nameTaken", `Un dossier « ${name} » existe déjà.`);
      wb.folders.add(path);
      return path;
    }
    case "tree_create_request": {
      const folder = String(args.folder);
      const graphql = args.protocol === "graphql";
      const websocket = args.protocol === "websocket";
      const soap = args.protocol === "soap";
      const name =
        (args.name as string | null) ??
        (graphql
          ? "Nouvelle requête GraphQL"
          : websocket
            ? "Nouvelle connexion WebSocket"
            : soap
              ? "Nouvelle requête SOAP"
              : "Nouvelle requête");
      const path = `${folder === "" ? "" : `${folder}/`}${name.toLowerCase().replaceAll(" ", "-")}.yml`;
      if ([...wb.requests.values()].some((r) => r.name.toLowerCase() === name.toLowerCase()))
        fail("nameTaken", `Une requête « ${name} » existe déjà dans ce dossier.`);
      wb.requests.set(
        path,
        graphql
          ? graphqlRequest(name)
          : websocket
            ? websocketRequest(name)
            : soap
              ? soapRequest(name)
              : createdRequest(name),
      );
      return path;
    }
    case "tree_rename": {
      const path = String(args.path);
      const request = wb.requests.get(path);
      if (request) request.name = String(args.name);
      if (!wb.folders.has(path)) return path;
      // Un dossier change de chemin, et tout ce qu'il range avec lui (X6, T5).
      const next = [...path.split("/").slice(0, -1), String(args.name)].join("/");
      if (next !== path && wb.folders.has(next))
        fail("nameTaken", `« ${String(args.name)} » existe déjà dans ce dossier.`);
      const moved = (p: string): string =>
        p === path || p.startsWith(`${path}/`) ? `${next}${p.slice(path.length)}` : p;
      for (const folder of [...wb.folders].filter((f) => moved(f) !== f)) {
        wb.folders.delete(folder);
        wb.folders.add(moved(folder));
      }
      const kept: Map<string, unknown>[] = [
        wb.requests,
        wb.flows,
        wb.hooks,
        wb.folderVars,
        wb.folderTags,
        wb.folderSeq,
      ];
      for (const map of kept) {
        for (const [p, value] of [...map].filter(([p]) => moved(p) !== p)) {
          map.delete(p);
          map.set(moved(p), value);
        }
      }
      for (const book of ["statuses", "testEnds"] as const) {
        wb[book] = Object.fromEntries(
          Object.entries(wb[book]).map(([p, status]) => [moved(p), status]),
        );
      }
      return next;
    }
    case "tree_duplicate": {
      const path = String(args.path);
      const request = wb.requests.get(path) ?? fail("notFound", "Introuvable.");
      const copy = path.replace(".yml", "-copie.yml");
      wb.requests.set(copy, { ...structuredClone(request), name: `${request.name} (copie)` });
      return copy;
    }
    case "tree_move":
      return String(args.path);
    case "request_read":
      return structuredClone(
        wb.requests.get(String(args.path)) ?? fail("notFound", "Introuvable."),
      );
    case "request_save":
      wb.requests.set(String(args.path), clone(args.request as RequestDoc));
      return null;
    case "request_send": {
      const path = args.path as string | null;
      if ("kind" in wb.nextSend) {
        if (path !== null) wb.statuses[path] = { passed: false, at: wb.now ?? 1 };
        throw wb.nextSend;
      }
      const outcome = structuredClone(wb.nextSend);
      if (path !== null) {
        wb.statuses[path] = {
          passed: outcome.passed,
          at: wb.now ?? 1,
          httpStatus: outcome.response.status,
        };
        wb.results.set(path, {
          projectId: String(args.project),
          path,
          sending: false,
          outcome: structuredClone(outcome),
          error: null,
          receivedAt: 1,
          request: clone(args.request as RequestDoc),
        });
      }
      return outcome;
    }
    case "request_statuses":
      return publishedStatuses(wb);
    case "result_ignore_check":
    case "result_unignore_check": {
      const path = String(args.path);
      const result = wb.results.get(path) ?? fail("notFound", "Aucun résultat.");
      const outcome = result.outcome ?? fail("notFound", "Aucun résultat.");
      const check =
        outcome.assertions.find((a) => a.id === args.check) ?? fail("notFound", "Absente.");
      check.ignored = cmd === "result_ignore_check";
      outcome.passed = outcome.assertions.every((a) => a.passed || a.ignored);
      wb.statuses[path] = { passed: outcome.passed, at: 2 };
      return structuredClone(result);
    }
    case "request_cancel":
      return null;
    case "request_result":
      return structuredClone(wb.results.get(String(args.path)) ?? null);
    case "request_example_from_response": {
      const response = args.response as {
        status: number;
        statusText: string;
        headers: [string, string][];
        body: string;
      };
      return {
        name: String(args.name),
        description: "",
        status: response.status,
        statusText: response.statusText,
        headers: response.headers.map(([name, value]) => ({ name, value })),
        bodyKind: response.body === "" ? "none" : "json",
        body: response.body,
      } satisfies Example;
    }
    case "request_propose_assertions":
      return [
        {
          id: "status",
          target: "status",
          operator: "equals",
          value: 200,
          origin: "proposed",
          enabled: true,
        },
      ] satisfies Assertion[];
    case "environments_load":
      return envView(wb);
    case "environment_select":
      wb.active = String(args.name);
      return envView(wb);
    case "environment_save": {
      const env = clone(args.environment as EnvironmentDoc);
      const previous = (args.previous as string | null) ?? null;
      const index = wb.envs.findIndex((e) => e.name === (previous ?? env.name));
      if (index >= 0) wb.envs[index] = env;
      else wb.envs.push(env);
      return envView(wb);
    }
    case "environment_delete": {
      const removed = wb.envs.filter((e) => e.name === args.name);
      const token = `environnement-${String(deletedEnvs.size + 1)}`;
      deletedEnvs.set(token, removed);
      wb.envs = wb.envs.filter((e) => e.name !== args.name);
      return { view: envView(wb), undoToken: token };
    }
    case "environment_create": {
      // Règles du cœur (environment::create) : variables partagées et noms des locales repris,
      // `baseUrl` posée, place dans la chaîne.
      const created = args.environment as NewEnvironment;
      if (wb.envs.some((e) => e.name.toLowerCase() === created.name.toLowerCase()))
        fail("nameTaken", `Un environnement « ${created.name} » existe déjà dans ce projet.`);
      const source = wb.envs.find((e) => e.name === created.copyFrom);
      const variables = (source?.variables ?? []).map((v) => ({ ...v }));
      if (created.baseUrl !== "") {
        const base = variables.find((v) => v.name === "baseUrl");
        if (base) base.value = created.baseUrl;
        else variables.unshift({ name: "baseUrl", value: created.baseUrl });
      }
      const env = {
        name: created.name,
        color: "gray",
        protected: created.protected,
        variables,
        locals: [...(source?.locals ?? [])],
      };
      const at =
        created.after === null ? 0 : wb.envs.findIndex((e) => e.name === created.after) + 1;
      wb.envs.splice(at, 0, env);
      // S10 (environment::selected_on_create) : jamais un environnement protégé.
      if (created.useNow && !created.protected) wb.active = created.name;
      return envView(wb);
    }
    case "environment_copy": {
      // Règles du cœur (environment::copy_from) : un nom pris reçoit un numéro, en fin de chaîne.
      // Le faux cœur n'a qu'une liste d'environnements : l'autre projet a les mêmes.
      const source = clone(wb.envs);
      for (const wanted of args.names as string[]) {
        const env =
          source.find((e) => e.name.toLowerCase() === wanted.toLowerCase()) ??
          fail("invalidRequest", `L'environnement « ${wanted} » n'existe plus.`);
        let name = env.name;
        let n = 2;
        while (wb.envs.some((e) => e.name.toLowerCase() === name.toLowerCase())) {
          name = `${env.name} ${String(n)}`;
          n += 1;
        }
        wb.envs.push({ ...clone(env), name });
      }
      return envView(wb);
    }
    case "environment_usage": {
      // Dernier run gardé, s'il y en a un (Workbench::environment_usage).
      const run = wb.lastRun;
      return run
        ? [
            {
              environment: run.environment,
              number: run.number,
              folder: run.folder,
              contract: run.contract,
              startedAt: run.startedAt,
            },
          ]
        : [];
    }
    case "environment_delete_undo": {
      const removed =
        deletedEnvs.get(String(args.undoToken)) ??
        fail("undoExpired", "Cette suppression ne peut plus être annulée.");
      deletedEnvs.delete(String(args.undoToken));
      wb.envs = [...wb.envs, ...removed];
      return envView(wb);
    }
    case "environments_reorder":
      return envView(wb);
    case "local_set":
      return envView(wb);
    case "variable_scope":
      return proposedScope(String(args.name));
    case "run_start": {
      const run = runOf(wb, String(args.folder), undefined, String(args.project));
      wb.lastRun = run;
      return structuredClone(run);
    }
    case "run_selection": {
      const run = runOf(wb, "", args.paths as string[], String(args.project));
      wb.lastRun = run;
      return structuredClone(run);
    }
    case "run_status":
      return structuredClone(wb.lastRun);
    case "run_cancel":
      return null;
    case "run_manual_answer": {
      const run = wb.lastRun;
      const item = run && run.id === args.run ? run.items[Number(args.index)] : undefined;
      if (!run || !item?.manual?.waiting)
        return fail("notFound", "Cette étape n'attend plus de réponse.");
      answerManual(
        item,
        args.answer as { verdict: "passed" | "failed" | "blocked"; comment: string },
      );
      resumeAfterManual(wb, run.items, item);
      if (!run.items.some((i) => i.manual?.waiting === true)) {
        run.finished = true;
        run.finishedAt = run.startedAt + 4100;
      }
      run.revision += 1;
      run.tests = testsOf(run.items);
      recordTestEnds(wb, run.items, run.ends, wb.now ?? 1);
      return null;
    }
    case "run_retry_failures": {
      const previous = wb.lastRun;
      const bad = (previous?.items ?? []).filter(
        (i) => i.status === "failed" || i.status === "error",
      );
      // Un test en échec est rejoué en entier (lot E, TE5).
      const failed = bad.map((i) => i.test ?? i.path);
      wb.runStatus.clear();
      wb.lastRun = runOf(wb, previous?.folder ?? "", failed);
      return structuredClone(wb.lastRun);
    }
    case "run_last":
      return structuredClone(wb.lastRun);
    case "ui_capture": {
      const file = String(args.file);
      if (file.includes("..")) return fail("notFound", "Capture introuvable.");
      return wb.uiCaptures.get(file) ?? BLANK_CAPTURE;
    }
    case "run_export":
      // E9 : le sélecteur natif choisit où écrire ; `null` si l'utilisateur annule.
      return wb.exportPath === null ? null : `${wb.exportPath}.${String(args.format)}`;
    case "run_ignore_check": {
      const run = wb.lastRun ?? fail("notFound", "Ce run n'existe plus.");
      const item = run.items.find((i) => i.path === args.path) ?? fail("notFound", "Absente.");
      const check =
        item.assertions.find((a) => a.id === args.check) ?? fail("notFound", "Absente.");
      check.ignored = true;
      if (item.status === "failed" && item.assertions.every((a) => a.passed || a.ignored)) {
        item.status = "passed";
      }
      run.revision += 1;
      run.groups = groupsOf(run.folder, run.items);
      if (item.kind === "request")
        wb.statuses[item.path] = { passed: item.status === "passed", at: 2 };
      else if (item.status === "passed") ignoreFailure(wb, item.path);
      return structuredClone(run);
    }
    case "project_last_runs":
      return wb.projectLastRuns;
    // Lot E : tests et étapes.
    case "test_read":
      return testView(wb, String(args.path));
    case "tree_reorder": {
      // Règles du cœur (tree::reorder) : rang de 1 à n, dossiers compris (AM38).
      const order = args.order as string[];
      order.forEach((path, index) => {
        const request = wb.requests.get(path);
        if (request) request.seq = index + 1;
        else if (wb.folders.has(path)) wb.folderSeq.set(path, index + 1);
      });
      return null;
    }
    case "tree_create_test": {
      const parent = String(args.parent);
      // AM37 : un nom saisi sur place ; pris, il est refusé (tree::create_test_named).
      const asked = typeof args.name === "string" ? args.name.trim() : "";
      let name = asked === "" ? "Nouveau test" : asked;
      if (asked !== "" && wb.folders.has(parent === "" ? name : `${parent}/${name}`))
        fail("nameTaken", `« ${name} » existe déjà dans ce dossier.`);
      for (let n = 2; wb.folders.has(parent === "" ? name : `${parent}/${name}`); n += 1)
        name = `Nouveau test ${String(n)}`;
      const folder = parent === "" ? name : `${parent}/${name}`;
      wb.folders.add(folder);
      return { folder, step: writeStep(wb, folder, "Étape 1", 1) };
    }
    case "tree_add_step": {
      const test = String(args.test);
      const steps = testView(wb, test).steps;
      // Les étapes sans rang reçoivent le leur, dans l'ordre actuel (R11).
      steps.forEach((step, index) => {
        const request = wb.requests.get(step.path);
        if (request && request.seq === undefined) request.seq = index + 1;
      });
      return writeStep(wb, test, `Étape ${String(steps.length + 1)}`, steps.length + 1);
    }
    case "request_variable_users": {
      const names = args.names as string[];
      const users: VariableUser[] = [];
      for (const [path, request] of wb.requests) {
        if (path === args.path) continue;
        const text = JSON.stringify([request.url, request.headers, request.body, request.params]);
        const found = names.filter((n) => text.replaceAll(" ", "").includes(`{{${n}}}`));
        if (found.length > 0)
          users.push({
            path,
            name: request.name,
            method: request.method,
            url: request.url,
            variables: found,
          });
      }
      return users;
    }
    default:
      return undefined;
  }
}

/** Résumé d'un template, comme `template::list`. */
export function summaryOf(view: TemplateView): TemplateSummary {
  return {
    path: view.path,
    name: view.name,
    kind: view.kind,
    category: view.category,
    params: view.parameters.length,
    folders: view.folders,
    tests: view.tests,
    assertions: view.assertions,
  };
}
