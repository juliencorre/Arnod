/**
 * Faux cœur des mocks (V5 lot D, docs/plan-v5.md, MK1 à MK3) : mocks déclarés par projet, mocks
 * en cours, journaux. En mémoire, sans serveur : la simulation (rapprochement, règles, réponse)
 * est testée côté Rust (`core/src/mock/tests.rs`). Il reproduit la forme des réponses du cœur.
 */
import type {
  CommandError,
  MockCall,
  MockEndpoint,
  MockProposal,
  MockSpec,
  MockView,
  RunningMock,
} from "@/types/ipc";

import type { FakeContracts } from "./fakeContracts";

/** Endpoint décrit par un contrat (sans les réglages du mock). */
export type FakeMockEndpoint = Pick<MockEndpoint, "key" | "method" | "path" | "summary"> & {
  status: number;
  example: boolean;
};

export interface FakeMockContract {
  title: string;
  version: string;
  /** Chemin de base des serveurs du contrat (`/v1`). */
  prefix: string;
  endpoints: FakeMockEndpoint[];
}

export interface FakeMocks {
  /** Contrats connus des mocks, par chemin. */
  contracts: Record<string, FakeMockContract>;
  /** Mocks déclarés, par projet puis nom. */
  specs: Record<string, Record<string, MockSpec>>;
  /** Mocks en cours : `projet::nom` → démarré à. */
  running: Map<string, number>;
  /** Journaux, par `projet::nom`. */
  journals: Record<string, MockCall[]>;
  /** Ports pris par d'autres programmes. */
  taken: Set<number>;
  /** Environnement proposé (« Local ») et variable qui pointe sur le service. */
  environment: string | null;
  variable: string;
  /** Adresses ouvertes par « Ouvrir ↗ ». */
  opened: string[];
}

export function createFakeMocks(): FakeMocks {
  return {
    contracts: {},
    specs: {},
    running: new Map(),
    journals: {},
    taken: new Set(),
    environment: "Local",
    variable: "paiementsUrl",
    opened: [],
  };
}

const fail = (kind: CommandError["kind"], message: string): never => {
  throw { kind, message } satisfies CommandError;
};

const key = (project: string, name: string): string => `${project}::${name}`;

/** Contrat « API Paiements » (comme `core/src/mock/fixtures/api-paiements.yaml`). */
export const PAIEMENTS = "contracts/api-paiements.yaml";

export const PAIEMENTS_CONTRACT: FakeMockContract = {
  title: "API Paiements",
  version: "1.2.0",
  prefix: "/v1",
  endpoints: [
    {
      key: "POST /payments",
      method: "POST",
      path: "/payments",
      summary: "Créer un paiement",
      status: 201,
      example: true,
    },
    {
      key: "GET /payments/{id}",
      method: "GET",
      path: "/payments/{id}",
      summary: "Lire un paiement",
      status: 200,
      example: true,
    },
    {
      key: "POST /payments/{id}/refund",
      method: "POST",
      path: "/payments/{id}/refund",
      summary: "Rembourser",
      status: 200,
      example: true,
    },
  ],
};

function urlOf(spec: MockSpec, contract: FakeMockContract | undefined): string {
  return `http://localhost:${String(spec.port)}${contract?.prefix ?? ""}`;
}

export function mockView(fm: FakeMocks, project: string, name: string): MockView {
  const spec = fm.specs[project]?.[name] ?? fail("notFound", `Le mock « ${name} » n'existe pas.`);
  const contract = fm.contracts[spec.contract];
  const k = key(project, name);
  const calls = fm.journals[k] ?? [];
  const since = fm.running.get(k);
  const endpoints: MockEndpoint[] = (contract?.endpoints ?? []).map((e) => ({
    ...e,
    delay: spec.endpoints[e.key]?.delay ?? 0,
    rules: spec.endpoints[e.key]?.rules ?? [],
    calls: calls.filter((c) => c.endpoint === e.key).length,
  }));
  return {
    name,
    spec: structuredClone(spec),
    contractTitle: contract?.title ?? spec.contract,
    contractVersion: contract?.version ?? "",
    ...(contract ? {} : { error: `Le contrat ${spec.contract} est introuvable.` }),
    url: urlOf(spec, contract),
    running: since !== undefined,
    ...(since !== undefined ? { since } : {}),
    endpoints,
    calls: calls.length,
    usedBy:
      spec.environment !== undefined && spec.variable !== undefined
        ? [{ environment: spec.environment, variable: spec.variable }]
        : [],
  };
}

