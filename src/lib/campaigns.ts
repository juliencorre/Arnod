/**
 * Affichage des validations, campagnes et plans de test (V7 lot C1, 6.3) : libellés et
 * résumés, purs. Le cœur calcule les tests, les exécutions, l'évolution et le compte rendu.
 */
import type { StateTone } from "@/components/ui/stateTag";
import { rankTags, type TagCount } from "@/lib/tags";
import type {
  CampaignSource,
  CampaignSummary,
  EnvResult,
  Evolution,
  MatrixCell,
  TestOutcome,
  TestPlanDraft,
  TreeNode,
  Verdict,
} from "@/types/ipc";

/** « 04/11 · 09:12 » d'un horodatage `AAAA-MM-JJTHH:MM`. */
export function stampLabel(stamp: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2}))?/.exec(stamp);
  if (!m) return stamp;
  const day = `${m[3] ?? ""}/${m[2] ?? ""}`;
  return m[4] ? `${day} · ${m[4]}:${m[5] ?? ""}` : day;
}

/** « 04/11 » d'un horodatage. */
export function dayLabel(stamp: string): string {
  return stampLabel(stamp).split(" · ")[0] ?? stamp;
}

/** Résultat sur un environnement : « 16/18 · E3 », ou « — » jamais lancée ici. */
export function resultLabel(result: EnvResult, withNumber = true): string {
  if (result.last === null) return "—";
  const ratio = `${String(result.passed)}/${String(result.total)}`;
  return withNumber ? `${ratio} · E${String(result.last)}` : ratio;
}

/** Tous les tests réussis à la dernière exécution. */
export function resultPassed(result: EnvResult): boolean {
  return result.last !== null && result.passed === result.total;
}

/**
 * « tout le référentiel », « d'après le plan « Smoke » », « par étiquettes #smoke », ou rien pour
 * un choix à la main.
 */
export function sourceLabel(source: CampaignSource): string {
  if (source.kind === "all") return "tout le référentiel";
  if (source.kind === "plan") return `d'après le plan « ${source.name} »`;
  if (source.kind === "tags") return `par étiquettes ${source.tags.map((t) => `#${t}`).join(" ")}`;
  return "";
}

/** « 18 tests · 6 exclus en Local · d'après le plan « Smoke » ». */
export function campaignLine(c: CampaignSummary): string {
  const parts = [`${String(c.tests)} test${c.tests > 1 ? "s" : ""}`];
  for (const e of c.excluded)
    parts.push(`${String(e.count)} exclu${e.count > 1 ? "s" : ""} en ${e.environment}`);
  const source = sourceLabel(c.source);
  if (source) parts.push(source);
  return parts.join(" · ");
}

/** État d'une campagne : clôturée, en cours ou jamais lancée. */
export function campaignState(c: { closed: boolean; launched: boolean }): string {
  if (c.closed) return "clôturée";
  return c.launched ? "en cours" : "jamais lancée";
}

/** Teinte de l'état d'une campagne : seule une campagne en cours se remarque. */
export function campaignTone(c: { closed: boolean; launched: boolean }): StateTone {
  return !c.closed && c.launched ? "current" : "neutral";
}

/** Évolution d'un test (6.3-c) : « Corrigé à E3 », « Régression à E3 »… */
export function evolutionLabel(e: Evolution): string {
  switch (e.kind) {
    case "stable":
      return "Stable";
    case "alwaysFailed":
      return "Toujours en échec";
    case "fixed":
      return `Corrigé à E${String(e.since)}`;
    case "regressed":
      return `Régression à E${String(e.since)}`;
    case "failing":
      return `En échec à E${String(e.since)}`;
    case "notRun":
      return "Pas encore joué";
  }
}

/** Ton de l'évolution : réussite, échec ou neutre. */
export function evolutionTone(e: Evolution): "success" | "danger" | "muted" {
  if (e.kind === "fixed") return "success";
  if (e.kind === "regressed" || e.kind === "alwaysFailed" || e.kind === "failing") return "danger";
  return "muted";
}

/** Marque d'un résultat : ✓ réussi, ✕ en échec, ○ pas joué ; jamais la couleur seule. */
export function outcomeMark(outcome: TestOutcome | null): { mark: string; text: string } {
  if (outcome === "passed") return { mark: "✓", text: "réussi" };
  if (outcome === "failed") return { mark: "✕", text: "en échec" };
  return { mark: "○", text: outcome === "notRun" ? "pas joué" : "absent de cette exécution" };
}

