/**
 * Liste des anomalies d'une version ou d'un projet (docs/plan-recette-courte.md, RE9, RE11 ; 6.4-b,
 * 6.4-b bis) : ses lignes, les critères de son filtre et ce qu'elle dit quand elle est vide. Affichage
 * seulement : le cœur range les anomalies, les plus récentes d'abord.
 */
import type { Criterion } from "@/components/ui/listFilter";
import type { MenuItem } from "@/components/ui/menu";
import { age, isOpen, SEVERITY_LABELS, shortDate, STATUS_LABELS } from "@/lib/anomalies";
import type { AnomaliesView, AnomalySummary } from "@/types/ipc";

/** Statuts que montre la liste : l'un du cycle, ou l'un de ses deux regroupements. */
export type StatusFilter =
  "open" | "created" | "acknowledged" | "inProgress" | "toVerify" | "closed" | "all";

/** Critères d'un onglet ; la version n'en est pas un : elle donne son nom à la page. */
export interface AnomalyFilter {
  /** `null` : tous les environnements. */
  environment: string | null;
  status: StatusFilter;
}

const STATUSES: readonly StatusFilter[] = [
  "open",
  "created",
  "acknowledged",
  "inProgress",
  "toVerify",
  "closed",
  "all",
];

const FILTER_LABELS: Record<StatusFilter, string> = {
  open: "Ouvertes",
  created: "Créées",
  acknowledged: "Prises en compte",
  inProgress: "En correction",
  toVerify: "À vérifier",
  closed: "Clôturées",
  all: "Toutes",
};

function hasStatus({ status }: AnomalySummary, filter: StatusFilter): boolean {
  if (filter === "all") return true;
  if (filter === "open" || filter === "closed") return isOpen(status) === (filter === "open");
  return status === filter;
}

/** Anomalies d'une version ; `null` : celles de tout le projet. */
export function ofVersion(
  list: readonly AnomalySummary[],
  version: string | null,
): AnomalySummary[] {
  return list.filter((a) => version === null || a.version === version);
}

export function filterAnomalies(
  list: readonly AnomalySummary[],
  { environment, status }: AnomalyFilter,
): AnomalySummary[] {
  return list.filter(
    (a) => (environment === null || a.environment === environment) && hasStatus(a, status),
  );
}

// --- Lignes ------------------------------------------------------------------------------------

export interface AnomalyItem {
  id: string;
  title: string;
  /** Statut ; dans la liste de toutes les versions, la sienne d'abord. */
  note: string;
  severity: string;
  /** Bloquante ou majeure : elle se remarque. */
  high: boolean;
  /** « 47 j ». */
  age: string;
  /** « Créée le 06/11 10:05 ». */
  created: string;
}

/** `versions` : le nom de chaque version, quand la liste en mêle plusieurs. */
export function anomalyItems(
  list: readonly AnomalySummary[],
  versions: readonly VersionChoice[] = [],
): AnomalyItem[] {
  const names = new Map(versions.map((v) => [v.id, v.label]));
  return list.map((a) => ({
    id: a.id,
    title: a.title,
    note: [names.get(a.version), STATUS_LABELS[a.status]].filter(Boolean).join(" · "),
    severity: SEVERITY_LABELS[a.severity],
    high: a.severity !== "minor",
    age: age(a.createdAt),
    created: `Créée le ${shortDate(a.createdAt)}`,
  }));
}

// --- Filtre (6.4-b bis) --------------------------------------------------------------------------

export interface VersionChoice {
  id: string;
  /** « v3 », ou « Boutique v3 » quand plusieurs produits ont des anomalies. */
  label: string;
}

/** Versions qui ont des anomalies, et celle de la page. */
export function versionChoices(view: AnomaliesView, current: string | null): VersionChoice[] {
  const products = view.products
    .map(({ name, versions }) => ({
      name,
      versions: versions.filter((v) => v.open + v.closed > 0 || v.id === current),
    }))
    .filter((p) => p.versions.length > 0);
  return products.flatMap((p) =>
    p.versions.map((v) => ({
      id: v.id,
      label: products.length > 1 ? `${p.name} ${v.number}` : v.number,
    })),
  );
}

/** Les mêmes critères dans une autre version, sauf un environnement qu'elle n'a pas. */
export function filterIn(list: readonly AnomalySummary[], filter: AnomalyFilter): AnomalyFilter {
  const { environment } = filter;
  return list.some((a) => a.environment === environment)
    ? filter
    : { ...filter, environment: null };
}

/** Environnements qui ont des anomalies, dans l'ordre du projet, et celui qui est choisi. */
export function environmentChoices(
  view: AnomaliesView,
  list: readonly AnomalySummary[],
  chosen: string | null,
): string[] {
  const names = new Set(list.map((a) => a.environment));
  if (chosen !== null) names.add(chosen);
  return [...new Set([...view.environments, ...names])].filter((name) => names.has(name));
}