export function runningMocks(fm: FakeMocks): RunningMock[] {
  return [...fm.running.entries()].map(([k, since]) => {
    const [project = "", name = ""] = k.split("::");
    const spec = fm.specs[project]?.[name];
    const port = spec?.port ?? 0;
    return {
      project,
      name,
      port,
      url: spec ? urlOf(spec, fm.contracts[spec.contract]) : "",
      since,
      calls: (fm.journals[k] ?? []).length,
    };
  });
}

function portTaken(fm: FakeMocks, port: number, except?: string): boolean {
  if (fm.taken.has(port)) return true;
  for (const k of fm.running.keys()) {
    if (k === except) continue;
    const [project = "", name = ""] = k.split("::");
    if (fm.specs[project]?.[name]?.port === port) return true;
  }
  return false;
}

function freePort(fm: FakeMocks, project: string): number {
  const used = new Set(Object.values(fm.specs[project] ?? {}).map((s) => s.port));
  let port = 4010;
  while (used.has(port) || portTaken(fm, port)) port++;
  return port;
}

function call(fm: FakeMocks, project: string, name: string, id: number): MockCall {
  return (
    (fm.journals[key(project, name)] ?? []).find((c) => c.id === id) ??
    fail("notFound", "Cet appel n'est plus dans le journal.")
  );
}

/** Chemin d'un endpoint tiré d'un appel : sans le préfixe, un identifiant devient `{id}`. */
function endpointPath(contract: FakeMockContract | undefined, path: string): string {
  const bare = (path.split("?")[0] ?? "").replace(contract?.prefix ?? "", "") || "/";
  return bare
    .split("/")
    .map((s) => (/^\d+$|^[a-z]+_[A-Za-z0-9]+$/.test(s) ? "{id}" : s))
    .join("/");
}

/**
 * Commandes `mock_*` ; `undefined` pour une autre commande. `emit` diffuse un évènement du cœur
 * (`arnod://mocks`).
 */