/** Case de « Tests réalisés » (6.3-a). */
export function cellMark(cell: MatrixCell): { mark: string; text: string } {
  switch (cell) {
    case "passed":
      return { mark: "✓", text: "réussi" };
    case "failed":
      return { mark: "✕", text: "en échec" };
    case "planned":
      return { mark: "○", text: "prévu, pas encore exécuté" };
    case "excluded":
      return { mark: "hors", text: "exclu de cet environnement" };
  }
}

export const VERDICT_LABELS: Record<Verdict, string> = {
  notRun: "Pas encore exécutée",
  validated: "Validée",
  withReserves: "Validée avec réserves",
  notValidated: "Non validée",
};

export const VERDICT_TONES: Record<Verdict, StateTone> = {
  notRun: "neutral",
  validated: "ok",
  withReserves: "current",
  notValidated: "ko",
};

/** « 15/11 » d'une date `AAAA-MM-JJ`, ou « — ». */
export function dueLabel(date: string): string {
  const m = /^\d{4}-(\d{2})-(\d{2})$/.exec(date);
  return m ? `${m[2] ?? ""}/${m[1] ?? ""}` : "—";
}

// --- Choisir des tests (6.3-b bis, 6.3-c ter, 4.9-c) ----------------------------------------

/** Un test à cocher, sous le dossier qui le range. */
export interface TestChoice {
  path: string;
  name: string;
  /** Version métier du test, si elle n'est pas celle de la campagne. */
  version?: string | null;
  /** Ce qu'il faut savoir d'un test décoché : « exclu de Local ». */
  note?: string;
}

/** Tests d'un même dossier, dans l'ordre du référentiel. */
export interface TestGroup {
  /** « Commandes › Paiement » ; vide à la racine. */
  folder: string;
  tests: TestChoice[];
}

/** Tests du référentiel, dans l'ordre de la barre latérale. */
export function testChoices(nodes: readonly TreeNode[]): TestChoice[] {
  return nodes.flatMap((node) => {
    if (node.kind !== "folder") return [];
    return node.test ? [{ path: node.path, name: node.name }] : testChoices(node.children);
  });
}

/**
 * Range des tests sous leur dossier, sans changer leur ordre. Ceux de la racine viennent d'abord : sans
 * dossier à nommer, ils se liraient sous celui qui précède.
 */
export function testGroups(tests: readonly TestChoice[]): TestGroup[] {
  const groups = new Map<string, TestGroup>();
  for (const test of tests) {
    const folder = test.path.split("/").slice(0, -1).join(" › ");
    const group = groups.get(folder) ?? { folder, tests: [] };
    group.tests.push(test);
    groups.set(folder, group);
  }
  const all = [...groups.values()];
  return [...all.filter((g) => !g.folder), ...all.filter((g) => g.folder)];
}

/**
 * Étiquettes qui choisissent des tests, et combien de tests chacune donne : celles du dossier du
 * test et de ses dossiers parents, comme les compte le cœur (celles d'une étape n'en font pas partie).
 */
export function testTagCounts(nodes: readonly TreeNode[]): TagCount[] {
  const perTest: string[][] = [];
  const visit = (list: readonly TreeNode[], inherited: readonly string[]): void => {
    for (const node of list) {
      if (node.kind !== "folder") continue;
      const tags = [...inherited, ...node.tags];
      if (node.test) perTest.push(tags);
      else visit(node.children, tags);
    }
  };
  visit(nodes, []);
  return rankTags(perTest);
}

// --- Plan de test (6.3-e) -------------------------------------------------------------------

/** Une ligne de la sélection d'un plan : dossier (coché en entier, en partie ou pas) ou test. */
export interface PlanRow {
  kind: "folder" | "test";
  path: string;
  name: string;
  depth: number;
  /** Dossier : `all` (coché en entier), `some`, `none` ; test : `on` ou `off`. */
  state: "all" | "some" | "none" | "on" | "off";
  /** Test ou dossier compris dans un dossier coché en entier : il suit ce dossier. */
  locked: boolean;
  /** Dossier : tests retenus et tests en tout (« 14 / 16 tests »). */
  chosen: number;
  total: number;
}

interface PlanNode {
  kind: string;
  name: string;
  path: string;
  test?: boolean;
  children?: PlanNode[];
}

const within = (path: string, folder: string): boolean =>
  path === folder || path.startsWith(`${folder}/`);

