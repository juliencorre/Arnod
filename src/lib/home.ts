/**
 * Accueil d'un projet (docs/plan-accueil-du-projet.md, PA5, PA6 ; 1.2-d ter) : lignes de « À corriger »
 * et de « Récents », d'après le référentiel de tests et les statuts publiés par le cœur, qui dit seul
 * ce qui est réussi ou en échec ; « Accès rapide » tant que rien n'a été joué. Affichage seulement.
 */
import type { SectionIconName } from "@/components/ui/sectionIcons";
import { firstLine } from "@/lib/flow";
import { countLabel } from "@/lib/format";
import { hasVerdict } from "@/lib/status";
import { type FolderNode, findNode, parentPath } from "@/lib/tree";
import type {
  ContractSummary,
  RequestStatus,
  RequestStatuses,
  RunView,
  TreeNode,
  TreeStep,
} from "@/types/ipc";

/** Ce qu'un projet sait commencer, depuis « ⋯ » ou les quatre départs d'un projet vide. */
export type HomeStart = "import" | "contract" | "test" | "environment";

/** Lignes montrées d'une liste avant « Voir les N autres ». */
export const SHOWN = 5;

/** « Récents » : autant de lignes au plus. */
export const RECENT = 5;

/** Un test, l'utilisation d'un template ou une requête libre, déjà joué. */
export interface HomeEntry {
  path: string;
  name: string;
  passed: boolean;
  /** Fin de sa dernière exécution. */
  at: number;
  /** En échec : l'étape fautive et la raison ; sinon, où il est rangé. */
  detail: string;
  /** Étape fautive d'un test, à montrer. */
  step: TreeStep | null;
}

export interface HomeLists {
  /** En échec, le plus récent d'abord. */
  toFix: HomeEntry[];
  /** Réussis, le plus récent d'abord. */
  recent: HomeEntry[];
}

function capitalized(text: string): string {
  return text.charAt(0).toLocaleUpperCase("fr") + text.slice(1);
}

/** « code 404 », « sans réponse » ou « assertion en échec ». */
function requestFailure(status: RequestStatus): string {
  if (status.httpStatus === undefined) return "sans réponse";
  return status.httpStatus >= 400 ? `code ${String(status.httpStatus)}` : "assertion en échec";
}

/**
 * Ce qui a mis un test en échec : « Étape 2 · Lire le client · code 404 ». L'étape que le cœur donne,
 * sinon la première requête en échec, comme la page du test (`defaultStep`).
 */
function testFailure(
  test: FolderNode,
  { failure }: RequestStatus,
  statuses: RequestStatuses,
): Pick<HomeEntry, "detail" | "step"> {
  const statusOf = (step: TreeStep | undefined): RequestStatus | undefined =>
    step?.file == null ? undefined : statuses[`${test.path}/${step.file}`];
  const index = test.flowSteps.findIndex((step) =>
    failure ? step.id === failure.step : statusOf(step)?.passed === false,
  );
  const step = test.flowSteps[index];
  const request = statusOf(step);
  const reason = failure?.reason
    ? firstLine(failure.reason)
    : request
      ? requestFailure(request)
      : "";
  if (step === undefined) return { detail: capitalized(reason || "en échec"), step: null };
  const name =
    step.file === null
      ? step.name
      : test.children.find((child) => child.path === `${test.path}/${step.file ?? ""}`)?.name;
  const parts = [`Étape ${String(index + 1)}`, name === test.name ? "" : name, reason];
  return { detail: parts.filter(Boolean).join(" · "), step };
}

/** Ligne de `node` ; `null` : jamais joué, ou un dossier, qui n'a pas de résultat à lui. */
function entryOf(node: TreeNode, statuses: RequestStatuses): HomeEntry | null {
  const status = statuses[node.path];
  if (!status || (node.kind === "folder" && !hasVerdict(node))) return null;
  const { path, name } = node;
  const { passed, at } = status;
  if (passed) {
    const folder = parentPath(path).split("/").join(" / ") || "Référentiel";
    return { path, name, passed, at, detail: folder, step: null };
  }
  const failure =
    node.kind === "folder"
      ? testFailure(node, status, statuses)
      : { detail: capitalized(requestFailure(status)), step: null };
  return { path, name, passed, at, ...failure };
}

/** Ligne du test ou de la requête `path` du référentiel `nodes`. */
export function homeEntry(
  nodes: TreeNode[],
  path: string,
  statuses: RequestStatuses,
): HomeEntry | null {
  const node = findNode(nodes, path);
  return node && entryOf(node, statuses);
}

