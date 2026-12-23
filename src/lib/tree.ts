/**
 * Lectures d'affichage dans l'arborescence fournie par le cœur (`TreeNode`) : aucune règle, le cœur
 * décide déjà ce qu'est un test (`TreeNode.test`).
 */
import { countLabel } from "@/lib/format";
import type { TreeNode } from "@/types/ipc";

/** Dossier de l'arborescence (`TreeNode` de nature `folder`). */
export type FolderNode = Extract<TreeNode, { kind: "folder" }>;

/** Dossier `path` de l'arborescence, s'il existe. */
export function findFolder(nodes: TreeNode[], path: string): FolderNode | null {
  for (const node of nodes) {
    if (node.kind !== "folder") continue;
    if (node.path === path) return node;
    const found = findFolder(node.children, path);
    if (found) return found;
  }
  return null;
}

/** Test qui range la requête `path`, si son dossier en est un (une étape). */
export function testOf(nodes: TreeNode[], path: string): FolderNode | null {
  const folder = path.split("/").slice(0, -1).join("/");
  if (folder === "") return null;
  const node = findFolder(nodes, folder);
  return node?.test ? node : null;
}

/**
 * Test dont la requête `path` est une étape : c'est lui qui la montre, elle n'a pas de page à elle
 * (docs/plan-test-une-page.md, R2). La requête d'une attente, rangée dans le même dossier, n'est pas
 * une étape.
 */
export function stepTestOf(nodes: TreeNode[], path: string): FolderNode | null {
  const test = testOf(nodes, path);
  const file = path.split("/").at(-1);
  return test?.flowSteps.some((s) => s.kind === "request" && s.file === file) ? test : null;
}

/**
 * Chemins des lignes visibles, dans l'ordre affiché : un dossier replié (`open` faux) cache ses
 * enfants. Sert à garder l'arrêt de tabulation de l'arbre sur une ligne affichée (AC1).
 */
export function visiblePaths(nodes: TreeNode[], open: (folder: FolderNode) => boolean): string[] {
  const paths: string[] = [];
  const walk = (list: TreeNode[]): void => {
    for (const node of list) {
      paths.push(node.path);
      if (node.kind === "folder" && open(node)) walk(node.children);
    }
  };
  walk(nodes);
  return paths;
}

/** Ce que range un dossier, pour la vue du dossier (4.1-a bis, AM37). */
export interface FolderSummary {
  /** Tests rangés directement dans le dossier. */
  tests: number;
  /** Sous-dossiers qui ne sont pas des tests. */
  folders: number;
  /** Requêtes libres rangées directement (hors test). */
  requests: number;
  /** Tests du dossier et de tous ses sous-dossiers. */
  total: number;
}

/** Tests d'un nœud et de ses sous-dossiers. */
export function testCount(node: TreeNode): number {
  if (node.kind !== "folder") return 0;
  if (node.test) return 1;
  return node.children.reduce((sum, child) => sum + testCount(child), 0);
}

/**
 * Tests du référentiel, dans l'ordre de l'arborescence ; pas les utilisations d'un template, qui ne
 * jouent que lui (docs/plan-creer-en-glissant.md, R6).
 */
export function testsIn(nodes: TreeNode[]): FolderNode[] {
  return nodes.flatMap((node) => {
    if (node.kind !== "folder" || node.template !== null) return [];
    return node.test ? [node] : testsIn(node.children);
  });
}

/** Comptage d'affichage d'un dossier : tests, sous-dossiers, requêtes libres, tests au total. */
export function folderSummary(folder: FolderNode): FolderSummary {
  let tests = 0;
  let folders = 0;
  let requests = 0;
  for (const child of folder.children) {
    if (child.kind === "request") requests += 1;
    else if (child.test) tests += 1;
    else folders += 1;
  }
  return { tests, folders, requests, total: testCount(folder) };
}

/** Nœud `path` de l'arborescence (dossier, test ou requête), s'il y est. */
export function findNode(nodes: TreeNode[], path: string): TreeNode | null {
  for (const node of nodes) {
    if (node.path === path) return node;
    if (node.kind === "folder" && path.startsWith(`${node.path}/`)) {
      return findNode(node.children, path);
    }
  }
  return null;
}

/** Nouveau chemin de `path` quand `from` devient `to` ; `null` s'il n'est ni lui ni dessous. */
export function movedPath(path: string, from: string, to: string): string | null {
  if (path === from) return to;
  return path.startsWith(`${from}/`) ? `${to}${path.slice(from.length)}` : null;
}

/** Dossier parent d'un chemin (`""` à la racine). */
export function parentPath(path: string): string {
  const index = path.lastIndexOf("/");
  return index < 0 ? "" : path.slice(0, index);
}

/** Ancêtres d'un chemin, du plus haut au plus proche (`a`, `a/b` pour `a/b/c`). */
export function ancestors(path: string): string[] {
  const parts = path.split("/").slice(0, -1);
  return parts.map((_, index) => parts.slice(0, index + 1).join("/"));
}

/**
 * Où crée Ctrl+N (étude des parcours, T1) depuis la ligne ou l'onglet `path` : le dossier de la
 * ligne (lui-même s'il est un dossier ordinaire), ou le test qui la range, où l'on ajoute une
 * étape. Hors du référentiel (chemin inconnu), la racine.
 */
export function creationPlace(
  nodes: TreeNode[],
  path: string | null,
): { folder: string; test: string | null } {
  const node = path === null ? null : findNode(nodes, path);
  if (node === null) return { folder: "", test: null };
  const folder = node.kind === "folder" ? node : findFolder(nodes, parentPath(node.path));
  if (folder === null) return { folder: "", test: null };
  return folder.test
    ? { folder: parentPath(folder.path), test: folder.path }
    : { folder: folder.path, test: null };
}

/** « 4 tests · 1 requête libre · 2 sous-dossiers » : en-tête d'un dossier (4.1-a bis). */
export function folderCounts(folder: FolderNode): string[] {
  const counts = folderSummary(folder);
  const parts = [countLabel(counts.tests, "test", "tests")];
  if (counts.requests > 0)
    parts.push(countLabel(counts.requests, "requête libre", "requêtes libres"));
  if (counts.folders > 0) parts.push(countLabel(counts.folders, "sous-dossier", "sous-dossiers"));
  return parts;
}
