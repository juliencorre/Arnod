/**
 * Faux cœur des anomalies (V7 lot E1, docs/plan-v7.md), en mémoire. Les règles sont testées côté
 * Rust (`core/src/recette/anomalies_tests.rs`) : il reproduit la forme des réponses du cœur
 * (`recette::ano_files`) et ses refus principaux (cycle, clôture sans rejeu réussi, R7).
 */
import type {
  AnomaliesView,
  Anomaly,
  AnomalyDraft,
  AnomalyEvent,
  AnomalyProposal,
  AnomalyResolution,
  AnomalyStatus,
  AnomalyStatusChange,
  AnomalySummary,
  AnomalyView,
  CommandError,
  Product,
  RunView,
} from "@/types/ipc";

import type { FakeRecette } from "./fakeRecette";
import { runOf, type FakeWorkbench } from "./fakeWorkbench";

export interface FakeAnomalies {
  projects: Record<string, Map<string, Anomaly>>;
  /** Horodatage des événements (`AAAA-MM-JJTHH:MM`). */
  now: string;
  /** Signature des événements. */
  by: string;
  /** Issue forcée du prochain rejeu (sinon : le run). */
  replayPasses?: boolean;
}

export function createFakeAnomalies(): FakeAnomalies {
  return { projects: {}, now: "2026-11-06T10:47", by: "Moi" };
}

const fail = (kind: CommandError["kind"], message: string): never => {
  throw { kind, message } satisfies CommandError;
};

const LABELS: Record<AnomalyStatus, string> = {
  created: "Créée",
  acknowledged: "Prise en compte",
  inProgress: "En correction",
  toVerify: "Corrigée · à vérifier",
  closed: "Clôturée",
  rejected: "Rejetée",
};

const isOpen = (s: AnomalyStatus): boolean => s !== "closed" && s !== "rejected";

function store(c: FakeAnomalies, project: string): Map<string, Anomaly> {
  c.projects[project] ??= new Map();
  return c.projects[project];
}

function get(c: FakeAnomalies, project: string, id: string): Anomaly {
  return store(c, project).get(id) ?? fail("notFound", `L'anomalie ${id} n'existe plus.`);
}

function event(c: FakeAnomalies, kind: AnomalyEvent["kind"], text: string): AnomalyEvent {
  return { at: c.now, by: c.by, kind, text };
}

function versionOf(products: Product[], id: string) {
  for (const p of products) {
    const v = p.versions.find((x) => x.id === id);
    if (v) return { product: p, version: v };
  }
  return null;
}

function summary(a: Anomaly): AnomalySummary {
  return {
    id: a.id,
    title: a.title,
    test: a.origin.name,
    executedAt: a.origin.executedAt,
    createdAt: a.history[0]?.at ?? "",
    severity: a.severity,
    status: a.status,
    product: a.product,
    version: a.version,
    environment: a.environment,
    request: a.origin.request,
    testPath: a.origin.test,
  };
}

function listView(c: FakeAnomalies, wb: FakeWorkbench, products: Product[], project: string) {
  const all = [...store(c, project).values()].sort((a, b) => b.id.localeCompare(a.id));
  const envs = wb.envs.map((e) => e.name);
  for (const a of all) if (!envs.includes(a.environment)) envs.push(a.environment);
  return {
    products: products.map((p) => ({
      id: p.id,
      name: p.name,
      versions: [...p.versions].reverse().map((v) => {
        const mine = all.filter((a) => a.version === v.id);
        return {
          id: v.id,
          number: v.number,
          open: mine.filter((a) => isOpen(a.status)).length,
          closed: mine.filter((a) => !isOpen(a.status)).length,
          environments: envs.map((name) => ({
            name,
            open: mine.filter((a) => a.environment === name && isOpen(a.status)).length,
          })),
        };
      }),
    })),
    anomalies: all.map(summary),
    environments: envs,
    problems: [],
  } satisfies AnomaliesView;
}

