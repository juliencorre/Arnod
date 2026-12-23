/**
 * Statuts de la dernière exécution, pour la barre latérale (`docs/plan-fin-premier-usage.md`,
 * ST1, ST2, R6). Le cœur garde le statut de chaque requête et le résultat de chaque test, sous le
 * chemin de son dossier (`docs/plan-accueil-du-projet.md`, R1) ; ce module ne fait que des comptages
 * d'affichage.
 */
import { formatDayTime } from "@/lib/format";
import type { RequestStatus, RequestStatuses, TreeNode } from "@/types/ipc";

/** Requêtes d'un dossier ou d'une ressource : réussies, exécutées, total. */
export interface StatusCount {
  passed: number;
  executed: number;
  /** `null` : le compte prend aussi un test qu'une étape d'une autre nature a mis en échec. */
  total: number | null;
}

/** Compte les statuts des requêtes `paths` (R6). */
export function countStatuses(paths: string[], statuses: RequestStatuses | undefined): StatusCount {
  let passed = 0;
  let executed = 0;
  for (const path of paths) {
    const status = statuses?.[path];
    if (!status) continue;
    executed += 1;
    if (status.passed) passed += 1;
  }
  return { passed, executed, total: paths.length };
}

/** Un test, ou l'utilisation d'un template : il a son propre résultat (R1). */
export function hasVerdict(node: TreeNode): boolean {
  return node.kind === "folder" && (node.test || node.template !== null);
}

/**
 * Compte ce qu'un nœud de l'arborescence a joué, sous-dossiers compris (R6). Un test s'y lit sur ses
 * requêtes, sauf quand elles ne disent pas son résultat : réussi, il compte pour réussi en entier ;
 * arrêté par une étape d'une autre nature, cette étape compte pour un échec.
 */
export function countNode(node: TreeNode, statuses: RequestStatuses | undefined): StatusCount {
  if (node.kind === "request") return countStatuses([node.path], statuses);
  const count = node.children.reduce<StatusCount>(
    (sum, child) => {
      const { passed, executed, total } = countNode(child, statuses);
      return {
        passed: sum.passed + passed,
        executed: sum.executed + executed,
        total: sum.total === null || total === null ? null : sum.total + total,
      };
    },
    { passed: 0, executed: 0, total: 0 },
  );
  const verdict = hasVerdict(node) ? statuses?.[node.path] : undefined;
  if (!verdict) return count;
  const { passed, executed } = count;
  if (verdict.passed && executed > 0) return { ...count, passed: executed };
  if (verdict.passed) return { passed: 1, executed: 1, total: null };
  return verdict.failure || passed === executed
    ? { passed, executed: executed + 1, total: null }
    : count;
}

/** Fin des exécutions d'un nœud : ses requêtes et ses tests. */
function playedAt(node: TreeNode, statuses: RequestStatuses): number[] {
  const own = node.kind === "request" || hasVerdict(node) ? statuses[node.path] : undefined;
  const inside =
    node.kind === "folder" ? node.children.flatMap((child) => playedAt(child, statuses)) : [];
  return own ? [own.at, ...inside] : inside;
}

/** Dernière exécution d'un dossier : réussie si tout ce qu'il range l'est ; `null` : jamais joué. */
export function lastPlayed(
  node: TreeNode,
  statuses: RequestStatuses | undefined,
): { passed: boolean; at: number } | null {
  const { passed, executed } = countNode(node, statuses);
  if (!statuses || executed === 0) return null;
  return { passed: passed === executed, at: Math.max(...playedAt(node, statuses)) };
}

/** « Réussie le 9 nov., 14:05 », « Réussi le … » pour un test, ou « En échec le … ». */
export function statusTitle(status: RequestStatus, test = false): string {
  const passed = test ? "Réussi" : "Réussie";
  return `${status.passed ? passed : "En échec"} le ${formatDayTime(status.at)}`;
}

/** « 15 réussies sur 16 exécutées (18 requêtes) ». */
export function countTitle(count: StatusCount): string {
  const plural = (n: number, word: string): string => `${String(n)} ${word}${n > 1 ? "s" : ""}`;
  const played = `${plural(count.passed, "réussie")} sur ${plural(count.executed, "exécutée")}`;
  return count.total === null ? played : `${played} (${plural(count.total, "requête")})`;
}
