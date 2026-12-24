/**
 * Étiquettes proposées à la saisie avec leur nombre (écran 4.9-a) : comptage d'affichage des
 * étiquettes des requêtes du projet (fournies par le cœur dans l'arborescence) et propositions qui
 * répondent au texte tapé. Sans casse ni accents ; la casse la plus utilisée est montrée.
 */
import type { TreeNode } from "@/types/ipc";

/** Étiquette du projet et nombre d'éléments qui la portent : des requêtes, ou des tests. */
export interface TagCount {
  tag: string;
  count: number;
}

/** En minuscules, sans accents, pour comparer. */
export function foldTag(tag: string): string {
  return tag.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
}

/**
 * Étiquettes de plusieurs éléments, de la plus portée à la moins portée, puis par nom. Un élément ne
 * compte qu'une fois par étiquette ; l'orthographe la plus utilisée est montrée.
 */
export function rankTags(items: Iterable<readonly string[]>): TagCount[] {
  const byKey = new Map<string, { count: number; spellings: Map<string, number> }>();
  for (const tags of items) {
    for (const [key, tag] of new Map(tags.map((t) => [foldTag(t), t]))) {
      const entry = byKey.get(key) ?? { count: 0, spellings: new Map<string, number>() };
      entry.count += 1;
      entry.spellings.set(tag, (entry.spellings.get(tag) ?? 0) + 1);
      byKey.set(key, entry);
    }
  }
  return [...byKey.values()]
    .map(({ count, spellings }) => {
      let tag = "";
      let uses = 0;
      for (const [spelling, n] of spellings) {
        if (n > uses) {
          tag = spelling;
          uses = n;
        }
      }
      return { tag, count };
    })
    .sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag, "fr"));
}

/** Étiquettes des requêtes de `nodes`, avec leur nombre de requêtes. */
export function tagCounts(nodes: readonly TreeNode[]): TagCount[] {
  const requests = (list: readonly TreeNode[]): string[][] =>
    list.flatMap((node) => (node.kind === "folder" ? requests(node.children) : [node.tags]));
  return rankTags(requests(nodes));
}

/** Propositions pour le texte tapé `query` : début d'étiquette d'abord, puis contenu. */
export interface TagSuggestions {
  items: TagCount[];
  /** Texte à créer (« + Créer « no » ») ; `null` si vide ou déjà une étiquette du projet. */
  create: string | null;
}

/** Nombre de propositions montrées. */
export const MAX_TAG_SUGGESTIONS = 8;

/**
 * Étiquettes du projet qui répondent à `query`, sans celles que la requête porte déjà (`taken`).
 * Texte vide : les plus utilisées.
 */
export function suggestTags(
  counts: readonly TagCount[],
  query: string,
  taken: readonly string[],
): TagSuggestions {
  const q = foldTag(query.trim());
  const takenKeys = new Set(taken.map(foldTag));
  const free = counts.filter((c) => !takenKeys.has(foldTag(c.tag)));
  const starts = free.filter((c) => foldTag(c.tag).startsWith(q));
  const contains =
    q === "" ? [] : free.filter((c) => !foldTag(c.tag).startsWith(q) && foldTag(c.tag).includes(q));
  const exists = counts.some((c) => foldTag(c.tag) === q) || takenKeys.has(q);
  return {
    items: [...starts, ...contains].slice(0, MAX_TAG_SUGGESTIONS),
    create: q === "" || exists ? null : query.trim(),
  };
}

/** La liste `tags` contient chacune des étiquettes `wanted` (sans casse ni accents). */
export function hasTags(tags: readonly string[], wanted: readonly string[]): boolean {
  const own = new Set(tags.map(foldTag));
  return wanted.every((tag) => own.has(foldTag(tag)));
}

/**
 * Tests d'un nœud et ceux qui portent les étiquettes `wanted` (V2, 4.9-b) : un test (dossier
 * d'étapes) compte si l'une de ses étapes les porte (une étape hérite des étiquettes de son test),
 * une requête hors test compte pour elle-même. Comptage d'affichage, sur les étiquettes
 * effectives fournies par le cœur.
 */
export function taggedTests(
  node: TreeNode,
  wanted: readonly string[],
): { matching: number; total: number } {
  if (node.kind === "request") {
    return { matching: hasTags(node.tags, wanted) ? 1 : 0, total: 1 };
  }
  if (node.test) {
    const hit = node.children.some((c) => c.kind === "request" && hasTags(c.tags, wanted));
    return { matching: hit ? 1 : 0, total: 1 };
  }
  return node.children.reduce(
    (sum, child) => {
      const part = taggedTests(child, wanted);
      return { matching: sum.matching + part.matching, total: sum.total + part.total };
    },
    { matching: 0, total: 0 },
  );
}
