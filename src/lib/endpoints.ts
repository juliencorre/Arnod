/**
 * Endpoints d'un contrat dans sa page (docs/plan-contrat-une-page.md, CO2, CO4, CO9, CO10) : lignes de
 * la liste, groupes, filtre, marques. Affichage seulement : le cœur lit le contrat, y range les
 * requêtes et compare les versions.
 */
import type { StepMark } from "@/lib/flow";
import { CHANGE_LABELS } from "@/lib/review";
import { fold, parseFilter, type TreeFilter } from "@/lib/treeFilter";
import type { ContractView, EndpointChange, OperationView, ShownStep, SpecKind } from "@/types/ipc";

const SPECS: Record<SpecKind, string> = { openApi3: "OpenAPI", swagger2: "Swagger", wsdl: "WSDL" };

/** Format du contrat (« OpenAPI 3.0.3 ») ; vide s'il est illisible. */
export function specLabel({ kind, specVersion }: ContractView): string {
  return kind === null ? "" : `${SPECS[kind]} ${specVersion}`.trim();
}

/** Au-delà de ce nombre d'endpoints, un filtre précède la liste (CO10). */
export const FILTER_MIN = 15;

/** Ligne de la liste. */
export interface EndpointRow {
  /** Identité de la ligne : elle la garde quand sa requête est créée. */
  id: string;
  /**
   * Requête d'une opération, opération qui n'en a pas encore, requête dont l'opération n'est plus
   * dans le contrat, ou requête supprimée hors d'Arnod dont le brouillon attend une décision.
   */
  kind: "endpoint" | "missing" | "orphan" | "removed";
  /** Requête montrée à droite ; `null` tant que l'opération n'en a pas. */
  path: string | null;
  name: string;
  method: string | null;
  route: string;
  operation: OperationView | null;
  /** Dernier résultat (« ✓ 200 »). */
  mark: StepMark | null;
}

/** Ce que la page sait d'une requête en plus du contrat. */
export interface EndpointFacts {
  /** Nom écrit dans son éditeur ouvert, sinon `null`. */
  nameOf: (path: string) => string | null;
  markOf: (path: string) => StepMark | null;
  /** Requêtes supprimées hors d'Arnod, brouillon gardé. */
  removed: { path: string; name: string }[];
}

/** Lignes d'un contrat, dans son ordre : ses opérations, puis ce qui n'en a pas. */
export function endpointRows(view: ContractView, facts: EndpointFacts): EndpointRow[] {
  const linked = (path: string, name: string) => ({
    path,
    name: facts.nameOf(path) ?? name,
    mark: facts.markOf(path),
  });
  const rows = view.operations.flatMap((operation): EndpointRow[] => {
    const { key, method, path: route } = operation;
    if (operation.requests.length === 0) {
      const name = operation.summary ?? operation.operationId ?? key;
      return [{ id: key, kind: "missing", path: null, name, method, route, operation, mark: null }];
    }
    return operation.requests.map(({ path, name }, index) => ({
      ...linked(path, name),
      id: index === 0 ? key : path,
      kind: "endpoint",
      method,
      route,
      operation,
    }));
  });
  const orphans = view.orphans.map((orphan): EndpointRow => {
    const [, method, route] = /^([A-Z]+) (\/.*)$/.exec(orphan.operation) ?? [];
    return {
      ...linked(orphan.path, orphan.name),
      id: orphan.path,
      kind: "orphan",
      method: method ?? null,
      route: route ?? orphan.operation,
      operation: null,
    };
  });
  const known = new Set([...rows, ...orphans].map((row) => row.path));
  const removed = facts.removed
    .filter(({ path }) => !known.has(path))
    .map(({ path, name }): EndpointRow => ({
      id: path,
      kind: "removed",
      path,
      name,
      method: null,
      route: "Supprimée hors d'Arnod",
      operation: null,
      mark: null,
    }));
  return [...rows, ...orphans, ...removed];
}

/** Première ligne de son opération : celle que désigne le contrat, avec ou sans requête. */
export function isMain(row: EndpointRow): boolean {
  return row.operation?.key === row.id;
}

/** Sa requête peut être créée. */
export function isCreatable(row: EndpointRow): boolean {
  return row.kind === "missing" && row.operation?.supported === true;
}

/** Clés des opérations dont la requête reste à créer. */
export function creatable(rows: readonly EndpointRow[]): string[] {
  return rows.filter(isCreatable).map((row) => row.id);
}

/** Ce que l'onglet du contrat retient pour montrer cette ligne (R1). */
export function endpointRef(row: EndpointRow): ShownStep {
  return row.path === null ? { kind: "other", id: row.id } : { kind: "request", path: row.path };
}

