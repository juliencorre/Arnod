/**
 * Faux cœur des exigences (V7 lot B1, docs/plan-v7.md) : dossiers, exigences, identifiants
 * retirés et liens des tests, en mémoire. Les règles sont testées côté Rust
 * (`core/src/recette/req_tests.rs`) : il reproduit la forme des réponses du cœur et ses refus
 * principaux.
 */
import type {
  CommandError,
  Coverage,
  CoverageCell,
  ImportPreview,
  CoverageRow,
  CreatedTest,
  NewCoveringTest,
  TestCoverage,
  TestProposal,
  Criterion,
  CriterionDraft,
  NewRequirement,
  Product,
  Requirement,
  RequirementChangeLine,
  RequirementCheck,
  RequirementCovered,
  RequirementDetail,
  RequirementDraft,
  RequirementRefusal,
  RequirementRow,
  RequirementStatus,
  RequirementsChange,
  RequirementsView,
} from "@/types/ipc";

import type { FakeRecette } from "./fakeRecette";
import { publishedStatuses } from "./fakeStatuses";
import { handleWorkbench, newRequest, type FakeWorkbench } from "./fakeWorkbench";

interface Entry {
  folder: string;
  requirement: Requirement;
}

interface Store {
  folders: Set<string>;
  entries: Map<string, Entry>;
  retired: Set<string>;
}

export interface FakeRequirements {
  projects: Record<string, Store>;
  /** Liens des tests (`exig:<ID>[#Cn]`), par projet puis chemin du test. */
  links: Record<string, Map<string, string[]>>;
  undo: Map<string, { project: string; store: Store; links: Map<string, string[]> }>;
  /** Dernier fichier de couverture « exporté » (le cœur ouvre un sélecteur natif). */
  exported?: string;
  /** Fichier que « choisirait » le sélecteur de « Importer (CSV) ». */
  csv?: FakeCsv;
}

export function createFakeRequirements(): FakeRequirements {
  return { projects: {}, links: {}, undo: new Map() };
}

const fail = (kind: CommandError["kind"], message: string): never => {
  throw { kind, message } satisfies CommandError;
};

const KIND: Record<string, string> = {
  business: "Métier",
  security: "Sécurité",
  operations: "Exploitation",
  regulatory: "Réglementaire",
};
const CRIT: Record<string, string> = {
  critical: "Critique",
  high: "Haute",
  medium: "Moyenne",
  low: "Basse",
};

function store(r: FakeRequirements, project: string): Store {
  r.projects[project] ??= { folders: new Set(), entries: new Map(), retired: new Set() };
  return r.projects[project];
}

function links(r: FakeRequirements, project: string): Map<string, string[]> {
  r.links[project] ??= new Map();
  return r.links[project];
}

function copyStore(s: Store): Store {
  return {
    folders: new Set(s.folders),
    entries: new Map(
      [...s.entries].map(([k, e]) => [k, JSON.parse(JSON.stringify(e)) as Entry] as const),
    ),
    retired: new Set(s.retired),
  };
}

function split(id: string): [string, number] | null {
  const m = /^EX-(.+)-(\d+)$/.exec(id);
  return m ? [m[1] ?? "", Number(m[2])] : null;
}

function propose(s: Store, folder: string): string {
  const nearby: string[] = [];
  let current = folder;
  for (;;) {
    for (const e of s.entries.values()) if (e.folder === current) nearby.push(e.requirement.id);
    if (current === "") break;
    current = current.includes("/") ? current.slice(0, current.lastIndexOf("/")) : "";
  }
  let prefix = nearby.map(split).find((x) => x !== null)?.[0];
  if (prefix === undefined) {
    const first = folder.split("/")[0] ?? "";
    const letters = first
      .normalize("NFD")
      .replace(/[^A-Za-z]/g, "")
      .slice(0, 3)
      .toUpperCase();
    prefix = letters.length >= 2 ? letters : "GEN";
  }
  const taken = [...s.entries.keys(), ...s.retired]
    .map(split)
    .filter((x) => x !== null && x[0] === prefix)
    .map((x) => x?.[1] ?? 0);
  return `EX-${prefix}-${String(Math.max(0, ...taken) + 1).padStart(3, "0")}`;
}

function criteriaFrom(
  drafts: CriterionDraft[],
  old: Criterion[],
  last: number,
): [Criterion[], number] {
  let next = Math.max(last, ...old.map((c) => Number(c.id.slice(1)) || 0));
  const out: Criterion[] = [];
  for (const d of drafts) {
    const text = d.text.trim();
    if (text === "") continue;
    if (d.id !== null) {
      if (!old.some((c) => c.id === d.id))
        fail("invalidRequest", `Le critère ${d.id} n'existe pas.`);
      out.push({ id: d.id, text });
    } else {
      next += 1;
      out.push({ id: `C${String(next)}`, text });
    }
  }
  return [out, next];
}

function linksOf(r: FakeRequirements, project: string, id: string): [string, string[]][] {
  const out: [string, string[]][] = [];
  for (const [path, tags] of links(r, project)) {
    const mine = tags
      .filter((t) => t === `exig:${id}` || t.startsWith(`exig:${id}#`))
      .map((t) => (t.includes("#") ? (t.split("#")[1] ?? "") : ""));
    if (mine.length > 0) out.push([path, mine]);
  }
  return out;
}