/** Tests, utilisations de template et requêtes libres joués, du référentiel `nodes`. */
export function homeLists(nodes: TreeNode[], statuses: RequestStatuses): HomeLists {
  const entries: HomeEntry[] = [];
  const walk = (list: TreeNode[]): void => {
    for (const node of list) {
      const entry = entryOf(node, statuses);
      if (entry) entries.push(entry);
      else if (node.kind === "folder" && !hasVerdict(node)) walk(node.children);
    }
  };
  walk(nodes);
  entries.sort((a, b) => b.at - a.at);
  return {
    toFix: entries.filter((entry) => !entry.passed),
    recent: entries.filter((entry) => entry.passed).slice(0, RECENT),
  };
}

/** Où en est une ligne dans une exécution en cours. */
export type HomeState = "pending" | "running" | "passed" | "failed";

/** État de la ligne `path` dans l'exécution `run` ; `null` : elle n'en fait pas partie. */
export function runState(run: RunView, path: string): HomeState | null {
  const lines = run.items.filter((item) => item.test === path || item.path === path);
  if (lines.length === 0) return null;
  const end = run.ends.find((e) => e.test === path);
  if (end) return end.passed ? "passed" : "failed";
  const any = (...states: string[]): boolean => lines.some((line) => states.includes(line.status));
  if (!any("pending", "running")) return any("failed", "error", "cancelled") ? "failed" : "passed";
  return lines.every((line) => line.status === "pending") ? "pending" : "running";
}

/** Une ligne telle qu'elle se montre : son résultat, et où en est l'exécution qui la rejoue. */
export interface HomeRow {
  path: string;
  name: string;
  detail: string;
  /** Dernier résultat, gardé tant qu'une exécution ne l'a pas remplacé ; `null` : jamais jouée. */
  passed: boolean | null;
  /** Attend son tour dans une exécution, ou se joue ; `null` : au repos. */
  progress: "pending" | "running" | null;
  /** Fin de la dernière exécution. */
  at: number | null;
  /** Sa nature, pour une ligne jamais jouée. */
  icon?: SectionIconName;
}

/**
 * Ligne de l'accueil. Pendant une exécution qui la rejoue (`state`), elle garde son texte jusqu'à son
 * nouveau résultat (R7) : « Réussi » s'il était à corriger, la nouvelle raison sinon. `now` : son
 * dernier statut, que le cœur diffuse à part du run ; tant qu'il n'est pas arrivé, elle se joue.
 */
export function homeRow(
  before: HomeEntry,
  now: HomeEntry | null,
  state: HomeState | null,
): HomeRow {
  const { path, name, detail, passed, at } = before;
  const settled = state === "passed" || state === "failed";
  if (settled && now && now.at > at && now.passed === (state === "passed")) {
    const kept = now.passed && !passed ? "Réussi" : now.detail;
    return { path, name, detail: kept, passed: now.passed, progress: null, at: now.at };
  }
  return { path, name, detail, passed, progress: settled ? "running" : state, at };
}

/** « Accès rapide » : autant de lignes au plus, de quoi tenir au premier écran. */
const SHORTCUTS = 6;

function shortcut(node: TreeNode): Pick<HomeRow, "icon" | "detail"> {
  if (node.kind === "request")
    return { icon: "requests", detail: node.method ?? "Requête illisible" };
  if (node.test) return { icon: "tests", detail: countLabel(node.steps, "étape", "étapes") };
  return { icon: "folder", detail: countLabel(node.requestCount, "requête", "requêtes") };
}

/**
 * « Accès rapide », tant qu'aucun test n'a été joué (R6) : la racine du référentiel puis les
 * contrats, dans l'ordre de la barre latérale.
 */
export function homeShortcuts(nodes: TreeNode[], contracts: ContractSummary[]): HomeRow[] {
  const rest = { passed: null, progress: null, at: null };
  const entries = nodes.map((node): HomeRow => ({
    path: node.path,
    name: node.name,
    ...shortcut(node),
    ...rest,
  }));
  const services = contracts.map(({ path, name, error, operationCount }): HomeRow => ({
    path,
    name,
    icon: "contracts",
    detail:
      error === null ? countLabel(operationCount, "endpoint", "endpoints") : "Contrat illisible",
    ...rest,
  }));
  return [...entries, ...services].slice(0, SHORTCUTS);
}