/** « Toutes les versions », « Tous les environnements », dans les identifiants du menu. */
const ANY = "";

/**
 * Entrées de « Filtrer ▾ » ; chacune dit combien d'anomalies elle montrerait. Une version ou un
 * environnement ne se choisit que s'il y en a plusieurs.
 */
export function filterMenu(input: {
  view: AnomaliesView;
  version: string | null;
  filter: AnomalyFilter;
}): MenuItem[] {
  const { view, version, filter } = input;
  const list = ofVersion(view.anomalies, version);
  const count = (from: readonly AnomalySummary[], change: Partial<AnomalyFilter>): string =>
    String(filterAnomalies(from, { ...filter, ...change }).length);

  const choice = (group: string, id: string | null, label: string, detail: string) => ({
    id: `${group}:${id ?? ANY}`,
    label,
    detail,
    radio: true,
    checked: id === (group === "version" ? version : filter.environment),
  });
  const versions = versionChoices(view, version);
  const environments = environmentChoices(view, list, filter.environment);
  const inVersion = (id: string | null): string => {
    const from = ofVersion(view.anomalies, id);
    return count(from, filterIn(from, filter));
  };

  return [
    ...(versions.length > 1
      ? [
          {
            id: "version",
            label: "Version",
            detail: versions.find((v) => v.id === version)?.label ?? "Toutes",
            children: [
              ...versions.map((v) => choice("version", v.id, v.label, inVersion(v.id))),
              {
                ...choice("version", null, "Toutes les versions", inVersion(null)),
                separatorBefore: true,
              },
            ],
          },
        ]
      : []),
    ...(environments.length > 1 || filter.environment !== null
      ? [
          {
            id: "environment",
            label: "Environnement",
            detail: filter.environment ?? "Tous",
            children: [
              ...environments.map((name) =>
                choice("environment", name, name, count(list, { environment: name })),
              ),
              {
                ...choice(
                  "environment",
                  null,
                  "Tous les environnements",
                  count(list, { environment: null }),
                ),
                separatorBefore: true,
              },
            ],
          },
        ]
      : []),
    {
      id: "status",
      label: "Statut",
      detail: FILTER_LABELS[filter.status],
      children: STATUSES.map((status) => ({
        id: `status:${status}`,
        label: FILTER_LABELS[status],
        detail: count(list, { status }),
        radio: true,
        checked: filter.status === status,
      })),
    },
  ];
}

/** Version que choisit une entrée de « Filtrer ▾ » ; `undefined` : elle n'en choisit pas. */
export function chosenVersion(id: string): string | null | undefined {
  if (!id.startsWith("version:")) return undefined;
  const version = id.slice("version:".length);
  return version === ANY ? null : version;
}

/** Ce que change une autre entrée de « Filtrer ▾ ». */
export function filterChange(id: string): Partial<AnomalyFilter> {
  if (id.startsWith("environment:")) {
    const name = id.slice("environment:".length);
    return { environment: name === ANY ? null : name };
  }
  const status = STATUSES.find((s) => id === `status:${s}`);
  return status ? { status } : {};
}

/** Critères posés, montrés au-dessus de la liste. */
export function filterCriteria({ environment, status }: AnomalyFilter): Criterion[] {
  return [
    ...(status === "all" ? [] : [{ id: "status", label: FILTER_LABELS[status] }]),
    ...(environment === null ? [] : [{ id: "environment", label: environment }]),
  ];
}

/** Ce que devient le filtre sans ce critère. */
export function withoutCriterion(id: string): Partial<AnomalyFilter> {
  return id === "status" ? { status: "all" } : { environment: null };
}

/** « Aucune anomalie ouverte », « Aucune anomalie au statut « Créée » ». */
const NONE: Record<StatusFilter, string> = {
  open: " ouverte",
  created: " au statut « Créée »",
  acknowledged: " prise en compte",
  inProgress: " en correction",
  toVerify: " à vérifier",
  closed: " clôturée",
  all: "",
};

/** Une liste vide dit quel critère la vide (R8) ; `name` : « Boutique v3 », vide pour le projet. */
export function emptyLine(
  list: readonly AnomalySummary[],
  filter: AnomalyFilter,
  name: string,
): string {
  const hidden = filterAnomalies(list, { ...filter, status: "all" }).length;
  const what = filter.status === "open" ? "clôturée" : "autre";
  return [
    `Aucune anomalie${NONE[filter.status]}`,
    name === "" ? "" : ` de ${name}`,
    filter.environment === null ? "" : ` sur ${filter.environment}`,
    ".",
    hidden === 0
      ? ""
      : hidden > 1
        ? ` ${String(hidden)} ${what}s sont masquées.`
        : ` 1 ${what} est masquée.`,
  ].join("");
}