function view(products: Product[], a: Anomaly): AnomalyView {
  const found = versionOf(products, a.version);
  return {
    anomaly: structuredClone(a),
    productName: found?.product.name ?? a.product,
    versionNumber: found?.version.number ?? a.version,
    requirementTitle: null,
    canClose: isOpen(a.status) && a.replay?.passed === true,
  };
}

function parent(path: string): string {
  return path.split("/").slice(0, -1).join("/");
}

function propose(
  c: FakeAnomalies,
  wb: FakeWorkbench,
  recette: FakeRecette,
  project: string,
  path: string,
): AnomalyProposal {
  const result = wb.results.get(path);
  const outcome =
    result?.outcome ??
    fail("invalidRequest", "Envoyez d'abord la requête : l'anomalie part d'un résultat en échec.");
  const failed = outcome.assertions.filter((a) => !a.passed && !a.ignored);
  if (failed.length === 0)
    fail("invalidRequest", "Ce résultat n'a pas d'assertion en échec : rien à signaler.");
  const products = recette.products[project] ?? [];
  const folder = parent(path);
  const test = wb.folders.has(folder) ? folder : null;
  const tagged = test === null ? undefined : recette.testVersions.get(test);
  const versions = products.flatMap((p) =>
    p.versions.map((v) => ({ product: p.id, version: v.id, label: `${p.name} ${v.number}` })),
  );
  const chosen =
    (tagged === undefined ? undefined : versions.find((v) => v.version === tagged)) ??
    products
      .map((p) => {
        const v =
          [...p.versions].reverse().find((x) => x.state === "inProgress") ?? p.versions.at(-1);
        return v ? { product: p.id, version: v.id } : null;
      })
      .find((x) => x !== null);
  const environment = outcome.sent?.environment ?? wb.active;
  const request = wb.requests.get(path);
  const existing = [...store(c, project).values()]
    .filter((a) => isOpen(a.status) && a.environment === environment)
    .filter((a) => (test !== null && a.origin.test === test) || a.origin.request === path)
    .sort((a, b) => b.id.localeCompare(a.id))[0];
  return {
    draft: {
      title: (failed[0]?.message ?? "").replace(/\.$/, ""),
      severity: "major",
      assignee: "",
      product: chosen?.product ?? "",
      version: chosen?.version ?? "",
      environment,
      origin: {
        request: path,
        test,
        name: test === null ? (request?.name ?? path) : (test.split("/").at(-1) ?? test),
        executedAt: "2026-11-06T10:05:12",
        endpoint: request ? `${request.method} ${request.url.replace(/^\{\{[^}]+\}\}/, "")}` : null,
        contract: null,
        requirement: null,
      },
      expected: failed.map((a) => a.target),
      obtained: failed.map((a) =>
        a.actual !== null ? `${a.target} = ${a.actual}` : (a.message ?? `${a.target} absent`),
      ),
    },
    versions,
    attachments: ["requete-envoyee.txt", "reponse-complete.txt", "chronologie.txt", "test.yml"],
    existing: existing ? { id: existing.id, title: existing.title } : null,
  };
}

function create(c: FakeAnomalies, project: string, draft: AnomalyDraft): string {
  const title = draft.title.split(/\s+/).filter(Boolean).join(" ");
  if (title === "") fail("invalidRequest", "Donnez un titre à l'anomalie.");
  if (draft.version === "")
    fail("invalidRequest", "Choisissez la version du produit où l'anomalie a été constatée.");
  const s = store(c, project);
  const max = Math.max(0, ...[...s.keys()].map((id) => Number(id.slice(4))));
  const id = `ANO-${String(max + 1).padStart(4, "0")}`;
  s.set(id, {
    id,
    title,
    status: "created",
    severity: draft.severity,
    assignee: draft.assignee.trim(),
    product: draft.product,
    version: draft.version,
    environment: draft.environment,
    origin: draft.origin,
    expected: draft.expected,
    obtained: draft.obtained,
    attachments: ["requete-envoyee.txt", "reponse-complete.txt", "chronologie.txt", "test.yml"],
    history: [event(c, "created", `Créée depuis « ${draft.origin.name} »`)],
    replay: null,
    resolution: null,
  });
  return id;
}