/** Ligne que désigne l'onglet ; une opération, par sa clé, même quand elle a reçu sa requête. */
export function findEndpoint(rows: readonly EndpointRow[], shown: ShownStep): EndpointRow | null {
  return (
    rows.find((row) =>
      shown.kind === "request" ? row.path === shown.path : row.id === shown.id,
    ) ?? null
  );
}

/**
 * Ligne montrée tant qu'aucune n'est choisie (R5) : la première en échec, sinon la première qui a une
 * requête. Aucune tant que le contrat n'en a pas : la page propose de les créer, s'il y en a à créer.
 */
export function defaultEndpoint(rows: readonly EndpointRow[]): EndpointRow | null {
  return (
    rows.find((row) => row.mark?.tone === "ko") ??
    rows.find((row) => row.path !== null) ??
    (rows.some(isCreatable) ? null : (rows[0] ?? null))
  );
}

/** Lignes sous un même titre. */
export interface EndpointGroup {
  id: string;
  /** Tag, ou ce qui réunit les lignes ; `null` quand un titre n'apprendrait rien. */
  title: string | null;
  /** Ce que veut dire le titre. */
  hint?: string;
  rows: EndpointRow[];
}

/**
 * Groupes de la liste, dans l'ordre du contrat : ses tags, titrés s'il y en a plusieurs (CO2), puis
 * « Hors contrat ». `text` : le filtre saisi (CO10).
 */
export function endpointGroups(rows: readonly EndpointRow[], text = ""): EndpointGroup[] {
  const groups = new Map<string, EndpointGroup>();
  for (const row of rows) {
    const id = row.operation ? `tag:${row.operation.tag ?? ""}` : row.kind;
    let group = groups.get(id);
    if (!group) {
      group = { id, ...headingOf(row), rows: [] };
      groups.set(id, group);
    }
    group.rows.push(row);
  }
  const tags = [...groups.keys()].filter((id) => id.startsWith("tag:")).length;
  const filter = parseFilter(text);
  return [...groups.values()]
    .map((group) => ({
      ...group,
      title: tags < 2 && group.id.startsWith("tag:") ? null : group.title,
      rows: filter === null ? group.rows : group.rows.filter((row) => matches(row, filter)),
    }))
    .filter((group) => group.rows.length > 0);
}

function headingOf(row: EndpointRow): Pick<EndpointGroup, "title" | "hint"> {
  if (row.operation) return { title: row.operation.tag ?? "Sans tag" };
  return row.kind === "orphan"
    ? {
        title: "Hors contrat",
        hint: "Requêtes liées à une opération qui n'est plus dans le contrat",
      }
    : { title: null };
}

/**
 * Mêmes termes que le filtre du référentiel : une méthode en capitales, `#tag` pour le début d'un tag,
 * sinon le nom, le chemin, le résumé ou l'identifiant, sans casse ni accents.
 */
function matches(row: EndpointRow, filter: TreeFilter): boolean {
  if (filter.methods.some((method) => method !== row.method)) return false;
  const { summary, operationId, tag } = row.operation ?? {};
  if (!filter.tags.every((start) => fold(tag ?? "").startsWith(start))) return false;
  const text = fold([row.name, row.route, summary, operationId, tag].join(" "));
  return filter.words.every((word) => text.includes(word));
}

/** Pastille sous une ligne, ou dans la comparaison de deux versions. */
export interface EndpointFlag {
  label: string;
  tone: "plain" | "breaking" | "added";
  title?: string;
}

/** Ce qui a changé d'un endpoint depuis la version d'avant (6.6-c, CO9). */
export function changeFlags(change: EndpointChange | undefined): EndpointFlag[] {
  if (!change) return [];
  const flags: EndpointFlag[] = [
    { label: CHANGE_LABELS[change.kind], tone: change.kind === "added" ? "added" : "plain" },
  ];
  if (change.breaking) flags.push({ label: "cassant", tone: "breaking" });
  return flags;
}

/** Pastilles d'une ligne : ce que le contrat dit de son opération, puis ce qui a changé. */
export function endpointFlags(row: EndpointRow, change?: EndpointChange): EndpointFlag[] {
  const operation = isMain(row) ? row.operation : null;
  if (!operation) return [];
  const flags: EndpointFlag[] = [];
  if (operation.deprecated) flags.push({ label: "obsolète", tone: "plain" });
  if (operation.externalRefs) {
    flags.push({
      label: "réf. externe",
      tone: "plain",
      title: "Référence vers un autre fichier : non résolue",
    });
  }
  if (!operation.supported) {
    flags.push({
      label: "non envoyable",
      tone: "plain",
      title: `Arnod n'envoie pas la méthode ${operation.method}`,
    });
  }
  return [...flags, ...changeFlags(change)];
}
