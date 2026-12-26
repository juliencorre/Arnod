/**
 * Tests qu'une campagne joue dans le faux cœur (V7 lot C1 ; docs/plan-recette-courte.md, R3) : le
 * référentiel vu d'une version métier, ce qu'en retient une campagne ou un plan, et ce qu'on leur
 * ajoute (docs/plan-glisser-partout.md, GP4). Les règles sont testées côté Rust
 * (`recette::campaigns`, `recette::versions::applicable`, `recette::selection`).
 */
import type {
  CommandError,
  FailureCategory,
  Product,
  SelectionRefusal,
  TestOutcome,
  TestPlanDraft,
} from "@/types/ipc";

import { normalize } from "./fakeBatch";
import { appliedOf, type FakeRecette } from "./fakeRecette";
import type { FakeWorkbench } from "./fakeWorkbench";

export interface FakeCampaign {
  name: string;
  /** Dossiers entiers, dont les tests à venir ; `""` : tout le référentiel. */
  folders: string[];
  tests: string[];
  tags: string[];
  plan: string | null;
  excluded: Record<string, string[]>;
  conclusions: Record<string, string>;
  closed: boolean;
}

/** Un test d'une exécution et, s'il a échoué, ce qui l'explique. */
export interface FakeExecuted {
  path: string;
  outcome: TestOutcome;
  cause?: string;
  /** Numéro et nom de l'étape fautive. */
  stepNumber?: number;
  step?: string;
  /** Requête de l'étape fautive, tant qu'une anomalie peut partir de son résultat. */
  request?: string;
  category?: FailureCategory;
  recategorized?: boolean;
  durationMs?: number;
}

export interface FakeExecution {
  environment: string;
  number: number;
  started: string;
  finished: string;
  cancelled: boolean;
  tests: FakeExecuted[];
}

export interface FakeValidation {
  product: string;
  campaigns: Map<string, FakeCampaign>;
  /** Exécutions, par campagne. */
  executions: Map<string, FakeExecution[]>;
}

/** Validations et plans d'un projet. */
export interface CampaignStore {
  validations: Map<string, FakeValidation>;
  plans: Map<string, TestPlanDraft>;
}

export const fail = (kind: CommandError["kind"], message: string): never => {
  throw { kind, message } satisfies CommandError;
};

export const same = (a: string, b: string): boolean =>
  a.trim().toLowerCase() === b.trim().toLowerCase();

