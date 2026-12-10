/**
 * Faux cœur de la note de qualité (V9 lot B, 4.11-a et 4.11-b) : le même barème que
 * `core/src/quality/` (six critères, A ≥ 85 … E), calculé sur les requêtes du faux référentiel.
 * Les opérations des contrats viennent du faux cœur des contrats.
 */
import type {
  FolderQuality,
  QualityAction,
  QualityCriterion,
  QualityCriterionId,
  RequestDoc,
  TestQuality,
  TreeNode,
} from "@/types/ipc";

import { buildTree, type FakeWorkbench } from "./fakeWorkbench";

/** Une opération d'un contrat : `POST /orders` et le chemin du contrat. */
export interface QualityOperation {
  key: string;
  contract: string;
}

const MAX: Record<QualityCriterionId, number> = {
  status: 20,
  body: 20,
  contract: 15,
  data: 15,
  literals: 15,
  duration: 15,
};
const LABEL: Record<QualityCriterionId, string> = {
  status: "Code HTTP vérifié à chaque étape",
  body: "Corps de la réponse vérifié",
  contract: "Conformité au contrat",
  data: "Données passées d'une étape à l'autre",
  literals: "Valeurs écrites en dur",
  duration: "Durée bornée",
};
const SHORT: Record<QualityCriterionId, string> = {
  status: "code HTTP",
  body: "corps non vérifié",
  contract: "contrat",
  data: "données",
  literals: "valeurs en dur",
  duration: "durée",
};

export function grade(score: number): string {
  if (score >= 85) return "A";
  if (score >= 65) return "B";
  if (score >= 45) return "C";
  if (score >= 25) return "D";
  return "E";
}

const plural = (n: number, word: string) => (n === 1 ? `1 ${word}` : `${String(n)} ${word}s`);
const share = (max: number, n: number, total: number) =>
  total === 0 ? 0 : Math.floor((max * n) / total);
const isBody = (t: string) => t === "body" || t.startsWith("body.") || t.startsWith("/");
const isDuration = (t: string) => t === "responseTime";

function pathOf(url: string): string {
  const noVars = url.replace(/^\{\{[^}]+\}\}/, "").replace(/^https?:\/\/[^/]+/, "");
  return noVars.split("?")[0] ?? "";
}

function served(template: string, path: string): boolean {
  const t = template.split("/").filter(Boolean);
  const p = path.split("/").filter(Boolean);
  if (p.length < t.length) return false;
  const tail = p.slice(p.length - t.length);
  return t.every((s, i) => s.startsWith("{") || s === tail[i]);
}

function literals(r: RequestDoc): string[] {
  const out: string[] = [];
  const walk = (v: unknown): void => {
    if (typeof v === "string") {
      if (!v.includes("{{") && v.trim() !== "") out.push(v);
    } else if (Array.isArray(v)) v.forEach(walk);
    else if (v !== null && typeof v === "object") Object.values(v).forEach(walk);
  };
  const variant = r.body.variants[r.body.selected];
  if (r.body.kind === "json" && variant) {
    try {
      walk(JSON.parse(variant.content));
    } catch {
      // Corps illisible : aucune valeur lue.
    }
  }
  for (const p of r.params)
    if (p.enabled && p.kind === "query" && !p.value.includes("{{") && p.value.trim() !== "")
      out.push(p.value);
  return out;
}

function criterion(
  id: QualityCriterionId,
  detail: string,
  points: number,
  action: QualityAction | undefined,
): QualityCriterion {
  const max = MAX[id];
  const mark = points >= max ? "met" : points > 0 ? "partial" : "missed";
  const c: QualityCriterion = { id, label: LABEL[id], detail, points, max, mark };
  if (points < max && action) c.action = action;
  return c;
}

const open = (label: string, step: string, assertion: boolean): QualityAction => ({
  label,
  step,
  assertion,
});