/** Tests d'un arbre, dans l'ordre. */
export function testsOf(nodes: PlanNode[]): string[] {
  return nodes.flatMap((n) =>
    n.kind !== "folder" ? [] : n.test ? [n.path] : testsOf(n.children ?? []),
  );
}

/** Tests retenus par un plan : dossiers entiers et tests choisis. */
export function planChosen(
  nodes: PlanNode[],
  plan: { folders: string[]; tests: string[] },
): string[] {
  return testsOf(nodes).filter(
    (t) => plan.tests.includes(t) || plan.folders.some((f) => within(t, f)),
  );
}

/** Lignes de la sélection (dossiers puis tests, à plat), dans l'ordre de l'arbre. */
export function planRows(
  nodes: PlanNode[],
  plan: { folders: string[]; tests: string[] },
  depth = 0,
  locked = false,
): PlanRow[] {
  const rows: PlanRow[] = [];
  for (const n of nodes) {
    if (n.kind !== "folder") continue;
    if (n.test) {
      const on =
        locked || plan.tests.includes(n.path) || plan.folders.some((f) => within(n.path, f));
      rows.push({
        kind: "test",
        path: n.path,
        name: n.name,
        depth,
        state: on ? "on" : "off",
        locked,
        chosen: on ? 1 : 0,
        total: 1,
      });
      continue;
    }
    const whole = plan.folders.includes(n.path);
    const tests = testsOf(n.children ?? []);
    if (tests.length === 0) continue;
    const chosen = locked || whole ? tests.length : planChosen(n.children ?? [], plan).length;
    rows.push({
      kind: "folder",
      path: n.path,
      name: n.name,
      depth,
      state: locked || whole ? "all" : chosen > 0 ? "some" : "none",
      locked,
      chosen,
      total: tests.length,
    });
    rows.push(...planRows(n.children ?? [], plan, depth + 1, locked || whole));
  }
  return rows;
}

/** Coche ou décoche une ligne ; un dossier coché en entier remplace ce qu'il contient. */
export function togglePlanRow(
  plan: { folders: string[]; tests: string[] },
  row: Pick<PlanRow, "kind" | "path" | "state">,
): { folders: string[]; tests: string[] } {
  if (row.kind === "test") {
    const tests =
      row.state === "on" ? plan.tests.filter((t) => t !== row.path) : [...plan.tests, row.path];
    return { folders: [...plan.folders], tests };
  }
  const outside = (p: string) => !within(p, row.path);
  if (row.state === "all")
    return {
      folders: plan.folders.filter((f) => f !== row.path),
      tests: plan.tests.filter(outside),
    };
  return {
    folders: [...plan.folders.filter(outside), row.path],
    tests: plan.tests.filter(outside),
  };
}

const copyPlan = (plan: TestPlanDraft): TestPlanDraft => ({
  ...plan,
  folders: [...plan.folders],
  tests: [...plan.tests],
});

/**
 * Le plan enregistré est passé de `before` à `after` (un test déposé, « Annuler », une autre fenêtre) :
 * `draft` suit, et garde ce qu'il a de plus, pas encore enregistré.
 */
export function followPlan(
  draft: TestPlanDraft,
  before: TestPlanDraft,
  after: TestPlanDraft,
): TestPlanDraft {
  if (JSON.stringify(draft) === JSON.stringify(before)) return copyPlan(after);
  const text = (key: "name" | "description"): string =>
    draft[key] === before[key] ? after[key] : draft[key];
  const paths = (key: "folders" | "tests"): string[] => [
    ...draft[key].filter((path) => after[key].includes(path) || !before[key].includes(path)),
    ...after[key].filter((path) => !before[key].includes(path) && !draft[key].includes(path)),
  ];
  return {
    name: text("name"),
    description: text("description"),
    folders: paths("folders"),
    tests: paths("tests"),
  };
}

/** « 18 tests · 2 dossiers entiers · 3 tests choisis à la main ». */
export function planSummary(chosen: number, plan: { folders: string[]; tests: string[] }): string {
  const parts = [`${String(chosen)} test${chosen > 1 ? "s" : ""}`];
  if (plan.folders.length > 0)
    parts.push(
      `${String(plan.folders.length)} dossier${plan.folders.length > 1 ? "s" : ""} entier${plan.folders.length > 1 ? "s" : ""}`,
    );
  if (plan.tests.length > 0)
    parts.push(
      `${String(plan.tests.length)} test${plan.tests.length > 1 ? "s" : ""} choisi${plan.tests.length > 1 ? "s" : ""} à la main`,
    );
  return parts.join(" · ");
}
