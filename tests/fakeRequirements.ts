/**
 * Faux cœur des exigences (V7 lot B1, docs/plan-v7.md) : dossiers, exigences, identifiants
 * retirés et liens des tests, en mémoire. Les règles sont testées côté Rust
 * (`core/src/recette/req_tests.rs`) : il reproduit la forme des réponses du cœur et ses refus
 * principaux.
 */
import type {
  CommandError,
  Criterion,
  CriterionDraft,
  NewRequirement,
  Product,
  Requirement,
  RequirementChangeLine,
  RequirementCheck,
  RequirementDetail,
  RequirementDraft,
  RequirementRow,
  RequirementStatus,
  RequirementsChange,
  RequirementsView,
} from "@/types/ipc";

import type { FakeRecette } from "./fakeRecette";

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

function status(req: Requirement, criteria: string[]): RequirementStatus {
  if (req.until !== undefined) return "ended";
  if (criteria.length === 0) return "uncovered";
  if (criteria.includes("")) return "covered";
  const all = req.criteria.length > 0 && req.criteria.every((c) => criteria.includes(c.id));
  return all ? "covered" : "partial";
}

function row(r: FakeRequirements, project: string, e: Entry): RequirementRow {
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
    status: status(
      req,
      tests.flatMap(([, c]) => c),
    ),
  };
}

function view(r: FakeRequirements, project: string): RequirementsView {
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
    requirements: entries.map((e) => row(r, project, e)),
    problems: [],
  };
}

function change(
  r: FakeRequirements,
  project: string,
  id: string | null = null,
  undo: string | null = null,
): RequirementsChange {
  return { view: view(r, project), id, undo };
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

export function handleRequirements(
  r: FakeRequirements,
  recette: FakeRecette,
  cmd: string,
  args: Record<string, unknown>,
): unknown {
  if (!cmd.startsWith("recette_requirement")) return undefined;
  const project = args.project as string;
  const s = store(r, project);
  const products = recette.products[project] ?? [];
  switch (cmd) {
    case "recette_requirements":
      return view(r, project);
    case "recette_requirement": {
      const e = entry(r, project, args.id as string);
      const req = e.requirement;
      const tests = linksOf(r, project, req.id);
      const related = (id: string | undefined) => {
        const other = id ? s.entries.get(id) : undefined;
        return other ? row(r, project, other) : null;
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
        })),
        replaces: related(req.replaces),
        replacedBy: related(req.replacedBy),
        suggestedEnd: suggestedEnd(
          products.find((p) => p.id === req.product),
          req,
        ),
      } satisfies RequirementDetail;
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
      return change(r, project, id);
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
        return change(r, project, e.requirement.id);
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
      return change(r, project, newId);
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
      return change(r, project, e.requirement.id);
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
      return change(r, project, id);
    }
    case "recette_requirement_move": {
      const e = entry(r, project, args.id as string);
      const folder = args.folder as string;
      if (folder !== "" && !s.folders.has(folder)) fail("notFound", "Ce dossier n'existe plus.");
      e.folder = folder;
      return change(r, project, e.requirement.id);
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
      return change(r, project, id, token);
    }
    case "recette_requirement_folder_create": {
      const parent = args.parent as string;
      const name = (args.name as string).trim();
      if (name === "") fail("invalidName", "Donnez un nom au dossier.");
      const path = parent === "" ? name : `${parent}/${name}`;
      if ([...s.folders].some((f) => f.toLowerCase() === path.toLowerCase()))
        fail("nameTaken", `« ${name} » existe déjà dans ce dossier.`);
      s.folders.add(path);
      return change(r, project, path);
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
      return change(r, project, to);
    }
    case "recette_requirement_folder_delete": {
      const folder = args.folder as string;
      const target =
        (args.target as string | null) ??
        (folder.includes("/") ? folder.slice(0, folder.lastIndexOf("/")) : "");
      const token = push(r, project);
      for (const e of s.entries.values()) if (within(e.folder, folder)) e.folder = target;
      s.folders = new Set([...s.folders].filter((f) => !within(f, folder)));
      return change(r, project, null, token);
    }
    case "recette_requirement_undo": {
      const saved = r.undo.get(args.token as string);
      if (!saved || saved.project !== project)
        fail("undoExpired", "Cette suppression ne peut plus être annulée.");
      r.undo.delete(args.token as string);
      if (saved) {
        r.projects[project] = saved.store;
        r.links[project] = saved.links;
      }
      return view(r, project);
    }
    default:
      return undefined;
  }
}