function setStatus(c: FakeAnomalies, a: Anomaly, change: AnomalyStatusChange): void {
  const to = change.status;
  if (to === a.status) fail("invalidRequest", `L'anomalie est déjà « ${LABELS[to]} ».`);
  if (to === "closed")
    fail(
      "invalidRequest",
      "La clôture passe par un rejeu réussi du test, dans le même environnement.",
    );
  if (!isOpen(a.status) && to !== "inProgress")
    fail("invalidRequest", `L'anomalie est « ${LABELS[a.status]} » : rouvrez-la en correction.`);
  if (to === "inProgress") {
    a.replay = null;
    a.resolution = null;
  }
  a.status = to;
  a.history.push({ ...event(c, "status", change.comment.trim()), status: to });
}

function replay(
  c: FakeAnomalies,
  wb: FakeWorkbench,
  project: string,
  a: Anomaly,
  confirmed: boolean,
): RunView {
  if (!isOpen(a.status)) fail("invalidRequest", `${a.id} est « ${LABELS[a.status]} ».`);
  const env = wb.envs.find((e) => e.name === a.environment);
  if (env?.protected === true && !confirmed)
    fail("protectedEnvironment", `« ${a.environment} » est protégé : confirmez le rejeu.`);
  const target = a.origin.test ?? a.origin.request;
  const only = [...wb.requests.keys()].filter(
    (k) =>
      k === target || (k.startsWith(`${target}/`) && !k.slice(target.length + 1).includes("/")),
  );
  const run = runOf(wb, "", only, project);
  run.environment = a.environment;
  const passed =
    c.replayPasses ?? run.items.every((i) => i.status === "passed" || i.status === "skipped");
  c.replayPasses = undefined;
  const checks = passed ? ["status = 201 ✓"] : a.expected.map((e) => `${e} ✕`);
  a.history.push({
    ...event(c, "replay", passed ? "Rejouée : test réussi" : "Rejouée : test en échec"),
    passed,
  });
  a.replay = { at: `${c.now}:04`, passed, checks };
  return run;
}

export const ANOMALY_COMMANDS = new Set([
  "recette_anomalies",
  "recette_anomaly",
  "recette_anomaly_proposal",
  "recette_anomaly_create",
  "recette_anomaly_occurrence",
  "recette_anomaly_status",
  "recette_anomaly_comment",
  "recette_anomaly_close",
  "recette_anomaly_attachment",
  "recette_anomaly_replay",
]);

