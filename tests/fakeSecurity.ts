/**
 * Faux cœur des tests de sécurité (V9 lot C, 3.6-a et 3.6-b) : les mêmes natures que
 * `core/src/security/` (contrôles tirés des opérations du contrat), avec un résultat fixe :
 * l'accès à la ressource d'un autre et les en-têtes donnent un constat, le reste réussit.
 * Un environnement protégé refuse sans confirmation (R5).
 */
import type {
  AnomalyProposal,
  CommandError,
  SecurityCheckKind,
  SecurityKindPlan,
  SecurityPlan,
  SecurityReport,
  SecurityResult,
} from "@/types/ipc";

import { newPlaceOf } from "./fakeAnomalies";
import type { FakeContracts } from "./fakeContracts";
import type { FakeRecette } from "./fakeRecette";
import type { FakeWorkbench } from "./fakeWorkbench";

export interface FakeSecurity {
  /** Résultats gardés par projet, le plus récent en tête. */
  reports: Map<string, SecurityReport[]>;
  /** Dernier export demandé (format). */
  exported: string | null;
}

export function createFakeSecurity(): FakeSecurity {
  return { reports: new Map(), exported: null };
}

const fail = (kind: CommandError["kind"], message: string): never => {
  throw { kind, message } satisfies CommandError;
};

const LABEL: Record<SecurityCheckKind, string> = {
  noAuth: "Accès sans jeton",
  badToken: "Jeton invalide ou expiré",
  headers: "En-têtes de sécurité",
  injection: "Injections",
  idor: "Accès à la ressource d'un autre",
};
const RULE: Record<SecurityCheckKind, string> = {
  noAuth: "chaque opération protégée doit répondre 401 ou 403",
  badToken: "un jeton altéré doit être refusé",
  headers: "HSTS, X-Content-Type-Options, CORS sans « * » avec cookies",
  injection: "SQL, script et chemin dans les champs texte : jamais de 500 ni de reflet",
  idor: "un identifiant voisin doit être refusé (404 ou 403)",
};
const ORDER: SecurityCheckKind[] = ["noAuth", "badToken", "headers", "injection", "idor"];

interface Op {
  key: string;
  method: string;
  path: string;
}

function operations(contracts: FakeContracts, contract: string): Op[] {
  const c =
    contracts.files.get(contract) ?? fail("notFound", "Ce contrat n'existe plus dans le projet.");
  if (c.wsdl === true)
    fail("invalidRequest", "Les contrôles de sécurité se tirent d'un contrat OpenAPI.");
  return c.operations.map((o) => ({ key: o.key, method: o.method, path: o.path }));
}

