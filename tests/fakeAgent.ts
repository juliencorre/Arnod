/**
 * Faux cœur de l'agent (V9 lot A, 4.10-a à 4.10-e) : clé et réglages du poste, générations
 * (propositions de la maquette), création des tests dans le faux référentiel avec « Annuler »,
 * analyse d'un échec et assertion corrigée. Rien ne part : les réponses de Claude sont écrites
 * ici, comme celles du faux serveur des e2e (`e2e/fakeClaude.ts`).
 */
import type {
  AgentCreated,
  AgentPrefs,
  AgentView,
  Analysis,
  CommandError,
  Generation,
  Proposal,
  ProposalGroup,
  ProposedAssertion,
  ProposedStep,
  Scalar,
} from "@/types/ipc";

import { newRequest, type FakeWorkbench } from "./fakeWorkbench";

export interface FakeAgent {
  prefs: AgentPrefs;
  /** Clé gardée ; `null` : aucune. */
  key: string | null;
  /** Sans coffre : la clé reste pour la session. */
  vault: boolean;
  generations: Map<string, Generation>;
  undo: Map<string, { project: string; folders: string[]; paths: string[] }>;
  /** Propositions rendues par la prochaine génération (sinon celles de la maquette). */
  proposals: Proposal[] | null;
  analysis: Omit<Analysis, "path"> | null;
  last: number;
}

const MODELS = [
  { id: "claude-opus-5-5", label: "Claude Opus 5.5" },
  { id: "claude-sonnet-5-5", label: "Claude Sonnet 5.5" },
];

function step(
  name: string,
  method: string,
  path: string,
  body: string,
  checks: [string, string, string][],
  extract: [string, string][] = [],
): ProposedStep {
  return {
    name,
    method,
    path,
    body,
    assertions: checks.map(([target, operator, value]) => ({ target, operator, value })),
    extractions: extract.map(([name, source]) => ({ name, source })),
  };
}

function proposal(
  n: number,
  name: string,
  kind: string,
  criterion: string,
  steps: ProposedStep[],
  intent = "",
): Proposal {
  const op = (s: ProposedStep): string =>
    `${s.method} ${s.path.replace(/\{\{([^}]+)\}\}/g, (_, v: string) => `{${v.split(".").at(-1) ?? v}}`)}`;
  const first = steps[0];
  const checks = (first?.assertions ?? [])
    .map((a) =>
      a.operator === "exists"
        ? `${a.target} existe`
        : `${a.target} ${a.operator === "contains" ? "contient" : "="} ${a.value}`,
    )
    .join(" · ");
  return {
    id: `P${String(n)}`,
    name,
    intent,
    kind,
    criterion,
    steps,
    route: steps.map(op).join(" → "),
    checks,
  };
}

/** Les propositions de 4.10-b. */
export function contractProposals(): Proposal[] {
  return [
    proposal(
      1,
      "Créer une commande valide",
      "nominal",
      "",
      [
        step(
          "Créer",
          "POST",
          "/orders",
          '{ "items": [{ "sku": "{{sku}}", "qty": 2 }] }',
          [
            ["status", "equals", "201"],
            ["body.id", "exists", ""],
            ["body.total", "equals", "59.90"],
          ],
          [["order.id", "body.id"]],
        ),
        step("Relire", "GET", "/orders/{{order.id}}", "", [
          ["status", "equals", "200"],
          ["body.status", "equals", "pending"],
        ]),
      ],
      "Le cas nominal : la commande créée se relit telle quelle.",
    ),
    proposal(2, "Refuser une quantité nulle", "erreur", "", [
      step("Créer", "POST", "/orders", '{ "items": [{ "sku": "{{sku}}", "qty": 0 }] }', [
        ["status", "equals", "400"],
        ["body.error", "contains", "qty"],
      ]),
    ]),
    proposal(3, "Annuler une commande payée", "enchaînement", "", [
      step(
        "Créer",
        "POST",
        "/orders",
        '{ "items": [{ "sku": "{{sku}}", "qty": 1 }] }',
        [["status", "equals", "201"]],
        [["order.id", "body.id"]],
      ),
      step("Annuler", "POST", "/orders/{{order.id}}/cancel", "", [["status", "equals", "409"]]),
    ]),
    proposal(4, "Lire une commande inconnue", "erreur", "", [
      step("Lire", "GET", "/orders/inconnue", "", [["status", "equals", "404"]]),
    ]),
  ];
}