export function handleMocks(
  fm: FakeMocks,
  contracts: FakeContracts,
  cmd: string,
  args: Record<string, unknown>,
  emit: (event: string, payload: unknown) => void,
): unknown {
  if (!cmd.startsWith("mock_")) return undefined;
  const project = typeof args.project === "string" ? args.project : "";
  const name = typeof args.name === "string" ? args.name : "";
  const k = key(project, name);
  const announce = (): void => {
    emit("arnod://mocks", runningMocks(fm));
  };
  const start = (): void => {
    const spec = fm.specs[project]?.[name] ?? fail("notFound", `Le mock « ${name} » n'existe pas.`);
    if (!fm.contracts[spec.contract])
      fail("notFound", `Le contrat ${spec.contract} est introuvable.`);
    if (portTaken(fm, spec.port, k)) {
      fail("invalidRequest", `Le port ${String(spec.port)} est déjà pris par un autre programme.`);
    }
    fm.running.set(k, Date.now());
    fm.journals[k] = [];
  };
  switch (cmd) {
    case "mock_list":
      return Object.keys(fm.specs[project] ?? {})
        .sort()
        .map((n) => mockView(fm, project, n));
    case "mock_running":
      return runningMocks(fm);
    case "mock_proposal": {
      const path = String(args.contract);
      const contract = fm.contracts[path];
      const title = contract?.title ?? contracts.files.get(path)?.name ?? path;
      if (!contract) fail("invalidRequest", `Le contrat « ${title} » ne décrit aucune opération.`);
      const port = freePort(fm, project);
      const proposal: MockProposal = {
        name: title.replace(/^API\s+/i, ""),
        contract: path,
        contractTitle: title,
        contractVersion: contract?.version ?? "",
        port,
        endpoints: (contract?.endpoints ?? []).map((e) => ({
          ...e,
          delay: 0,
          rules: [],
          calls: 0,
        })),
        ...(fm.environment !== null ? { environment: fm.environment } : {}),
        variable: fm.variable,
        url: `http://localhost:${String(port)}${contract?.prefix ?? ""}`,
      };
      return proposal;
    }
    case "mock_port_free":
      return !portTaken(fm, Number(args.port));
    case "mock_create": {
      const create = args.create as {
        name: string;
        contract: string;
        port: number;
        environment: string | null;
        variable: string | null;
      };
      const n = create.name.trim();
      if (n === "") fail("invalidName", "Donnez un nom au mock.");
      const specs = (fm.specs[project] ??= {});
      if (Object.keys(specs).some((s) => s.toLowerCase() === n.toLowerCase())) {
        fail("nameTaken", `Un mock « ${n} » existe déjà dans ce projet.`);
      }
      specs[n] = {
        contract: create.contract,
        port: create.port,
        ...(create.environment !== null ? { environment: create.environment } : {}),
        ...(create.variable !== null ? { variable: create.variable } : {}),
        endpoints: {},
      };
      if (args.start === true) {
        const kk = key(project, n);
        if (portTaken(fm, create.port, kk)) {
          fail("invalidRequest", `Le port ${String(create.port)} est déjà pris.`);
        }
        fm.running.set(kk, Date.now());
        fm.journals[kk] = [];
        announce();
      }
      return mockView(fm, project, n);
    }
    case "mock_start":
      start();
      announce();
      return mockView(fm, project, name);
    case "mock_stop":
      fm.running.delete(k);
      announce();
      return mockView(fm, project, name);
    case "mock_restart":
      fm.running.delete(k);
      start();
      announce();
      return mockView(fm, project, name);
    case "mock_stop_all":
      fm.running.clear();
      announce();
      return null;
    case "mock_open": {
      const view = mockView(fm, project, name);
      fm.opened.push(view.url);
      return null;
    }
    case "mock_save": {
      (fm.specs[project] ??= {})[name] = structuredClone(args.spec as MockSpec);
      return mockView(fm, project, name);
    }
    case "mock_delete": {
      const spec =
        fm.specs[project]?.[name] ?? fail("notFound", `Le mock « ${name} » n'existe pas.`);
      delete fm.specs[project]?.[name];
      if (fm.running.delete(k)) announce();
      return spec;
    }
    case "mock_journal":
      return structuredClone(fm.journals[k] ?? []);
    case "mock_journal_clear":
      fm.journals[k] = [];
      announce();
      return null;
    case "mock_rule_from_call": {
      const c = call(fm, project, name, Number(args.call));
      const spec = fm.specs[project]?.[name] ?? fail("notFound", "Ce mock n'existe plus.");
      if (c.endpoint === undefined) fail("invalidRequest", "Cet appel ne vise aucun endpoint.");
      const endpoint = (spec.endpoints[c.endpoint ?? ""] ??= { delay: 0, rules: [] });
      let field = "body";
      try {
        const parsed = JSON.parse(c.requestBody) as Record<string, unknown>;
        const first = Object.entries(parsed).find(([, v]) => typeof v !== "object");
        if (first) {
          const value = first[1] as string | number | boolean;
          endpoint.rules.push({
            when: { target: `body.${first[0]}`, operator: "equals", value },
            status: c.status,
            body: c.responseBody,
            note: "",
          });
          return mockView(fm, project, name);
        }
      } catch {
        field = "body";
      }
      endpoint.rules.push({
        when: { target: field, operator: "contains", value: c.requestBody.slice(0, 40) },
        status: c.status,
        body: c.responseBody,
        note: "",
      });
      return mockView(fm, project, name);
    }
    case "mock_curl": {
      const c = call(fm, project, name, Number(args.call));
      const view = mockView(fm, project, name);
      const origin = view.url.replace(/^(https?:\/\/[^/]+).*$/, "$1");
      const body = c.requestBody === "" ? "" : ` -d '${c.requestBody}'`;
      return `curl -X ${c.method} '${origin}${c.path}'${body}`;
    }
    case "mock_endpoint_path": {
      const c = call(fm, project, name, Number(args.call));
      const spec = fm.specs[project]?.[name];
      return endpointPath(spec ? fm.contracts[spec.contract] : undefined, c.path);
    }
    case "mock_add_endpoint": {
      const spec = fm.specs[project]?.[name] ?? fail("notFound", "Ce mock n'existe plus.");
      const contract = fm.contracts[spec.contract] ?? fail("notFound", "Contrat introuvable.");
      const method = String(args.method).toUpperCase();
      const path = String(args.path);
      const kk = `${method} ${path}`;
      if (contract.endpoints.some((e) => e.key === kk)) {
        fail("nameTaken", `Le contrat décrit déjà ${kk}.`);
      }
      const summary = typeof args.summary === "string" ? args.summary : "";
      contract.endpoints.push({
        key: kk,
        method,
        path,
        ...(summary !== "" ? { summary } : {}),
        status: 200,
        example: false,
      });
      return mockView(fm, project, name);
    }
    default:
      return undefined;
  }
}

