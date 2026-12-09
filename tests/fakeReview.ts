/**
 * Faux cœur de l'analyse d'impact (V8 lot C, 6.6-a à 6.6-e) : les causes « à revoir » par
 * projet, « Toujours valable » et son « Annuler », la levée par une modification enregistrée
 * (R7). Le marquage d'une exigence modifiée est appelé par le faux cœur (`fakeCore.ts`) autour
 * de `recette_requirement_edit`.
 */
import type {
  ContractComparison,
  Requirement,
  RequirementChangeLine,
  ReviewCause,
  ReviewChange,
  ReviewTest,
  ReviewView,
} from "@/types/ipc";

import type { FakeRequirements } from "./fakeRequirements";

interface Store {
  last: number;
  causes: ReviewCause[];
}

export interface FakeReview {
  projects: Record<string, Store>;
  undo: Map<string, { project: string; store: Store }>;
  /** Horodatage des causes (`AAAA-MM-JJTHH:MM`, UTC). */
  now: string;
  by: string;
}

export function createFakeReview(): FakeReview {
  return { projects: {}, undo: new Map(), now: "2026-12-09T13:10", by: "Moi" };
}

function store(rv: FakeReview, project: string): Store {
  rv.projects[project] ??= { last: 0, causes: [] };
  return rv.projects[project];
}

export function reviewView(rv: FakeReview, project: string): ReviewView {
  const s = store(rv, project);
  const contracts: ReviewCause[] = [];
  for (const c of [...s.causes].reverse())
    if (c.kind === "contract" && !contracts.some((k) => k.subject === c.subject))
      contracts.push(structuredClone(c));
  const causes = s.causes
    .filter((c) => c.tests.length > 0)
    .reverse()
    .map((c) => structuredClone(c));
  const tests: string[] = [];
  for (const t of causes.flatMap((c) => c.tests)) if (!tests.includes(t.path)) tests.push(t.path);
  return { causes, tests, contracts };
}

function add(rv: FakeReview, project: string, cause: Omit<ReviewCause, "id">): ReviewCause | null {
  if (cause.tests.length === 0 && cause.kind === "requirement") return null;
  const s = store(rv, project);
  s.causes = s.causes.filter((c) => !(c.subject === cause.subject && c.tests.length === 0));
  s.last += 1;
  const full = { ...cause, id: `R${String(s.last)}` };
  s.causes.push(full);
  return full;
}

/** Changements de sens d'une exigence (critères, type, criticité), comme le cœur. */
export function requirementChanges(
  before: Requirement,
  after: Requirement,
): RequirementChangeLine[] {
  const out: RequirementChangeLine[] = [];
  for (const old of before.criteria) {
    const now = after.criteria.find((c) => c.id === old.id);
    if (!now) out.push({ what: old.id, before: old.text, after: "" });
    else if (now.text !== old.text) out.push({ what: old.id, before: old.text, after: now.text });
  }
  for (const c of after.criteria)
    if (!before.criteria.some((o) => o.id === c.id))
      out.push({ what: c.id, before: "", after: c.text });
  return out;
}

function summary(changes: RequirementChangeLine[]): string {
  return changes
    .map((c) =>
      c.before === ""
        ? `${c.what} ajouté`
        : c.after === ""
          ? `${c.what} retiré`
          : `${c.what} modifié`,
    )
    .join(", ");
}

/** IM1 : l'exigence modifiée marque les tests qui la couvrent (`tests` : chemin et critères). */
export function markRequirement(
  rv: FakeReview,
  project: string,
  before: Requirement,
  after: Requirement,
  tests: { path: string; criteria: string[] }[],
): ReviewCause | null {
  const changes = requirementChanges(before, after);
  if (changes.length === 0) return null;
  const changed = changes.map((c) => c.what);
  return add(rv, project, {
    kind: "requirement",
    subject: after.id,
    title: after.title,
    summary: summary(changes),
    at: rv.now,
    by: rv.by,
    changes,
    previous: structuredClone(before),
    tests: tests.map((t) => {
      const aimed = t.criteria.filter((c) => changed.includes(c));
      return {
        path: t.path,
        name: t.path.split("/").at(-1) ?? t.path,
        reason:
          aimed.length === 0 ? `${after.id} modifiée` : `${after.id} ${aimed.join(", ")} modifié`,
      };
    }),
  });
}