/** Un test lié à l'exigence `id`, ou qui couvre son critère ; un lien entier vaut pour chacun. */
function isLinked(tags: string[], id: string, criterion: string | null): boolean {
  return tags.some(
    (tag) =>
      tag === `exig:${id}` ||
      (criterion === null ? tag.startsWith(`exig:${id}#`) : tag === `exig:${id}#${criterion}`),
  );
}

/** Exigences où les tests `tests` n'ajouteraient rien, ou qui ont pris fin. */
export function requirementRefusals(
  r: FakeRequirements,
  project: string,
  tests: string[],
): RequirementRefusal[] {
  const linked = (id: string, criterion: string | null): boolean =>
    tests.every((test) => isLinked(links(r, project).get(test) ?? [], id, criterion));
  return [...store(r, project).entries.values()].flatMap(
    ({ requirement: { id, until, criteria } }) => {
      const ended = until !== undefined;
      if (!ended && !linked(id, null)) return [];
      const refused = criteria.map((c) => c.id).filter((c) => ended || linked(id, c));
      return [{ id, ended, criteria: refused }];
    },
  );
}

/** Exigences que couvre un test, d'après ses liens. */
export function coveredBy(r: FakeRequirements, project: string, test: string): string[] {
  const ids = (links(r, project).get(test) ?? []).map((t) => t.replace(/^exig:|#.*$/g, ""));
  return [...new Set(ids)];
}

function status(req: Requirement, criteria: string[]): RequirementStatus {
  if (req.until !== undefined) return "ended";
  if (criteria.length === 0) return "uncovered";
  if (criteria.includes("")) return "covered";
  const all = req.criteria.length > 0 && req.criteria.every((c) => criteria.includes(c.id));
  return all ? "covered" : "partial";
}

function row(
  r: FakeRequirements,
  project: string,
  e: Entry,
  wb: FakeWorkbench | undefined,
): RequirementRow {
  const req = e.requirement;
  const tests = linksOf(r, project, req.id);
  return {
    id: req.id,
    title: req.title,
    folder: e.folder,
    product: req.product,
    type: req.type,
    criticality: req.criticality,
    since: req.since,
    until: req.until ?? null,
    tests: tests.length,
    failed: tests.some(([path]) => testResult(wb, path) === false),
    status: status(
      req,
      tests.flatMap(([, c]) => c),
    ),
  };
}

function view(
  r: FakeRequirements,
  project: string,
  wb: FakeWorkbench | undefined,
): RequirementsView {
  const s = store(r, project);
  const key = (e: Entry) => [e.folder, e.requirement.id] as const;
  const entries = [...s.entries.values()].sort((a, b) => {
    const [fa, ia] = key(a);
    const [fb, ib] = key(b);
    if (fa !== fb) return fa < fb ? -1 : 1;
    return ia < ib ? -1 : ia > ib ? 1 : 0;
  });
  return {
    folders: [...s.folders].sort(),
    requirements: entries.map((e) => row(r, project, e, wb)),
    problems: [],
  };
}

function change(
  r: FakeRequirements,
  project: string,
  wb: FakeWorkbench | undefined,
  id: string | null = null,
  undo: string | null = null,
): RequirementsChange {
  return { view: view(r, project, wb), id, undo };
}

function entry(r: FakeRequirements, project: string, id: string): Entry {
  return (
    store(r, project).entries.get(id) ??
    fail("notFound", `L'exigence ${id} n'existe plus dans ce projet.`)
  );
}

function productOf(products: Product[], id: string): Product {
  return products.find((p) => p.id === id) ?? fail("notFound", "Ce produit n'existe plus.");
}

function position(p: Product, id: string): number {
  const at = p.versions.findIndex((v) => v.id === id);
  if (at < 0) fail("invalidRequest", `La version « ${id} » n'est pas une version de ${p.name}.`);
  return at;
}

function suggestedEnd(p: Product | undefined, req: Requirement): string | null {
  if (!p) return null;
  const since = p.versions.findIndex((v) => v.id === req.since);
  if (since < 0) return null;
  const started = p.versions
    .slice(since)
    .filter((v) => v.state !== "planned")
    .at(-1);
  return started?.id ?? req.since;
}

function checkFree(s: Store, id: string): void {
  if ([...s.entries.keys()].some((k) => k.toLowerCase() === id.toLowerCase()))
    fail("nameTaken", `${id} existe déjà dans ce projet.`);
  if (s.retired.has(id))
    fail("nameTaken", `${id} a déjà servi : un identifiant n'est jamais réutilisé.`);
}

function checkId(raw: string): string {
  const id = raw.trim().toUpperCase();
  if (!/^EX-[A-Z0-9]+(-[A-Z0-9]+)*$/.test(id))
    fail("invalidName", `« ${raw.trim()} » n'est pas un identifiant d'exigence.`);
  return id;
}

function applyDraft(req: Requirement, d: RequirementDraft): void {
  const title = d.title.trim();
  if (title === "") fail("invalidRequest", "Donnez un intitulé à l'exigence.");
  const [criteria, last] = criteriaFrom(d.criteria, req.criteria, req.lastCriterion);
  Object.assign(req, {
    title,
    description: d.description.trim(),
    type: d.type,
    criticality: d.criticality,
    criteria,
    lastCriterion: last,
    source: d.source.trim(),
    endpoints: d.endpoints.map((e) => e.trim()).filter(Boolean),
  });
}

function changes(req: Requirement, d: RequirementDraft): RequirementChangeLine[] {
  const [criteria] = criteriaFrom(d.criteria, req.criteria, req.lastCriterion);
  const out: RequirementChangeLine[] = [];
  for (const old of req.criteria) {
    const now = criteria.find((c) => c.id === old.id);
    if (!now) out.push({ what: old.id, before: old.text, after: "" });
    else if (now.text !== old.text) out.push({ what: old.id, before: old.text, after: now.text });
  }
  for (const c of criteria)
    if (!req.criteria.some((o) => o.id === c.id))
      out.push({ what: c.id, before: "", after: c.text });
  if (req.type !== d.type)
    out.push({ what: "Type", before: KIND[req.type] ?? "", after: KIND[d.type] ?? "" });
  if (req.criticality !== d.criticality)
    out.push({
      what: "Criticité",
      before: CRIT[req.criticality] ?? "",
      after: CRIT[d.criticality] ?? "",
    });
  return out;
}

function within(inner: string, folder: string): boolean {
  return inner === folder || inner.startsWith(`${folder}/`);
}

function push(r: FakeRequirements, project: string): string {
  const token = `annuler-exigence-${String(r.undo.size + 1)}`;
  r.undo.set(token, {
    project,
    store: copyStore(store(r, project)),
    links: new Map([...links(r, project)].map(([k, v]) => [k, [...v]])),
  });
  return token;
}

/** Exigences de démonstration de boutique-tests (6.2-a) : Paiement, Sécurité, Exploitation. */
/** Tests du référentiel que citent les liens de `boutiqueRequirements` (une étape chacun). */
export function boutiqueRequirementTests(wb: FakeWorkbench): void {
  for (const f of [
    "paiements",
    "paiements/plusieurs-fois",
    "paiements/cas-erreurs",
    "commandes",
    "clients",
  ])
    wb.folders.add(f);
  for (const t of [
    "paiements/plusieurs-fois/Paiement en 3 fois",
    "paiements/Échéancier",
    "paiements/cas-erreurs/Refusé",
    "commandes/Créer une commande",
    "clients/Isolation",
  ]) {
    wb.folders.add(t);
    wb.requests.set(`${t}/etape.yml`, newRequest("Étape 1", { seq: 1, method: "POST" }));
  }
}

export function boutiqueRequirements(r: FakeRequirements, project: string): void {
  const s = store(r, project);
  for (const f of [
    "Paiement",
    "Paiement/Carte",
    "Paiement/Fractionné",
    "Paiement/Fractionné/Échéances",
    "Sécurité",
    "Sécurité/Accès",
    "Exploitation",
  ])
    s.folders.add(f);
  const add = (
    folder: string,
    id: string,
    title: string,
    type: Requirement["type"],
    criticality: Requirement["criticality"],
    since: string,
    criteria: string[],
    extra: Partial<Requirement> = {},
  ) => {
    s.entries.set(id, {
      folder,
      requirement: {
        format: 1,
        id,
        title,
        description: "",
        product: "boutique",
        type,
        criticality,
        criteria: criteria.map((text, i) => ({ id: `C${String(i + 1)}`, text })),
        lastCriterion: criteria.length,
        since: `boutique-${since}`,
        source: "",
        endpoints: [],
        ...extra,
      },
    });
  };
  add(
    "Paiement/Fractionné",
    "EX-PAI-008",
    "Paiement en 3 fois au plus",
    "business",
    "high",
    "v1",
    ["3 échéances au plus"],
    {
      until: "boutique-v2",
      replacedBy: "EX-PAI-012",
    },
  );
  add("Paiement/Carte", "EX-PAI-010", "Payer par carte bancaire", "business", "high", "v1", [
    "Carte acceptée",
  ]);
  add(
    "Paiement/Fractionné/Échéances",
    "EX-PAI-012",
    "Paiement en plusieurs fois",
    "business",
    "high",
    "v3",
    [
      "De 2 à 4 échéances, au choix du client",
      "Commande de 100 € minimum, sinon le paiement fractionné est refusé (422)",
      "La somme des échéances est égale au montant TTC, au centime près",
      "La carte doit être valide jusqu'à la dernière échéance",
    ],
    {
      description:
        "Un client peut régler une commande de plus de 100 € en plusieurs échéances mensuelles, sans frais, avec une carte valide jusqu'à la dernière échéance.",
      replaces: "EX-PAI-008",
      source: "SFD Paiement · §4.2",
      endpoints: ["POST /payments", "GET /payments/{id}/schedule"],
    },
  );
  add("Paiement", "EX-PAI-015", "Remboursement partiel", "business", "medium", "v3", []);
  add(
    "Sécurité/Accès",
    "EX-SEC-003",
    "Jeton obligatoire sur toutes les routes",
    "security",
    "critical",
    "v1",
    [],
  );
  add(
    "Sécurité/Accès",
    "EX-SEC-007",
    "Un client ne voit que ses commandes",
    "security",
    "critical",
    "v2",
    ["Liste filtrée", "Lecture refusée (404)"],
  );
  add(
    "Sécurité",
    "EX-SEC-011",
    "Montant non modifiable après paiement",
    "security",
    "critical",
    "v3",
    [],
  );
  add("Exploitation", "EX-EXP-002", "Réponse en moins de 500 ms", "operations", "medium", "v1", []);
  const l = links(r, project);
  l.set("paiements/plusieurs-fois/Paiement en 3 fois", ["exig:EX-PAI-012#C1"]);
  l.set("paiements/Échéancier", ["exig:EX-PAI-012#C3"]);
  l.set("paiements/cas-erreurs/Refusé", ["exig:EX-PAI-012#C2", "exig:EX-PAI-008"]);
  l.set("commandes/Créer une commande", ["exig:EX-PAI-010", "exig:EX-SEC-003"]);
  l.set("clients/Isolation", ["exig:EX-SEC-007#C1"]);
}

/** Dernier résultat d'un test (`req_links::test_result`) ; `null` : jamais joué. */
function testResult(wb: FakeWorkbench | undefined, test: string): boolean | null {
  return (wb && publishedStatuses(wb)[test]?.passed) ?? null;
}

function inForce(p: Product, req: Requirement, version: string): boolean {
  const at = p.versions.findIndex((v) => v.id === version);
  const since = p.versions.findIndex((v) => v.id === req.since);
  if (at < 0 || since < 0) return false;
  const until = req.until ? p.versions.findIndex((v) => v.id === req.until) : -1;
  return since <= at && (req.until === undefined || until < 0 || at <= until);
}

function testCoverage(
  r: FakeRequirements,
  recette: FakeRecette,
  project: string,
  test: string,
): TestCoverage {
  const s = store(r, project);
  const products = recette.products[project] ?? [];
  const tags = links(r, project).get(test) ?? [];
  const by = new Map<string, string[]>();
  for (const t of tags) {
    if (!t.startsWith("exig:")) continue;
    const [id = "", c] = t.slice(5).split("#");
    const list = by.get(id) ?? [];
    if (c !== undefined && !list.includes(c)) list.push(c);
    by.set(id, list);
  }
  for (const [id] of by) if (tags.includes(`exig:${id}`)) by.set(id, []);
  /** Critères que le test ne couvre pas encore. */
  const left = (q: Requirement) => {
    const covered = by.get(q.id);
    const kept = q.criteria.filter(
      (c) => !covered || (covered.length > 0 && !covered.includes(c.id)),
    );
    return kept.map((c) => ({ ...c }));
  };
  const written = recette.testVersions.get(test);
  let product = products.find((p) => p.versions.some((v) => v.id === written));
  let version = written;
  if (!product && products.length === 1) {
    product = products[0];
    version = product?.versions[0]?.id;
  }
  const number = (id: string) =>
    products.flatMap((p) => p.versions).find((v) => v.id === id)?.number ?? id;
  return {
    test,
    product: product?.name ?? null,
    version: version ?? null,
    versionNumber: version ? number(version) : null,
    links: [...by].map(([id, criteria]) => {
      const req = s.entries.get(id)?.requirement;
      return {
        id,
        title: req?.title ?? null,
        criteria,
        ended:
          req !== undefined &&
          (product && version ? !inForce(product, req, version) : req.until !== undefined),
      };
    }),
    candidates: [...s.entries.values()]
      .map((e) => e.requirement)
      .filter((q) => !by.has(q.id) || left(q).length > 0)
      .filter((q) =>
        product && version
          ? q.product === product.id && inForce(product, q, version)
          : q.until === undefined,
      )
      .sort((a, b) => Number(by.has(a.id)) - Number(by.has(b.id)) || (a.id < b.id ? -1 : 1))
      .map((q) => ({
        id: q.id,
        title: q.title,
        since: number(q.since),
        criteria: left(q),
      })),
  };
}

function coverageRow(
  r: FakeRequirements,
  wb: FakeWorkbench | undefined,
  project: string,
  req: Requirement,
): CoverageRow {
  const tests = linksOf(r, project, req.id);
  const failedTest = tests.find(([path]) => testResult(wb, path) === false)?.[0] ?? null;
  return {
    id: req.id,
    title: req.title,
    type: req.type,
    criticality: req.criticality,
    status: status(
      { ...req, until: undefined },
      tests.flatMap(([, c]) => c),
    ),
    tests: tests.length,
    failed: failedTest !== null,
    failedTest,
    anomalies: [],
    cells: [],
    validated: false,
  };
}

const RANK: Record<string, number> = { critical: 0, high: 1, medium: 2, low: 3 };

function coverage(
  r: FakeRequirements,
  recette: FakeRecette,
  wb: FakeWorkbench | undefined,
  project: string,
  productId: string,
  versionId: string,
): Coverage {
  const p = productOf(recette.products[project] ?? [], productId);
  const v = p.versions.find((x) => x.id === versionId) ?? fail("notFound", "Version inconnue.");
  const rows: CoverageRow[] = [];
  const excluded: string[] = [];
  for (const e of store(r, project).entries.values()) {
    const req = e.requirement;
    if (req.product !== p.id) continue;
    if (inForce(p, req, v.id)) rows.push(coverageRow(r, wb, project, req));
    else excluded.push(req.id);
  }
  rows.sort((a, b) => (a.id < b.id ? -1 : 1));
  const covered = (x: CoverageRow) => x.status !== "uncovered";
  const priorities = rows
    .filter((x) => (x.status === "uncovered" && (RANK[x.criticality] ?? 3) <= 1) || x.failed)
    .sort(
      (a, b) =>
        Number(a.failed) - Number(b.failed) ||
        (RANK[a.criticality] ?? 3) - (RANK[b.criticality] ?? 3),
    )
    .slice(0, 6);
  return {
    product: p.id,
    productName: p.name,
    version: v.id,
    versionNumber: v.number,
    inForce: rows.length,
    covered: rows.filter(covered).length,
    failed: rows.filter((x) => x.failed).length,
    uncovered: rows.filter((x) => x.status === "uncovered").length,
    criticalUncovered: rows.filter((x) => x.status === "uncovered" && x.criticality === "critical")
      .length,
    byType: (["business", "security", "operations", "regulatory"] as const)
      .map((type) => {
        const of = rows.filter((x) => x.type === type);
        return {
          type,
          total: of.length,
          covered: of.filter(covered).length,
          failed: of.filter((x) => x.failed).length,
        };
      })
      .filter((k) => k.total > 0),
    priorities,
    rows,
    excluded: excluded.sort((a, b) => a.localeCompare(b)),
    environments: [],
    validated: 0,
  };
}

function shortName(text: string): string {
  const t = text.trim().replace(/\.$/, "");
  if (t.length <= 60) return t;
  let out = "";
  for (const w of t.split(/\s+/)) {
    if (out.length + w.length + 1 > 60) break;
    out = out === "" ? w : `${out} ${w}`;
  }
  return out;
}

const COVERAGE_COMMANDS = new Set([
  "recette_test_coverage",
  "recette_test_link",
  "recette_coverage",
  "recette_coverage_export",
]);

export function handleRequirements(
  r: FakeRequirements,
  recette: FakeRecette,
  cmd: string,
  args: Record<string, unknown>,
  wb?: FakeWorkbench,
): unknown {
  if (COVERAGE_COMMANDS.has(cmd)) {
    const project = args.project as string;
    switch (cmd) {
      case "recette_test_coverage":
        return testCoverage(r, recette, project, args.test as string);
      case "recette_test_link": {
        const test = args.test as string;
        const id = args.requirement as string;
        const criteria = args.criteria as string[];
        const before = links(r, project).get(test) ?? [];
        const others = before.filter((t) => t !== `exig:${id}` && !t.startsWith(`exig:${id}#`));
        const adding = !(args.remove as boolean) && criteria.length > 0;
        const tags = adding ? [...before] : others;
        if (!(args.remove as boolean)) {
          const req = entry(r, project, id).requirement;
          const unknown = criteria.find((c) => !req.criteria.some((k) => k.id === c));
          if (unknown !== undefined) fail("invalidRequest", `${id} n'a pas de critère ${unknown}.`);
          if (criteria.length === 0) tags.push(`exig:${id}`);
          else if (!before.includes(`exig:${id}`))
            for (const c of criteria)
              if (!before.includes(`exig:${id}#${c}`)) tags.push(`exig:${id}#${c}`);
        }
        links(r, project).set(test, tags);
        return testCoverage(r, recette, project, test);
      }
      case "recette_coverage":
        return coverage(r, recette, wb, project, args.product as string, args.version as string);
      default:
        r.exported = `couverture-${args.product as string}-${args.version as string}.csv`;
        return r.exported;
    }
  }
  if (!cmd.startsWith("recette_requirement")) return undefined;
  const project = args.project as string;
  const s = store(r, project);
  const products = recette.products[project] ?? [];
  switch (cmd) {
    case "recette_requirements":
      return view(r, project, wb);
    case "recette_requirement": {
      const e = entry(r, project, args.id as string);
      const req = e.requirement;
      const tests = linksOf(r, project, req.id);
      const related = (id: string | undefined) => {
        const other = id ? s.entries.get(id) : undefined;
        return other ? row(r, project, other, wb) : null;
      };
      return {
        requirement: JSON.parse(JSON.stringify(req)) as Requirement,
        folder: e.folder,
        file: `recette/exigences/${e.folder === "" ? "" : `${e.folder}/`}${req.id}.yml`,
        status: status(
          req,
          tests.flatMap(([, c]) => c),
        ),
        criteria: req.criteria.map((c) => ({
          ...c,
          tests: tests.filter(([, cs]) => cs.includes(c.id)).length,
        })),
        tests: tests.map(([path, cs]) => ({
          path,
          name: path.split("/").at(-1) ?? path,
          criteria: cs.filter(Boolean),
          version: recette.testVersions.get(path) ?? null,
          result: testResult(wb, path),
          endedLinks: [
            ...new Set(
              (links(r, project).get(path) ?? [])
                .filter((t) => t.startsWith("exig:"))
                .map((t) => t.slice(5).split("#")[0] ?? "")
                .filter((o) => o !== req.id && s.entries.get(o)?.requirement.until !== undefined),
            ),
          ],
          review: false,
        })),
        replaces: related(req.replaces),
        replacedBy: related(req.replacedBy),
        suggestedEnd: suggestedEnd(
          products.find((p) => p.id === req.product),
          req,
        ),
        passed: tests.filter(([path]) => testResult(wb, path) === true).length,
        failed: tests.some(([path]) => testResult(wb, path) === false),
        review: null,
        anomalies: [],
      } satisfies RequirementDetail;
    }
    case "recette_requirement_test_proposal": {
      const req = entry(r, project, args.id as string).requirement;
      const criterion = args.criterion as string | null;
      const mine = linksOf(r, project, req.id);
      const tally = new Map<string, number>();
      for (const [path] of mine) {
        const parent = path.includes("/") ? path.slice(0, path.lastIndexOf("/")) : "";
        tally.set(parent, (tally.get(parent) ?? 0) + 1);
      }
      const best = [...tally].sort((a, b) => b[1] - a[1])[0];
      const folders = wb
        ? [...wb.folders]
            .filter(
              (f) =>
                ![...wb.requests.keys()].some(
                  (k) => k.startsWith(`${f}/`) && !k.slice(f.length + 1).includes("/"),
                ),
            )
            .sort((a, b) => a.localeCompare(b))
        : [];
      const version = products.flatMap((p) => p.versions).find((v) => v.id === req.since);
      const text = req.criteria.find((c) => c.id === criterion)?.text ?? req.title;
      return {
        requirement: req.id,
        title: req.title,
        name: shortName(text),
        criteria: req.criteria.map((c) => ({
          ...c,
          tests: mine.filter(([, cs]) => cs.includes(c.id)).length,
        })),
        checked:
          criterion !== null && req.criteria.some((c) => c.id === criterion) ? [criterion] : [],
        folder: best?.[0] ?? "",
        folderTests: best?.[1] ?? 0,
        folders,
        version: version?.id ?? null,
        versionNumber: version?.number ?? null,
        endpoints: [...req.endpoints],
      } satisfies TestProposal;
    }
    case "recette_requirement_test_create": {
      const req = entry(r, project, args.id as string).requirement;
      const t = args.test as NewCoveringTest;
      if (!wb) throw new Error("faux cœur : établi absent");
      const created = handleWorkbench(wb, "tree_create_test", {
        project,
        parent: t.folder,
        name: t.name,
      }) as CreatedTest;
      if (products.some((p) => p.versions.some((v) => v.id === req.since)))
        recette.testVersions.set(created.folder, req.since);
      links(r, project).set(
        created.folder,
        t.criteria.length === 0 ? [`exig:${req.id}`] : t.criteria.map((c) => `exig:${req.id}#${c}`),
      );
      const m = t.endpoint ? /^(\S+)\s+(\S+)$/.exec(t.endpoint.trim()) : null;
      const step = wb.requests.get(created.step);
      if (m && step) {
        step.method = (m[1] ?? "GET").toUpperCase() as typeof step.method;
        step.url = `{{baseUrl}}${m[2] ?? ""}`;
      }
      return created;
    }
    case "recette_requirement_propose":
      return propose(s, args.folder as string);
    case "recette_requirement_create": {
      const n = args.requirement as NewRequirement;
      const id = checkId(n.id);
      const p = productOf(products, n.product);
      position(p, n.since);
      checkFree(s, id);
      if (n.draft.folder !== "" && !s.folders.has(n.draft.folder))
        fail("notFound", `Le dossier « ${n.draft.folder} » n'existe plus.`);
      const req: Requirement = {
        format: 1,
        id,
        title: "",
        description: "",
        product: p.id,
        type: n.draft.type,
        criticality: n.draft.criticality,
        criteria: [],
        lastCriterion: 0,
        since: n.since,
        source: "",
        endpoints: [],
      };
      applyDraft(req, n.draft);
      s.entries.set(id, { folder: n.draft.folder, requirement: req });
      return change(r, project, wb, id);
    }
    case "recette_requirement_check": {
      const e = entry(r, project, args.id as string);
      const p = products.find((x) => x.id === e.requirement.product);
      const until = suggestedEnd(p, e.requirement);
      const at = p && until ? p.versions.findIndex((v) => v.id === until) : -1;
      return {
        changes: changes(e.requirement, args.draft as RequirementDraft),
        replacementId: propose(s, e.folder),
        until,
        from: p && at >= 0 ? (p.versions[at + 1]?.id ?? null) : null,
      } satisfies RequirementCheck;
    }
    case "recette_requirement_edit": {
      const e = entry(r, project, args.id as string);
      const d = args.draft as RequirementDraft;
      const until = args.until as string | null;
      if (until === null) {
        applyDraft(e.requirement, d);
        e.folder = d.folder;
        return change(r, project, wb, e.requirement.id);
      }
      const p = productOf(products, e.requirement.product);
      const at = position(p, until);
      const next =
        p.versions[at + 1] ??
        fail("invalidRequest", `Aucune version ne suit ${p.versions[at]?.number ?? ""}.`);
      const newId = checkId((args.replacement as string | null) ?? propose(s, e.folder));
      checkFree(s, newId);
      const copy = JSON.parse(JSON.stringify(e.requirement)) as Requirement;
      applyDraft(copy, d);
      Object.assign(copy, { id: newId, since: next.id, replaces: e.requirement.id });
      delete copy.until;
      delete copy.replacedBy;
      e.requirement.until = until;
      e.requirement.replacedBy = newId;
      s.entries.set(newId, { folder: d.folder, requirement: copy });
      return change(r, project, wb, newId);
    }
    case "recette_requirement_terminate": {
      const e = entry(r, project, args.id as string);
      const until = args.until as string | null;
      if (until === null) {
        if (e.requirement.replacedBy)
          fail("invalidRequest", "Elle est remplacée : elle reste terminée.");
        delete e.requirement.until;
      } else {
        const p = productOf(products, e.requirement.product);
        if (position(p, until) < position(p, e.requirement.since))
          fail("invalidRequest", "Elle ne peut pas prendre fin avant sa création.");
        e.requirement.until = until;
      }
      return change(r, project, wb, e.requirement.id);
    }
    case "recette_requirement_duplicate": {
      const e = entry(r, project, args.id as string);
      const id = propose(s, e.folder);
      const copy = JSON.parse(JSON.stringify(e.requirement)) as Requirement;
      Object.assign(copy, { id, title: `${copy.title} (copie)` });
      delete copy.until;
      delete copy.replaces;
      delete copy.replacedBy;
      s.entries.set(id, { folder: e.folder, requirement: copy });
      return change(r, project, wb, id);
    }
    case "recette_requirement_move": {
      const e = entry(r, project, args.id as string);
      const folder = args.folder as string;
      if (folder !== "" && !s.folders.has(folder)) fail("notFound", "Ce dossier n'existe plus.");
      e.folder = folder;
      return change(r, project, wb, e.requirement.id);
    }
    case "recette_requirement_delete": {
      const id = args.id as string;
      entry(r, project, id);
      const token = push(r, project);
      s.entries.delete(id);
      s.retired.add(id);
      for (const [path, tags] of links(r, project)) {
        links(r, project).set(
          path,
          tags.filter((t) => t !== `exig:${id}` && !t.startsWith(`exig:${id}#`)),
        );
      }
      return change(r, project, wb, id, token);
    }
    case "recette_requirement_folder_create": {
      const parent = args.parent as string;
      const name = (args.name as string).trim();
      if (name === "") fail("invalidName", "Donnez un nom au dossier.");
      const path = parent === "" ? name : `${parent}/${name}`;
      if ([...s.folders].some((f) => f.toLowerCase() === path.toLowerCase()))
        fail("nameTaken", `« ${name} » existe déjà dans ce dossier.`);
      s.folders.add(path);
      return change(r, project, wb, path);
    }
    case "recette_requirement_folder_rename":
    case "recette_requirement_folder_move": {
      const folder = args.folder as string;
      const to =
        cmd === "recette_requirement_folder_rename"
          ? [...folder.split("/").slice(0, -1), (args.name as string).trim()].join("/")
          : [args.parent as string, folder.split("/").at(-1) ?? folder].filter(Boolean).join("/");
      if (within(to, folder) && to !== folder)
        fail("invalidRequest", "Un dossier ne se range pas dans lui-même.");
      if (to !== folder && s.folders.has(to))
        fail("nameTaken", "Ce nom existe déjà dans ce dossier.");
      const re = (f: string) => (within(f, folder) ? to + f.slice(folder.length) : f);
      s.folders = new Set([...s.folders].map(re));
      for (const e of s.entries.values()) e.folder = re(e.folder);
      return change(r, project, wb, to);
    }
    case "recette_requirement_folder_delete": {
      const folder = args.folder as string;
      const target =
        (args.target as string | null) ??
        (folder.includes("/") ? folder.slice(0, folder.lastIndexOf("/")) : "");
      const token = push(r, project);
      for (const e of s.entries.values()) if (within(e.folder, folder)) e.folder = target;
      s.folders = new Set([...s.folders].filter((f) => !within(f, folder)));
      return change(r, project, wb, null, token);
    }
    case "recette_requirement_cover": {
      const id = args.id as string;
      const criterion = args.criterion as string | null;
      const tests = args.tests as string[];
      const req = entry(r, project, id).requirement;
      if (req.until !== undefined)
        fail("invalidRequest", `${id} est terminée : un test ne peut plus la couvrir.`);
      if (criterion !== null && !req.criteria.some((c) => c.id === criterion))
        fail("invalidRequest", `${id} n'a pas de critère ${criterion}.`);
      const known = links(r, project);
      const added = tests.filter((test) => !isLinked(known.get(test) ?? [], id, criterion));
      if (added.length === 0) {
        const target = criterion === null ? id : `${id} · ${criterion}`;
        const only = tests.length === 1 ? tests[0]?.split("/").at(-1) : undefined;
        fail(
          "invalidRequest",
          only ? `« ${only} » est déjà lié à ${target}.` : `Ces tests sont déjà liés à ${target}.`,
        );
      }
      const token = push(r, project);
      const tag = criterion === null ? `exig:${id}` : `exig:${id}#${criterion}`;
      for (const test of added) known.set(test, [...(known.get(test) ?? []), tag]);
      return {
        change: change(r, project, wb, id, token),
        tests: added,
      } satisfies RequirementCovered;
    }
    case "recette_requirement_undo": {
      const saved = r.undo.get(args.token as string);
      if (!saved || saved.project !== project)
        fail("undoExpired", "Cette action ne peut plus être annulée.");
      r.undo.delete(args.token as string);
      if (saved) {
        r.projects[project] = saved.store;
        r.links[project] = saved.links;
      }
      return view(r, project, wb);
    }
    case "recette_requirement_import_pick":
    case "recette_requirement_import_preview":
      return r.csv ? importPlan(r, project, args).preview : null;
    case "recette_requirement_import": {
      const token = push(r, project);
      const { planned } = importPlan(r, project, args);
      for (const e of planned) {
        let current = "";
        for (const part of e.folder.split("/").filter(Boolean)) {
          current = current === "" ? part : `${current}/${part}`;
          s.folders.add(current);
        }
        s.entries.set(e.requirement.id, e);
      }
      return change(r, project, wb, planned[0]?.requirement.id ?? null, token);
    }
    default:
      return undefined;
  }
}

/** Fichier « choisi » par « Importer (CSV) » : lignes déjà lues (le cœur lit le CSV). */
export interface FakeCsv {
  file: string;
  rows: { id?: string; title: string; folder?: string; type?: Requirement["type"] }[];
}

function importPlan(
  r: FakeRequirements,
  project: string,
  args: Record<string, unknown>,
): { preview: ImportPreview; planned: Entry[] } {
  const csv = r.csv ?? fail("notFound", "Aucun fichier.");
  const s = copyStore(store(r, project));
  const base = args.folder as string;
  const planned: Entry[] = [];
  const rows = csv.rows.map((row, i) => {
    const folder = [base, row.folder ?? ""].filter(Boolean).join("/");
    const out = {
      line: i + 2,
      id: row.id ?? "",
      title: row.title,
      folder,
      problem: null as string | null,
    };
    if (row.title.trim() === "") {
      out.problem = "intitulé vide";
      return out;
    }
    const id = row.id ?? propose(s, folder);
    if (s.entries.has(id)) {
      out.problem = `${id} existe déjà dans ce projet.`;
      return out;
    }
    const requirement: Requirement = {
      format: 1,
      id,
      title: row.title,
      description: "",
      product: args.product as string,
      type: row.type ?? "business",
      criticality: "medium",
      criteria: [],
      lastCriterion: 0,
      since: args.since as string,
      source: "",
      endpoints: [],
    };
    out.id = id;
    const e = { folder, requirement };
    s.entries.set(id, e);
    planned.push(e);
    return out;
  });
  return {
    preview: {
      file: csv.file,
      path: `/tmp/${csv.file}`,
      columns: ["Identifiant", "Intitulé", "Type", "Dossier"],
      ignored: [],
      rows,
      ready: planned.length,
    },
    planned,
  };
}

/** Matrice de couverture (6.2-d), comme `req_links::attach_matrix` : exécutions terminées. */
export function attachMatrix(
  coverage: Coverage,
  environments: string[],
  executions: {
    environment: string;
    started: string;
    finished: string;
    cancelled: boolean;
    tests: { path: string; outcome: string }[];
  }[],
  testsOf: (id: string) => string[],
): void {
  const done = executions.filter((e) => e.finished !== "" && !e.cancelled);
  const latest = (env: string) =>
    done.filter((e) => e.environment === env).sort((a, b) => b.started.localeCompare(a.started))[0];
  const cell = (e: (typeof done)[number], tests: string[]): CoverageCell => {
    const played = e.tests.filter((t) => tests.includes(t.path)).map((t) => t.outcome);
    if (played.includes("failed")) return "failed";
    if (played.includes("passed")) return "passed";
    return "notRun";
  };
  for (const row of [...coverage.rows, ...coverage.priorities]) {
    const tests = testsOf(row.id);
    row.cells = environments.map((env) => {
      if (tests.length === 0) return "noTest";
      const e = latest(env);
      return e ? cell(e, tests) : "notRun";
    });
    const last = done
      .filter((e) => e.tests.some((t) => tests.includes(t.path)))
      .sort((a, b) => b.started.localeCompare(a.started))[0];
    row.validated = last !== undefined && cell(last, tests) === "passed";
  }
  coverage.validated = coverage.rows.filter((r) => r.validated).length;
  coverage.environments = environments;
}
