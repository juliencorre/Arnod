/**
 * Liste des exigences d'une page (docs/plan-recette-courte.md, RE8 à RE10 ; 6.2-a à 6.2-a quater) : ses
 * lignes groupées par dossier, les critères de son filtre et ce qu'elle dit quand elle est vide.
 * Affichage seulement : le cœur donne l'état de chaque exigence.
 */
import type { Criterion } from "@/components/ui/listFilter";
import type { MenuItem } from "@/components/ui/menu";
import {
  filterRows,
  folderName,
  KIND_LABELS,
  KINDS,
  STATUS_LABELS,
  within,
  type RequirementFilter,
} from "@/lib/requirements";
import type { Product, RequirementKind, RequirementRow } from "@/types/ipc";

export type RequirementTone = "success" | "danger" | "link" | "muted";

export interface RequirementItem {
  /** Identifiant de l'exigence, ou clé de celle que l'on écrit. */
  id: string;
  code: string;
  title: string;
  /** Dossier sous celui du groupe, ou « brouillon ». */
  note: string;
  critical: boolean;
  /** Dernier résultat ou couverture ; `null` : terminée, ou pas encore créée. */
  mark: { mark: string; text: string; tone: RequirementTone } | null;
  ended: boolean;
  /** Dossier où elle est rangée ; `null` : elle n'est pas encore créée, rien ne se glisse. */
  folder: string | null;
}

export interface RequirementGroup {
  /** Dossier où un dépôt sur ce groupe range l'exigence. */
  folder: string;
  /** Vide quand la page n'a qu'un groupe, le sien. */
  title: string;
  /** Le titre ouvre la page du dossier. */
  opens: boolean;
  items: RequirementItem[];
}

/** Exigence en cours d'écriture, telle que la liste la montre. */
export interface RequirementDraftRow {
  key: string;
  /** `null` : une nouvelle exigence. */
  id: string | null;
  code: string;
  title: string;
  folder: string;
}

const DRAFT = "brouillon";

/** Marque d'une exigence : un test en échec passe avant la couverture. */
export function requirementMark(row: {
  status: RequirementRow["status"];
  failed: boolean;
}): RequirementItem["mark"] {
  if (row.status === "ended") return null;
  if (row.failed) return { mark: "✕", text: "En échec", tone: "danger" };
  const tones = { covered: "success", partial: "link", uncovered: "muted" } as const;
  return { ...STATUS_LABELS[row.status], tone: tones[row.status] };
}

/** Dossier de premier niveau sous `page` qui contient `folder` ; `page` elle-même sinon. */
function groupFolder(page: string, folder: string): string {
  if (folder === page || !within(folder, page)) return page;
  const rest = page === "" ? folder : folder.slice(page.length + 1);
  const first = rest.split("/")[0] ?? "";
  return page === "" ? first : `${page}/${first}`;
}

/** Ce qui reste d'un dossier sous celui de son groupe : « Fractionné / Échéances ». */
function below(group: string, folder: string): string {
  if (folder === group || !within(folder, group)) return "";
  return (group === "" ? folder : folder.slice(group.length + 1)).split("/").join(" / ");
}

function itemOf(
  row: RequirementRow,
  group: string,
  draft: RequirementDraftRow | undefined,
): RequirementItem {
  return {
    id: row.id,
    code: row.id,
    title: draft?.title || row.title,
    note: draft ? DRAFT : below(group, row.folder),
    critical: row.criticality === "critical" && row.status !== "ended",
    mark: requirementMark(row),
    ended: row.status === "ended",
    folder: row.folder,
  };
}

/**
 * Lignes d'une page, groupées par dossier : ceux qu'elle contient directement, puis les exigences
 * rangées dans la page elle-même. Une nouvelle exigence ouvre son groupe.
 */
export function requirementGroups(input: {
  /** Dossier de la page (`""` : tout le référentiel). */
  page: string;
  /** Exigences qui passent le filtre. */
  rows: readonly RequirementRow[];
  drafts: readonly RequirementDraftRow[];
  /** Dossiers de la page qui ne rangent rien : ils se montrent aussi, pour s'ouvrir ou se remplir. */
  empty: readonly string[];
}): RequirementGroup[] {
  const { page, rows, drafts, empty } = input;
  const items = new Map<string, RequirementItem[]>();
  const add = (group: string, item?: RequirementItem): void => {
    const list = items.get(group) ?? [];
    if (item) list.push(item);
    items.set(group, list);
  };
  for (const folder of empty) add(folder);
  for (const draft of drafts) {
    if (draft.id !== null) continue;
    add(groupFolder(page, draft.folder), {
      id: draft.key,
      code: draft.code,
      title: draft.title || "Nouvelle exigence",
      note: DRAFT,
      critical: false,
      mark: null,
      ended: false,
      folder: null,
    });
  }
  const modified = new Map(drafts.map((draft) => [draft.id, draft]));
  for (const row of [...rows].sort((a, b) => a.id.localeCompare(b.id))) {
    const group = groupFolder(page, row.folder);
    add(group, itemOf(row, group, modified.get(row.id)));
  }
  const own = items.get(page) ?? [];
  const groups = [...items]
    .filter(([folder]) => folder !== page)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([folder, list]) => ({ folder, title: folderName(folder), opens: true, items: list }));
  if (own.length === 0) return groups;
  const title = groups.length === 0 ? "" : page === "" ? "Sans dossier" : "Dans ce dossier";
  return [...groups, { folder: page, title, opens: false, items: own }];
}