/** Les propositions de 4.10-c, par critère de EX-PAI-012. */
export function requirementProposals(): Proposal[] {
  const pay = (amount: string, installments: number, expected: string): ProposedStep =>
    step(
      "Payer",
      "POST",
      "/payments",
      `{ "orderId": "{{orderId}}", "amount": ${amount}, "installments": ${String(installments)} }`,
      [["status", "equals", expected]],
      expected === "201" ? [["payment.id", "body.id"]] : [],
    );
  return [
    proposal(1, "Payer en 3 échéances", "nominal", "C1", [pay("150.00", 3, "201")]),
    proposal(2, "Refuser 5 échéances", "erreur", "C1", [pay("150.00", 5, "422")]),
    proposal(3, "Refuser une commande de 99,99 €", "erreur", "C2", [pay("99.99", 3, "422")]),
    proposal(4, "Échéances égales au montant TTC", "enchaînement", "C3", [
      pay("150.00", 3, "201"),
      step("Lire l'échéancier", "GET", "/payments/{{payment.id}}/schedule", "", [
        ["status", "equals", "200"],
        ["body.total", "equals", "150.00"],
      ]),
    ]),
  ];
}

export const MAQUETTE_ANALYSIS: Omit<Analysis, "path"> = {
  category: "product",
  confidence: "high",
  title: "Une commande payée a été annulée",
  explanation:
    "Le contrat dit qu'une commande payée ne s'annule pas (409). Le service a répondu 200 et l'a annulée : body.status = \"cancelled\".",
  expected: "status = 409",
  obtained: "200 · « cancelled »",
  history: "réussi aux 6 envois précédents",
  suggestions: [
    { kind: "anomaly", label: "Créer une anomalie", assertion: null },
    {
      kind: "fixAssertion",
      label: "C'est le test : attendre 200",
      assertion: { target: "status", operator: "equals", value: "200" },
    },
    { kind: "rerun", label: "Relancer", assertion: null },
  ],
  sent: "Envoyé à Claude : l'étape, la requête et la réponse masquées, l'opération du contrat, l'historique de l'étape.",
  model: "Claude Opus 5.5",
};

export function createFakeAgent(): FakeAgent {
  return {
    prefs: { model: "claude-opus-5-5", effort: "high" },
    key: null,
    vault: true,
    generations: new Map(),
    undo: new Map(),
    proposals: null,
    analysis: null,
    last: 0,
  };
}

const fail = (kind: CommandError["kind"], message: string): never => {
  throw { kind, message } satisfies CommandError;
};

function view(ag: FakeAgent): AgentView {
  const key = ag.key;
  return {
    prefs: { ...ag.prefs },
    models: MODELS,
    modelLabel: MODELS.find((m) => m.id === ag.prefs.model)?.label ?? ag.prefs.model,
    key: key === null ? "missing" : ag.vault ? "vault" : "session",
    keyHint: key === null ? "" : `${key.slice(0, 7)}…${key.slice(-4)}`,
  };
}

function requireKey(ag: FakeAgent): void {
  if (ag.key === null)
    fail("invalidRequest", "Ajoutez d'abord la clé de l'API Anthropic dans Préférences › Agent.");
}

function matches(method: string, path: string, key: string): boolean {
  const [m, p] = key.split(" ");
  if (m !== method || p === undefined) return false;
  const ours = path.split("/");
  const theirs = p.split("/");
  return (
    ours.length === theirs.length &&
    ours.every((s, i) => s === theirs[i] || /^\{.*\}$/.test(theirs[i] ?? ""))
  );
}