export function score(
  path: string,
  name: string,
  steps: { path: string; request: RequestDoc }[],
  operations: QualityOperation[],
): TestQuality | null {
  const first = steps[0];
  if (!first) return null;
  const total = steps.length;
  const criteria: QualityCriterion[] = [];

  const noStatus = steps.filter(
    (s) => !s.request.assertions.some((a) => a.enabled && a.target === "status"),
  );
  const withStatus = total - noStatus.length;
  criteria.push(
    criterion(
      "status",
      `${String(withStatus)} / ${plural(total, "étape")}`,
      share(20, withStatus, total),
      noStatus[0] && open("Vérifier le code HTTP", noStatus[0].path, true),
    ),
  );

  const counts = steps.map(
    (s) => s.request.assertions.filter((a) => a.enabled && isBody(a.target)).length,
  );
  const assertions = counts.reduce((a, b) => a + b, 0);
  const checked = counts.filter((n) => n > 0).length;
  const lacking = steps[counts.findIndex((n) => n === 0)];
  criteria.push(
    criterion(
      "body",
      assertions === 0
        ? "aucune assertion sur le corps"
        : `${plural(assertions, "assertion")} sur ${plural(checked, "étape")}`,
      share(20, checked, total),
      lacking && open("Ajouter une assertion sur le corps", lacking.path, true),
    ),
  );

  const called = steps.map((s) =>
    operations.find((o) => {
      const [m, t] = o.key.split(" ");
      return m === s.request.method && t !== undefined && served(t, pathOf(s.request.url));
    }),
  );
  const linked = called.filter(Boolean).length;
  const missing = called.findIndex((o) => o === undefined);
  const missingStep = steps[missing];
  criteria.push(
    criterion(
      "contract",
      operations.length === 0
        ? "aucun contrat dans le projet"
        : missing < 0
          ? `${String(linked)} / ${plural(total, "étape")} d'un contrat`
          : `l'étape ${String(missing + 1)} n'appelle aucune opération d'un contrat`,
      share(15, linked, total),
      operations.length > 0 && missingStep
        ? {
            label: "Voir le contrat",
            step: missingStep.path,
            assertion: false,
            contract: operations[0]?.contract ?? "",
          }
        : undefined,
    ),
  );

  let passed: string | undefined;
  steps.forEach((s, i) => {
    for (const e of s.request.extractions)
      if (
        e.enabled &&
        passed === undefined &&
        steps.slice(i + 1).some((n) => JSON.stringify(n.request).includes(`{{${e.name}}}`))
      )
        passed = e.name;
  });
  criteria.push(
    criterion(
      "data",
      total === 1
        ? "une seule étape"
        : passed !== undefined
          ? `${passed} extrait puis relu`
          : "aucune valeur extraite puis relue",
      total === 1 || passed !== undefined ? 15 : 0,
      open("Extraire une valeur", first.path, false),
    ),
  );

  const found = steps.flatMap((s) => literals(s.request).map((v) => ({ path: s.path, v })));
  const shown = found
    .slice(0, 2)
    .map((f) => `« ${f.v} »`)
    .join(", ");
  criteria.push(
    criterion(
      "literals",
      found.length === 0
        ? "toutes les valeurs viennent de variables"
        : `${plural(found.length, "valeur")} : ${shown}${found.length > 2 ? ", …" : ""}`,
      found.length === 0 ? 15 : 0,
      found[0] && open("En faire des variables", found[0].path, false),
    ),
  );

  const bounded = (r: RequestDoc) =>
    r.assertions.some((a) => a.enabled && isDuration(a.target) && a.origin !== "default");
  const n = steps.filter((s) => bounded(s.request)).length;
  const defaults = steps.some((s) =>
    s.request.assertions.some((a) => a.enabled && isDuration(a.target) && a.origin === "default"),
  );
  const unbounded = steps.find((s) => !bounded(s.request));
  criteria.push(
    criterion(
      "duration",
      n === total
        ? "durée fixée à chaque étape"
        : defaults
          ? "durée par défaut (5 s)"
          : "aucune durée vérifiée",
      share(15, n, total),
      unbounded && open("Fixer une durée", unbounded.path, true),
    ),
  );

  const total100 = criteria.reduce((a, c) => a + c.points, 0);
  return {
    path,
    name,
    score: total100,
    grade: grade(total100),
    criteria,
    lost: criteria
      .filter((c) => c.mark !== "met")
      .map((c) => SHORT[c.id])
      .join(", "),
  };
}

function find(nodes: TreeNode[], path: string): TreeNode | null {
  for (const node of nodes) {
    if (node.kind !== "folder") continue;
    if (node.path === path) return node;
    const found = find(node.children, path);
    if (found) return found;
  }
  return null;
}

function scoreNode(
  wb: FakeWorkbench,
  node: TreeNode,
  operations: QualityOperation[],
): TestQuality | null {
  if (node.kind !== "folder" || !node.test) return null;
  const steps = node.children.flatMap((c) => {
    const request = c.kind === "request" ? wb.requests.get(c.path) : undefined;
    return c.kind === "request" && request ? [{ path: c.path, request }] : [];
  });
  return score(node.path, node.name, steps, operations);
}

export function handleQuality(
  wb: FakeWorkbench,
  cmd: string,
  args: Record<string, unknown>,
  operations: QualityOperation[],
): unknown {
  if (cmd !== "quality_test" && cmd !== "quality_folder") return undefined;
  const path = String(args.path);
  const tree = buildTree(wb);
  const node = find(tree, path);
  if (cmd === "quality_test") return node ? scoreNode(wb, node, operations) : null;
  const tests: TestQuality[] = [];
  const collect = (n: TreeNode): void => {
    const q = scoreNode(wb, n, operations);
    if (q) tests.push(q);
    else if (n.kind === "folder") n.children.forEach(collect);
  };
  if (node) collect(node);
  else if (path === "") tree.forEach(collect);
  const distribution = [0, 0, 0, 0, 0];
  for (const t of tests) {
    const i = "ABCDE".indexOf(t.grade);
    distribution[i] = (distribution[i] ?? 0) + 1;
  }
  const out: FolderQuality = { path, tests, distribution };
  if (tests.length > 0) {
    const average = Math.floor(
      (tests.reduce((a, t) => a + t.score, 0) + Math.floor(tests.length / 2)) / tests.length,
    );
    out.average = average;
    out.grade = grade(average);
  }
  return out;
}