/** IM2 : un contrat comparé marque les tests qui appellent un endpoint modifié ou retiré. */
export function markContract(
  rv: FakeReview,
  project: string,
  subject: string,
  title: string,
  comparison: ContractComparison,
  calling: [string, string][],
): ReviewCause | null {
  const tests: ReviewTest[] = [];
  for (const [path, key] of calling) {
    const e = comparison.endpoints.find((x) => x.key === key);
    if (!e || e.kind === "added") continue;
    tests.push({
      path,
      name: path.split("/").at(-1) ?? path,
      reason:
        e.kind === "removed"
          ? `${key} retiré en v${comparison.current}`
          : e.details[0]
            ? `${key} : ${e.details[0]}`
            : `${key} modifié`,
      endpoint: key,
    });
  }
  const modified = comparison.endpoints.filter((e) => e.kind === "modified").length;
  const added = comparison.endpoints.filter((e) => e.kind === "added").length;
  const removed = comparison.endpoints.filter((e) => e.kind === "removed").length;
  const part = (n: number, one: string, many: string): string =>
    n === 0 ? `aucun ${one}` : `${String(n)} ${n > 1 ? many : one}`;
  return add(rv, project, {
    kind: "contract",
    subject,
    title,
    summary: `v${comparison.current} · ${
      modified === 0
        ? "aucun endpoint modifié"
        : `${String(modified)} ${modified > 1 ? "endpoints modifiés" : "endpoint modifié"}`
    } · ${part(added, "ajouté", "ajoutés")} · ${part(removed, "retiré", "retirés")}`,
    at: rv.now,
    by: rv.by,
    changes: [],
    comparison: structuredClone(comparison),
    tests,
  });
}

function lift(rv: FakeReview, project: string, lifted: (test: string) => boolean): number {
  const s = store(rv, project);
  let n = 0;
  for (const c of s.causes) {
    const before = c.tests.length;
    c.tests = c.tests.filter((t) => !lifted(t.path));
    n += before - c.tests.length;
  }
  if (n > 0) s.causes = s.causes.filter((c) => c.tests.length > 0 || c.kind === "contract");
  return n;
}

/** R7 : une modification enregistrée de `path` lève le repère de son test. */
export function liftOnSave(rv: FakeReview, project: string, path: string): number {
  return lift(rv, project, (t) => path === t || path.startsWith(`${t}/`));
}

export function handleReview(rv: FakeReview, cmd: string, args: Record<string, unknown>): unknown {
  if (!cmd.startsWith("recette_review")) return undefined;
  const project = args.project as string;
  switch (cmd) {
    case "recette_review":
      return reviewView(rv, project);
    case "recette_review_valid": {
      const tests = args.tests as string[];
      const saved = structuredClone(store(rv, project));
      const lifted = lift(rv, project, (t) => tests.includes(t));
      let undo: string | null = null;
      if (lifted > 0) {
        undo = `annuler-revoir-${String(rv.undo.size + 1)}`;
        rv.undo.set(undo, { project, store: saved });
      }
      return { view: reviewView(rv, project), lifted, undo } satisfies ReviewChange;
    }
    case "recette_review_undo": {
      const entry = rv.undo.get(args.token as string);
      if (entry?.project !== project)
        throw Object.assign(new Error("Cette action ne peut plus être annulée."), {
          kind: "undoExpired",
        });
      rv.undo.delete(args.token as string);
      rv.projects[project] = entry.store;
      return reviewView(rv, project);
    }
    default:
      return undefined;
  }
}

/** Comparaison de démonstration de l'API Commandes (6.6-c). */
export const COMMANDES_COMPARISON: ContractComparison = {
  previous: "2.4.0",
  current: "2.5.0",
  endpoints: [
    {
      key: "POST /orders",
      method: "POST",
      path: "/orders",
      summary: "Créer une commande",
      kind: "modified",
      breaking: true,
      details: ["items[].qty devient obligatoire, minimum 1"],
    },
    {
      key: "GET /orders/{id}",
      method: "GET",
      path: "/orders/{id}",
      summary: "Lire une commande",
      kind: "modified",
      breaking: true,
      details: ["status (réponse) : cancelled → canceled"],
    },
    {
      key: "GET /orders/{id}/tracking",
      method: "GET",
      path: "/orders/{id}/tracking",
      summary: "Suivre une commande",
      kind: "added",
      breaking: false,
      details: [],
    },
  ],
};

/**
 * Données de la maquette (6.6-a, 6.6-e) : EX-PAI-012 passe de 100 € à 50 € et marque ses tests,
 * l'API Commandes passe en v2.5.0 et marque « Créer une commande ».
 */
export function boutiqueReview(rv: FakeReview, req: FakeRequirements, project: string): void {
  const entry = req.projects[project]?.entries.get("EX-PAI-012");
  if (entry) {
    const before = structuredClone(entry.requirement);
    const c2 = entry.requirement.criteria.find((c) => c.id === "C2");
    if (c2) c2.text = c2.text.replace("100 €", "50 €");
    const links = req.links[project] ?? new Map<string, string[]>();
    const tests = [...links.entries()]
      .filter(([, tags]) => tags.some((t) => t.startsWith("exig:EX-PAI-012")))
      .map(([path, tags]) => ({
        path,
        criteria: tags
          .filter((t) => t.startsWith("exig:EX-PAI-012#"))
          .map((t) => t.split("#")[1] ?? ""),
      }));
    rv.now = "2026-12-09T09:20";
    markContract(rv, project, "contracts/commandes.yaml", "API Commandes", COMMANDES_COMPARISON, [
      ["commandes/Créer une commande", "POST /orders"],
    ]);
    rv.now = "2026-12-09T13:10";
    markRequirement(rv, project, before, entry.requirement, tests);
  }
}