function keep(ag: FakeAgent, g: Omit<Generation, "id">): Generation {
  ag.last += 1;
  const generation = { ...g, id: `gen-${String(ag.last)}` };
  ag.generations.set(generation.id, generation);
  return generation;
}

function scalar(value: string): Scalar {
  if (/^-?\d+$/.test(value)) return Number(value);
  if (/^-?\d+\.\d+$/.test(value)) return Number(value);
  if (value === "true" || value === "false") return value === "true";
  return value;
}

function assertion(a: ProposedAssertion, n: number) {
  return {
    id: `agent-${String(n)}`,
    target: a.target,
    operator: a.operator as never,
    value: a.operator === "exists" ? null : scalar(a.value),
    origin: "manual" as const,
    enabled: true,
  };
}

function slug(name: string): string {
  return name
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

/** Contrats lus pour 4.10-a ; `operations` : clé et résumé. */
export type ContractLookup = (
  project: string,
  path: string,
) => { title: string; operations: { key: string; summary: string | null }[] } | null;

/** Exigences lues pour 4.10-c : titre et critères. */
export type RequirementLookup = (
  project: string,
  id: string,
) => { title: string; criteria: { id: string; text: string }[]; folder: string } | null;

export function handleAgent(
  ag: FakeAgent,
  wb: FakeWorkbench,
  cmd: string,
  args: Record<string, unknown>,
  contracts: ContractLookup,
  requirements: RequirementLookup,
): unknown {
  switch (cmd) {
    case "agent_load":
      return view(ag);
    case "agent_save": {
      const prefs = args.prefs as AgentPrefs;
      if (!MODELS.some((m) => m.id === prefs.model))
        fail("invalidRequest", `Le modèle « ${prefs.model} » n'est pas proposé.`);
      ag.prefs = { ...prefs };
      const key = typeof args.key === "string" ? args.key.trim() : "";
      if (key !== "") ag.key = key;
      return view(ag);
    }
    case "agent_forget_key":
      ag.key = null;
      return view(ag);
    case "agent_check": {
      const key = typeof args.key === "string" && args.key.trim() !== "" ? args.key : ag.key;
      if (key === null) requireKey(ag);
      if (key !== null && !key.startsWith("sk-ant-"))
        fail(
          "invalidRequest",
          "La clé de l'API Anthropic est refusée : vérifiez-la dans Préférences › Agent.",
        );
      return null;
    }
    case "agent_generate_contract": {
      requireKey(ag);
      const project = String(args.project);
      const contract = contracts(project, String(args.contract));
      if (!contract) return fail("notFound", "Ce contrat n'existe plus.");
      const chosen = contract.operations.filter((o) =>
        (args.operations as string[]).includes(o.key),
      );
      if (chosen.length === 0) fail("invalidRequest", "Cochez au moins une opération.");
      const proposals = ag.proposals ?? contractProposals();
      const groups: ProposalGroup[] = chosen.map((o) => ({
        key: o.key,
        label: o.summary ?? "",
        proposals: [],
      }));
      const others: string[] = [];
      for (const p of proposals) {
        const first = p.steps[0];
        const g = first && groups.find((x) => matches(first.method, first.path, x.key));
        if (g) g.proposals.push(p.id);
        else others.push(p.id);
      }
      const shown = groups.filter((g) => g.proposals.length > 0);
      if (others.length > 0) shown.push({ key: "", label: "Autres", proposals: others });
      return keep(ag, {
        project,
        source: { kind: "contract", path: String(args.contract), title: contract.title },
        folder: contract.title.replace(/^API /, ""),
        proposals,
        groups: shown,
        model: view(ag).modelLabel,
      });
    }
    case "agent_generate_requirement": {
      requireKey(ag);
      const project = String(args.project);
      const id = String(args.id);
      const requirement = requirements(project, id);
      if (!requirement) return fail("notFound", `L'exigence ${id} n'existe plus.`);
      const proposals = ag.proposals ?? requirementProposals();
      const groups: ProposalGroup[] = requirement.criteria.map((c) => ({
        key: c.id,
        label: c.text,
        proposals: proposals.filter((p) => p.criterion === c.id).map((p) => p.id),
      }));
      return keep(ag, {
        project,
        source: { kind: "requirement", id, title: requirement.title },
        folder: requirement.folder === "" ? "Exigences" : requirement.folder,
        proposals,
        groups,
        model: view(ag).modelLabel,
      });
    }
    case "agent_generation": {
      const g = ag.generations.get(String(args.id));
      return g ?? fail("notFound", "Ces propositions ne sont plus gardées : générez de nouveau.");
    }
    case "agent_create": {
      const g = ag.generations.get(String(args.generation));
      if (!g)
        return fail("notFound", "Ces propositions ne sont plus gardées : générez de nouveau.");
      const picked = g.proposals.filter((p) => (args.chosen as string[]).includes(p.id));
      if (picked.length === 0) fail("invalidRequest", "Cochez au moins une proposition.");
      const bad = picked.find((p) => p.problem !== undefined);
      if (bad)
        fail("invalidRequest", `« ${bad.name} » ne peut pas être créé : ${bad.problem ?? ""}.`);
      const folders: string[] = [];
      const paths: string[] = [];
      if (!wb.folders.has(g.folder)) {
        wb.folders.add(g.folder);
        folders.push(g.folder);
      }
      const tests: string[] = [];
      let n = 0;
      for (const p of picked) {
        let name = p.name;
        for (let i = 2; wb.folders.has(`${g.folder}/${name}`); i += 1)
          name = `${p.name} ${String(i)}`;
        const folder = `${g.folder}/${name}`;
        wb.folders.add(folder);
        folders.push(folder);
        tests.push(folder);
        if (g.source.kind === "requirement")
          wb.folderTags.set(folder, [
            p.criterion === "" ? `exig:${g.source.id}` : `exig:${g.source.id}#${p.criterion}`,
          ]);
        p.steps.forEach((s, i) => {
          const path = `${folder}/${slug(s.name) || "etape"}-${String(i + 1)}.yml`;
          paths.push(path);
          wb.requests.set(
            path,
            newRequest(s.name, {
              method: s.method as never,
              url: `{{baseUrl}}${s.path}`,
              seq: i + 1,
              assertions: s.assertions.map((a) => assertion(a, (n += 1))),
              extractions: s.extractions.map((e) => ({
                name: e.name,
                source: e.source,
                enabled: true,
                scope: "runtime" as const,
              })),
            }),
          );
        });
      }
      ag.last += 1;
      const token = `agent-undo-${String(ag.last)}`;
      ag.undo.set(token, { project: g.project, folders, paths });
      return { tests, folder: g.folder, token } satisfies AgentCreated;
    }
    case "agent_create_undo": {
      const entry = ag.undo.get(String(args.token));
      if (!entry || entry.project !== args.project)
        return fail("undoExpired", "Cette création ne peut plus être annulée.");
      ag.undo.delete(String(args.token));
      for (const p of entry.paths) wb.requests.delete(p);
      for (const f of entry.folders) wb.folders.delete(f);
      return null;
    }
    case "agent_analyze": {
      requireKey(ag);
      return { ...(ag.analysis ?? MAQUETTE_ANALYSIS), path: String(args.path) } satisfies Analysis;
    }
    case "agent_fix_assertion": {
      const request = wb.requests.get(String(args.path));
      if (!request) return fail("notFound", "Cette requête n'existe plus.");
      const fix = args.assertion as ProposedAssertion;
      const wanted = assertion(fix, request.assertions.length + 1);
      const same = request.assertions.find((a) => a.target === fix.target);
      if (same && same.operator === wanted.operator && same.value === wanted.value) return false;
      if (same) {
        same.operator = wanted.operator;
        same.value = wanted.value;
        same.enabled = true;
      } else request.assertions.push(wanted);
      return true;
    }
    default:
      return undefined;
  }
}