// --- Filtre (6.2-a quater) ---------------------------------------------------------------------

/** « Tous les produits », dans les identifiants du menu. */
const ANY = "";

/** Entrées de « Filtrer ▾ » ; `products` est vide quand il n'y a rien à choisir. */
export function filterMenu(
  rows: readonly RequirementRow[],
  filter: RequirementFilter,
  products: readonly Product[],
): MenuItem[] {
  const count = (change: Partial<RequirementFilter>): string =>
    String(filterRows([...rows], { ...filter, ...change }).length);
  const chosen = products.find((p) => p.id === filter.product);
  return [
    ...(products.length > 0
      ? [
          {
            id: "product",
            label: "Produit",
            detail: chosen?.name ?? "Tous",
            children: [
              ...products.map((p) => ({
                id: `product:${p.id}`,
                label: p.name,
                detail: count({ product: p.id }),
                radio: true,
                checked: filter.product === p.id,
              })),
              {
                id: `product:${ANY}`,
                label: "Tous les produits",
                detail: count({ product: null }),
                radio: true,
                checked: filter.product === null,
                separatorBefore: true,
              },
            ],
          },
        ]
      : []),
    {
      id: "type",
      label: "Type",
      ...(filter.type === null ? {} : { detail: KIND_LABELS[filter.type] }),
      children: KINDS.map((kind) => ({
        id: `type:${kind}`,
        label: KIND_LABELS[kind],
        detail: count({ type: kind }),
        radio: true,
        checked: filter.type === kind,
      })),
    },
    {
      id: "ended",
      label: "Afficher les terminées",
      checked: filter.showEnded,
      separatorBefore: true,
    },
  ];
}

/** Ce que change une entrée de « Filtrer ▾ » ; choisir de nouveau un type le retire. */
export function filterChange(id: string, filter: RequirementFilter): Partial<RequirementFilter> {
  if (id === "ended") return { showEnded: !filter.showEnded };
  if (id.startsWith("product:")) {
    const product = id.slice("product:".length);
    return { product: product === ANY ? null : product };
  }
  const type = id.slice("type:".length) as RequirementKind;
  return { type: filter.type === type ? null : type };
}

/** Critères posés, montrés au-dessus de la liste ; `product` : le nom de celui qui est choisi. */
export function filterCriteria(filter: RequirementFilter, product: string | null): Criterion[] {
  return [
    ...(product === null ? [] : [{ id: "product", label: product }]),
    ...(filter.type === null ? [] : [{ id: "type", label: KIND_LABELS[filter.type] }]),
    ...(filter.showEnded ? [{ id: "ended", label: "Terminées comprises" }] : []),
  ];
}

/** Ce que devient le filtre sans ce critère. */
export function withoutCriterion(id: string): Partial<RequirementFilter> {
  if (id === "product") return { product: null };
  return id === "type" ? { type: null } : { showEnded: false };
}

/** Le filtre sans les critères qui cacheraient cette exigence : celle que l'on vient de créer se voit. */
export function filterShowing(row: RequirementRow, filter: RequirementFilter): RequirementFilter {
  const all: RequirementFilter = { product: null, text: "", type: null, showEnded: true };
  const passes = (only: Partial<RequirementFilter>): boolean =>
    filterRows([row], { ...all, ...only }).length > 0;
  return {
    product: passes({ product: filter.product }) ? filter.product : null,
    text: passes({ text: filter.text }) ? filter.text : "",
    type: passes({ type: filter.type }) ? filter.type : null,
    showEnded: filter.showEnded || row.status === "ended",
  };
}

/** Une liste vide dit quel critère la vide (R8). */
export function emptyLine(
  rows: readonly RequirementRow[],
  filter: RequirementFilter,
  product: string | null,
): string {
  const text = filter.text.trim();
  const hidden = filter.showEnded
    ? 0
    : filterRows([...rows], { ...filter, showEnded: true }).length;
  return [
    "Aucune exigence",
    ...(hidden > 0 ? [" en vigueur"] : []),
    ...(product === null ? [] : [` de ${product}`]),
    ...(filter.type === null ? [] : [` de type ${KIND_LABELS[filter.type]}`]),
    ...(text === "" ? [] : [` ne contient « ${text} »`]),
    ".",
    ...(hidden === 0
      ? []
      : [hidden > 1 ? ` ${String(hidden)} terminées sont masquées.` : " 1 terminée est masquée."]),
  ].join("");
}