/** Appel d'un journal, rempli par défaut comme un `POST /v1/payments` réussi. */
export function mockCall(id: number, over: Partial<MockCall> = {}): MockCall {
  return {
    id,
    at: Date.UTC(2026, 11, 9, 9, 58, id),
    method: "POST",
    path: "/v1/payments",
    endpoint: "POST /payments",
    hasRules: true,
    status: 201,
    statusText: "Created",
    duration: 3,
    requestHeaders: [{ name: "content-type", value: "application/json" }],
    requestBody: '{"amount":42.5,"currency":"EUR"}',
    responseHeaders: [{ name: "content-type", value: "application/json" }],
    responseBody: '{"id":"pay_7Hq2","status":"accepted","amount":42.5}',
    ...over,
  };
}

/**
 * Mock « Paiements » du projet : contrat « API Paiements », règle de plafond sur
 * `POST /payments`, pointé par `paiementsUrl` de « Local ». `running` le démarre avec un journal ;
 * `mock: false` ne pose que le contrat.
 */
export function seedPaiements(
  fm: FakeMocks,
  contracts: FakeContracts,
  project: string,
  options: { running?: boolean; mock?: boolean } = {},
): void {
  fm.contracts[PAIEMENTS] = structuredClone(PAIEMENTS_CONTRACT);
  contracts.files.set(PAIEMENTS, {
    name: "API Paiements",
    version: "1.2.0",
    source: "openapi: 3.1.0\ninfo:\n  title: API Paiements\n  version: 1.2.0\n",
    operations: PAIEMENTS_CONTRACT.endpoints.map((e) => ({
      key: e.key,
      method: e.method,
      path: e.path,
      summary: e.summary ?? null,
      tag: "payments",
    })),
  });
  if (options.mock === false) return;
  (fm.specs[project] ??= {}).Paiements = {
    contract: PAIEMENTS,
    port: 4010,
    environment: "Local",
    variable: "paiementsUrl",
    endpoints: {
      "POST /payments": {
        delay: 0,
        rules: [
          {
            when: { target: "body.amount", operator: "greaterThan", value: 1000 },
            status: 402,
            body: '{"code":"PLAFOND","message":"Montant au-delà du plafond"}',
            note: "Paiement refusé · plafond",
          },
          {
            when: { target: "body.currency", operator: "notEquals", value: "EUR" },
            status: 422,
            body: '{"code":"DEVISE","message":"Devise non prise en charge"}',
            note: "Devise refusée",
          },
        ],
      },
      "GET /payments/{id}": { delay: 120, rules: [] },
    },
  };
  if (options.running !== true) return;
  const k = key(project, "Paiements");
  fm.running.set(k, Date.UTC(2026, 11, 9, 9, 52, 0));
  const missing = mockCall(4, {
    path: "/v1/payments/pay_7Hq2/capture",
    hasRules: false,
    status: 404,
    statusText: "Not Found",
    requestBody: "",
    responseBody: '{"erreur":"Non simulé","simulés":["POST /payments","GET /payments/{id}"]}',
    origin: "Capturer le paiement",
  });
  delete missing.endpoint;
  fm.journals[k] = [
    mockCall(1, { origin: "Payer la commande" }),
    mockCall(2, {
      method: "GET",
      path: "/v1/payments/pay_7Hq2",
      endpoint: "GET /payments/{id}",
      hasRules: false,
      status: 200,
      statusText: "OK",
      duration: 124,
      requestBody: "",
      origin: "Lire le paiement",
    }),
    mockCall(3, {
      requestBody: '{"amount":1500,"currency":"EUR"}',
      rule: 1,
      status: 402,
      statusText: "Payment Required",
      responseBody: '{"code":"PLAFOND","message":"Montant au-delà du plafond"}',
      origin: "Paiement au-delà du plafond",
    }),
    missing,
  ];
}