export function handleAnomalies(
  c: FakeAnomalies,
  recette: FakeRecette,
  wb: FakeWorkbench,
  cmd: string,
  args: Record<string, unknown>,
): unknown {
  if (!ANOMALY_COMMANDS.has(cmd)) return undefined;
  const project = args.project as string;
  const products = recette.products[project] ?? [];
  const id = args.id as string;
  switch (cmd) {
    case "recette_anomalies":
      return listView(c, wb, products, project);
    case "recette_anomaly":
      return view(products, get(c, project, id));
    case "recette_anomaly_proposal":
      return propose(c, wb, recette, project, args.path as string);
    case "recette_anomaly_create":
      return create(c, project, args.draft as AnomalyDraft);
    case "recette_anomaly_occurrence": {
      const a = get(c, project, id);
      if (!isOpen(a.status))
        fail(
          "invalidRequest",
          `${a.id} est « ${LABELS[a.status]} » : créez une nouvelle anomalie.`,
        );
      a.history.push(event(c, "occurrence", ""));
      return view(products, a);
    }
    case "recette_anomaly_status": {
      const a = get(c, project, id);
      setStatus(c, a, args.change as AnomalyStatusChange);
      return view(products, a);
    }
    case "recette_anomaly_comment": {
      const a = get(c, project, id);
      const text = (args.text as string).trim();
      if (text === "") fail("invalidRequest", "Le commentaire est vide.");
      a.history.push(event(c, "comment", text));
      return view(products, a);
    }
    case "recette_anomaly_close": {
      const a = get(c, project, id);
      if (!isOpen(a.status)) fail("invalidRequest", `L'anomalie est déjà « ${LABELS[a.status]} ».`);
      if (a.replay?.passed !== true)
        fail("invalidRequest", "Rejouez d'abord le test : la clôture passe par un rejeu réussi.");
      const resolution = args.resolution as AnomalyResolution;
      a.status = "closed";
      a.resolution = { ...resolution, fixedIn: resolution.fixedIn.trim() };
      a.history.push({
        ...event(
          c,
          "status",
          resolution.fixedIn.trim() === "" ? resolution.info : `Corrigée en ${resolution.fixedIn}`,
        ),
        status: "closed",
      });
      return view(products, a);
    }
    case "recette_anomaly_attachment": {
      const a = get(c, project, id);
      return `${String(args.name)} de ${a.id}\nPOST /orders\nContent-Type: application/json`;
    }
    case "recette_anomaly_replay":
      return replay(c, wb, project, get(c, project, id), args.confirmed === true);
  }
  return undefined;
}

/** Jeu d'exemple de 6.4-b : quatre anomalies de Boutique v3 sur « Recette fonctionnelle ». */
export function boutiqueAnomalies(c: FakeAnomalies, project: string, version: string): void {
  const s = store(c, project);
  const base = (
    id: string,
    title: string,
    test: string,
    status: AnomalyStatus,
    at: string,
    severity: Anomaly["severity"] = "major",
  ): Anomaly => ({
    id,
    title,
    status,
    severity,
    assignee: "Équipe fabricant",
    product: "boutique",
    version,
    environment: "Recette fonctionnelle",
    origin: {
      request: `commandes/v2/${test}/Créer`,
      test: `commandes/v2/${test}`,
      name: test,
      executedAt: `${at}:12`,
      endpoint: "POST /orders",
      contract: "commandes v2.4.0",
      requirement: "EX-CMD-004",
    },
    expected: ["status = 201", "headers.Location existe"],
    obtained: ["status = 201 ✓", "headers.Location absent"],
    attachments: ["requete-envoyee.txt", "reponse-complete.txt", "chronologie.txt", "test.yml"],
    history: [
      { at, by: "Moi", kind: "created", text: `Créée depuis « ${test} »` },
      ...(status === "created"
        ? []
        : [
            {
              at,
              by: "Équipe fabricant",
              kind: "status" as const,
              status,
              text: status === "inProgress" ? "livraison prévue en 3.0.4" : "",
            },
          ]),
    ],
    replay: null,
    resolution: null,
  });
  for (const a of [
    base(
      "ANO-0042",
      "En-tête Location absent à la création d'une commande",
      "Créer une commande",
      "created",
      "2026-11-06T10:05",
    ),
    base(
      "ANO-0040",
      "Montant renvoyé en texte au lieu d'un nombre",
      "Rembourser",
      "inProgress",
      "2026-11-06T10:05",
    ),
    base(
      "ANO-0038",
      "Bouton « Payer » actif avant la saisie complète",
      "Payer sur la page de paiement",
      "toVerify",
      "2026-11-02T11:05",
      "minor",
    ),
    base(
      "ANO-0035",
      "Échéancier arrondi au centime supérieur",
      "Échéancier d'un paiement",
      "closed",
      "2026-10-28T09:48",
    ),
  ])
    s.set(a.id, a);
}