function counts(ops: Op[]): Record<SecurityCheckKind, number> {
  const isProtected = (o: Op) => o.path !== "/health";
  const protectedOps = ops.filter(isProtected).length;
  return {
    noAuth: protectedOps,
    badToken: protectedOps,
    headers: ops.filter((o) => o.method === "GET").length,
    injection: ops.filter((o) => ["POST", "PUT", "PATCH"].includes(o.method)).length * 2,
    idor: ops.filter((o) => o.method === "GET" && /[{:]/.test(o.path)).length,
  };
}

function title(contracts: FakeContracts, contract: string): string {
  return contracts.files.get(contract)?.name ?? contract;
}

function plan(
  s: FakeSecurity,
  contracts: FakeContracts,
  wb: FakeWorkbench,
  project: string,
  contract: string,
  environment: string,
): SecurityPlan {
  const n = counts(operations(contracts, contract));
  const kinds: SecurityKindPlan[] = ORDER.filter((k) => n[k] > 0).map((kind) => ({
    kind,
    label: LABEL[kind],
    rule: RULE[kind],
    count: n[kind],
  }));
  const last = (s.reports.get(project) ?? []).find((r) => r.contract === contract);
  return {
    contract,
    title: title(contracts, contract),
    environment,
    protected: wb.envs.find((e) => e.name === environment)?.protected === true,
    kinds,
    total: kinds.reduce((t, k) => t + k.count, 0),
    ...(last ? { last } : {}),
  };
}

function run(
  s: FakeSecurity,
  contracts: FakeContracts,
  wb: FakeWorkbench,
  args: Record<string, unknown>,
): SecurityReport {
  const project = args.project as string;
  const contract = args.contract as string;
  const environment = args.environment as string;
  const kinds = args.kinds as SecurityCheckKind[];
  if (kinds.length === 0) fail("invalidRequest", "Cochez au moins une nature de contrôles.");
  const ops = operations(contracts, contract);
  const isProtected = wb.envs.find((e) => e.name === environment)?.protected === true;
  if (isProtected && args.confirmed !== true)
    fail(
      "protectedEnvironment",
      `« ${environment} » est protégé : les contrôles écrivent des données de test.`,
    );
  const n = counts(ops);
  const idorOp = ops.find((o) => o.method === "GET" && /[{:]/.test(o.path));
  const results: SecurityResult[] = ORDER.filter((k) => kinds.includes(k) && n[k] > 0).map(
    (kind): SecurityResult => {
      const base = { kind, label: LABEL[kind], count: n[kind] };
      if (kind === "idor" && idorOp)
        return {
          ...base,
          target: idorOp.key,
          mark: "failed",
          detail: "200 sur l'identifiant voisin : la ressource d'un autre est lue",
          severity: "high",
          operation: idorOp.key,
          exchange: {
            title: `${idorOp.key} · identifiant voisin`,
            request: `GET ${idorOp.path.replace(/\{[^}]+\}|:\w+/, "2")}\nAuthorization: Bearer ••••`,
            response: 'HTTP/1.1 200 OK\nContent-Type: application/json\n\n{"id": 2}',
          },
        };
      if (kind === "headers")
        return {
          ...base,
          target: "toutes",
          mark: "failed",
          detail: "X-Content-Type-Options absent",
          severity: "medium",
          exchange: {
            title: "En-têtes de la réponse",
            request: `${ops.find((o) => o.method === "GET")?.key ?? "GET /"}\nAuthorization: Bearer ••••`,
            response: "HTTP/1.1 200 OK\nContent-Type: application/json",
          },
        };
      const plural = n[kind] > 1 ? "s" : "";
      return {
        ...base,
        target:
          kind === "injection"
            ? `${String(n[kind])} champ${plural}`
            : `${String(n[kind])} opération${plural}`,
        mark: "passed",
        detail: kind === "injection" ? "ni 500 ni reflet" : "401 partout",
      };
    },
  );
  results.sort((a, b) => Number(b.mark === "failed") - Number(a.mark === "failed"));
  const list = s.reports.get(project) ?? [];
  const report: SecurityReport = {
    id: `securite-${String(list.length + 1)}`,
    contract,
    title: title(contracts, contract),
    environment,
    at: Date.UTC(2026, 11, 9, 10, 4, 0),
    durationMs: 4200,
    results,
    failed: results.filter((r) => r.mark === "failed").length,
    total: results.reduce((t, r) => t + r.count, 0),
    cleaned: kinds.includes("injection") ? n.injection / 2 : 0,
  };
  s.reports.set(project, [report, ...list].slice(0, 20));
  return report;
}

function proposal(
  s: FakeSecurity,
  recette: FakeRecette,
  project: string,
  id: string,
  kind: SecurityCheckKind,
): AnomalyProposal {
  const report =
    (s.reports.get(project) ?? []).find((r) => r.id === id) ??
    fail("notFound", "Ce résultat n'est plus gardé sur le poste.");
  const finding =
    report.results.find((r) => r.kind === kind && r.mark === "failed") ??
    fail("invalidRequest", "Ce contrôle n'a pas de constat.");
  const versions = (recette.products[project] ?? []).flatMap((p) =>
    p.versions.map((v) => ({ product: p.id, version: v.id, label: `${p.name} ${v.number}` })),
  );
  const first = versions.at(-1);
  return {
    draft: {
      title: `${finding.label} : ${finding.detail}`,
      severity: finding.severity === "high" ? "blocking" : "major",
      assignee: "",
      product: first?.product ?? "",
      version: first?.version ?? "",
      environment: report.environment,
      origin: {
        request: "",
        test: null,
        name: `Sécurité · ${report.title}`,
        executedAt: "2026-12-09T10:04:00",
        endpoint: finding.operation ?? null,
        contract: report.contract,
        requirement: null,
      },
      expected: [RULE[kind]],
      obtained: [finding.detail],
    },
    versions,
    newPlace: newPlaceOf(recette.products[project] ?? []),
    attachments: [],
    existing: null,
  };
}

/** Commandes `security_*` ; `undefined` pour les autres. */
export function handleSecurity(
  s: FakeSecurity,
  contracts: FakeContracts,
  wb: FakeWorkbench,
  recette: FakeRecette,
  cmd: string,
  args: Record<string, unknown>,
): unknown {
  switch (cmd) {
    case "security_plan":
      return plan(
        s,
        contracts,
        wb,
        args.project as string,
        args.contract as string,
        args.environment as string,
      );
    case "security_run":
      return run(s, contracts, wb, args);
    case "security_export":
      s.exported = args.format as string;
      return `securite.${String(args.format)}`;
    case "security_anomaly_proposal":
      return proposal(
        s,
        recette,
        args.project as string,
        args.id as string,
        args.kind as SecurityCheckKind,
      );
    default:
      return undefined;
  }
}