export function slug(name: string): string {
  return name
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

/** Identifiant libre : `base`, puis `base-2`… */
export function freeId(base: string, taken: (id: string) => boolean, fallback: string): string {
  const root = base === "" ? fallback : base;
  let id = root;
  let n = 2;
  while (taken(id)) id = `${root}-${String(n++)}`;
  return id;
}

/** Test du référentiel ; `applies` : il vaut pour la version demandée. */
export interface Known {
  path: string;
  name: string;
  tags: string[];
  version: string | null;
  applies: boolean;
}

export function productsOf(recette: FakeRecette, project: string): Product[] {
  return recette.products[project] ?? [];
}

export function versionOf(products: Product[], id: string) {
  for (const p of products) {
    const v = p.versions.find((x) => x.id === id);
    if (v) return { product: p, version: v };
  }
  return null;
}

/** Un test vaut pour `version` : sans version métier, ou la copie que retient cette version. */
function applicable(
  wb: FakeWorkbench,
  recette: FakeRecette,
  project: string,
  version: string | undefined,
): (path: string) => boolean {
  const products = productsOf(recette, project);
  const found = version === undefined ? null : versionOf(products, version);
  if (!found) return () => true;
  const groups = appliedOf(recette, wb, found.product, found.version.id).tests;
  return (path) => {
    const group = groups.find((g) => g.versions.some((v) => v.path === path));
    if (group) return group.retained === path;
    const tag = recette.testVersions.get(path);
    return tag === undefined || versionOf(products, tag) === null;
  };
}

/** Tests du référentiel : dossiers sans sous-dossier qui portent une requête. */
export function knownTests(
  wb: FakeWorkbench,
  recette: FakeRecette,
  project: string,
  forVersion?: string,
): Known[] {
  const folders = [...wb.folders];
  const requests = [...wb.requests.keys()];
  const isTest = (f: string) =>
    !folders.some((o) => o.startsWith(`${f}/`)) &&
    requests.some((r) => r.startsWith(`${f}/`) && !r.slice(f.length + 1).includes("/"));
  const products = productsOf(recette, project);
  const applies = applicable(wb, recette, project, forVersion);
  return folders
    .filter(isTest)
    .sort((a, b) => a.localeCompare(b))
    .map((path) => {
      const parts = path.split("/");
      const tags = parts.flatMap(
        (_, i) => wb.folderTags.get(parts.slice(0, i + 1).join("/")) ?? [],
      );
      const id = recette.testVersions.get(path);
      return {
        path,
        name: parts[parts.length - 1] ?? path,
        tags,
        version: id ? (versionOf(products, id)?.version.number ?? null) : null,
        applies: applies(path),
      };
    });
}

const under = (path: string, folder: string): boolean =>
  folder === "" || path === folder || path.startsWith(`${folder}/`);

export function planTests(plan: TestPlanDraft, known: Known[]): string[] {
  return known
    .filter((t) => plan.tests.includes(t.path) || plan.folders.some((f) => under(t.path, f)))
    .map((t) => t.path);
}

export function campaignTests(
  campaign: FakeCampaign,
  plan: TestPlanDraft | undefined,
  known: Known[],
): { tests: string[]; missing: string[] } {
  const fromPlan = new Set(plan ? planTests(plan, known) : []);
  const tagged = (t: Known) =>
    campaign.tags.length > 0 && campaign.tags.some((w) => t.tags.some((x) => same(x, w)));
  const inFolder = (t: Known) => t.applies && campaign.folders.some((f) => under(t.path, f));
  return {
    tests: known
      .filter(
        (t) => campaign.tests.includes(t.path) || fromPlan.has(t.path) || tagged(t) || inFolder(t),
      )
      .map((t) => t.path),
    missing: campaign.tests.filter((p) => !known.some((t) => t.path === p)),
  };
}

/** Ce qu'une campagne ou un plan joue déjà. */
export interface Played {
  tests: string[];
  /** Dossiers suivis. */
  folders: string[];
}

/** Éléments de `paths` qui ne sont pas encore joués, ou ce qui les refuse. */
export function unplayed(
  known: Known[],
  played: Played,
  paths: string[],
): string[] | SelectionRefusal {
  const added = [];
  for (const path of normalize(paths)) {
    const test = known.some((t) => t.path === path);
    if (!test && !known.some((t) => t.applies && under(t.path, path))) return "noTest";
    const already = test
      ? played.tests.includes(path)
      : played.folders.some((folder) => under(path, folder));
    if (!already) added.push(path);
  }
  return added.length === 0 ? "played" : added;
}

export function refusedText(why: SelectionRefusal, name: string, paths: string[]): string {
  const only = paths.length === 1 ? paths[0]?.split("/").at(-1) : undefined;
  if (why === "closed") return `${name} est clôturée : rouvrez-la pour y ajouter un test.`;
  if (why === "played")
    return only ? `${name} joue déjà « ${only} ».` : `${name} joue déjà tous ces tests.`;
  return only
    ? `« ${only} » ne contient aucun test.`
    : "Seuls des tests, ou des dossiers qui en contiennent, se jouent ici.";
}

/** Ajoute `added` aux tests et dossiers choisis : un dossier remplace ce qu'il contient. */
export function include(
  known: Known[],
  chosen: Pick<FakeCampaign, "tests" | "folders">,
  added: string[],
): void {
  for (const path of added) {
    if (known.some((t) => t.path === path)) chosen.tests.push(path);
    else {
      chosen.folders = [...chosen.folders.filter((folder) => !under(folder, path)), path];
      chosen.tests = chosen.tests.filter(
        (test) => !under(test, path) || !known.some((t) => t.applies && t.path === test),
      );
    }
  }
}

export function playedOn(campaign: FakeCampaign, tests: string[], env: string): string[] {
  const excluded = campaign.excluded[env] ?? [];
  return tests.filter((t) => !excluded.includes(t));
}
