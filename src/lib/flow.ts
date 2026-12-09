/**
 * Affichage des tests en schéma (docs/plan-v4.md, 4.3-a à 4.3-e) : libellés des natures, résumé
 * d'une étape, suite écrite « puis → 2 », palette. Aucune règle : le cœur calcule le schéma et
 * le joue ; ce module ne fait que nommer et compter pour l'affichage.
 */
import { OPERATORS } from "@/lib/assertions";
import type {
  Flow,
  FlowCheck,
  FlowStep,
  Protocol,
  RunItem,
  StepKind,
  StepView,
  UiAction,
} from "@/types/ipc";

/** Libellé d'une nature, en capitales sur la ligne (4.3-a « REQUÊTE », « CONDITION »). */
export const KIND_LABELS: Record<StepKind, string> = {
  request: "Requête",
  condition: "Condition",
  loop: "Boucle",
  wait: "Attente",
  variable: "Variable",
  script: "Script",
  test: "Test existant",
  template: "Template",
  nature: "Étape du catalogue",
  ui: "IHM",
  manual: "Manuelle",
};

/** Libellé de la nature d'une étape : celui de sa nature du catalogue (« SQL »), sinon le sien. */
export function stepKindLabel(step: FlowStep): string {
  return step.kind === "nature" && step.nature !== ""
    ? step.nature.toUpperCase()
    : KIND_LABELS[step.kind];
}

/** Raison d'être de chaque nature (4.3-e). */
export const KIND_HINTS: Record<StepKind, string> = {
  request: "Une requête HTTP, comme un test du référentiel",
  condition: "Si … aller à une étape, sinon à une autre",
  loop: "Répéter, ou pour chaque élément d'une liste",
  wait: "Jusqu'à ce qu'une condition soit vraie",
  variable: "Définir ou calculer une valeur pour les étapes suivantes",
  script: "Quelques lignes de JavaScript, isolées",
  test: "Un test du référentiel, appelé tel quel",
  template: "Avec ses paramètres",
  nature: "Une nature du catalogue des étapes, ajoutée au projet",
  ui: "Des actions dans une page web, dans le navigateur du poste",
  manual: "Une personne agit, compare au résultat attendu et répond",
};

/** Famille de couleur d'une nature (jetons `--color-family-*`). */
export const KIND_FAMILY: Record<StepKind, string> = {
  request: "calls",
  condition: "jobs",
  loop: "jobs",
  wait: "jobs",
  variable: "data",
  script: "code",
  test: "messages",
  template: "files",
  nature: "jobs",
  ui: "interface",
  manual: "interface",
};

/**
 * Entrée de la palette : une nature, « SOAP » (V5, 4.3-f), étape requête dont la requête est
 * SOAP (`docs/plan-v5.md`, Q3), ou une nature du catalogue du projet (`nature:<id>`, V6 B2).
 */
export type PaletteEntry = Exclude<StepKind, "nature" | "ui"> | "soap" | `nature:${string}`;

/** Nature du catalogue d'une entrée de la palette (`nature:sql` → `sql`), sinon `null`. */
export function entryNature(entry: PaletteEntry): string | null {
  return entry.startsWith("nature:") ? entry.slice("nature:".length) : null;
}

/** Nature de l'étape d'une entrée de la palette. */
export function entryKind(entry: PaletteEntry): StepKind {
  if (entry === "soap") return "request";
  return entry.startsWith("nature:") ? "nature" : (entry as StepKind);
}

/** Protocole de la requête neuve d'une entrée ; `null` : celui par défaut. */
export function entryProtocol(entry: PaletteEntry): Protocol | null {
  return entry === "soap" ? "soap" : null;
}

/** Raison d'être d'une entrée de la palette. */
export function paletteHint(entry: PaletteEntry): string {
  if (entry === "soap") return "Une opération d'un contrat WSDL, enveloppe XML";
  return entry === "nature:ui" ? KIND_HINTS.ui : KIND_HINTS[entryKind(entry)];
}

/** Famille de couleur d'une entrée de la palette. */
export function paletteFamily(entry: PaletteEntry): string {
  return entry === "nature:ui" ? KIND_FAMILY.ui : KIND_FAMILY[entryKind(entry)];
}

/** Groupes de la palette et du sélecteur (4.3-b, 4.3-e, 4.3-f). */
export const PALETTE: { title: string; kinds: PaletteEntry[] }[] = [
  { title: "Appels", kinds: ["request", "soap"] },
  { title: "Logique", kinds: ["condition", "loop", "wait"] },
  { title: "Données et code", kinds: ["variable", "script"] },
  { title: "Réutiliser", kinds: ["test", "template"] },
  { title: "Intervention", kinds: ["manual"] },
];

/** Libellé d'une nature dans la palette : « REST » pour une requête (4.3-e), « SOAP » (4.3-f). */
export function paletteLabel(kind: PaletteEntry): string {
  if (kind === "soap") return "SOAP";
  const nature = entryNature(kind);
  if (nature === "ui") return KIND_LABELS.ui;
  if (nature !== null) return nature.toUpperCase();
  return kind === "request" ? "REST" : KIND_LABELS[entryKind(kind)];
}

/** Nature écrite sur la ligne d'une étape requête SOAP (4.3-f) ; `null` pour une autre. */
export function soapNature(step: FlowStep, requests: StepView[]): "SOAP" | null {
  return step.kind === "request" && stepRequest(step, requests)?.protocol === "soap"
    ? "SOAP"
    : null;
}

/**
 * Service et opération d'une étape SOAP : « Scoring · CheckCredit » (4.3-f). `services` donne
 * le nom de chaque contrat d'après son chemin.
 */
export function soapDetail(request: StepView, services: Record<string, string>): string {
  const soap = request.soap;
  if (!soap) return requestPath(request);
  const service = services[soap.service] ?? "";
  const parts = [service, soap.operation].filter((part) => part !== "");
  return parts.length > 0 ? parts.join(" · ") : "opération à choisir";
}

/** Fichier de requête que joue une étape (requête, attente). */
export function stepFile(step: FlowStep): string | null {
  if (step.kind === "request") return step.file;
  if (step.kind === "wait") return step.file ?? null;
  return null;
}

/** Requête d'une étape, d'après son fichier. */
export function stepRequest(step: FlowStep, requests: StepView[]): StepView | null {
  const file = stepFile(step);
  return file === null ? null : (requests.find((r) => r.file === file) ?? null);
}

/** Nom affiché d'une étape : celui de sa requête, sinon le sien, sinon sa nature. */
export function stepName(step: FlowStep, requests: StepView[]): string {
  if (step.kind === "request") return stepRequest(step, requests)?.name ?? step.file;
  if (step.name.trim() !== "") return step.name;
  if (step.kind === "test") return step.test.split("/").at(-1) ?? KIND_LABELS.test;
  if (step.kind === "template") return step.template.split("/").at(-1) ?? KIND_LABELS.template;
  return KIND_LABELS[step.kind];
}

/** Valeur d'une condition, en texte. */
function valueText(check: FlowCheck): string {
  const value = check.value;
  if (value === undefined || value === null) return "";
  return typeof value === "string" ? value : String(value);
}

/** Condition en clair, compacte : « status = 201 », « body.status = paid ». */
export function checkLabel(check: FlowCheck): string {
  const value = valueText(check);
  const short: Partial<Record<FlowCheck["operator"], string>> = {
    equals: "=",
    notEquals: "≠",
    lessThan: "<",
    lessOrEqual: "≤",
    greaterThan: ">",
    greaterOrEqual: "≥",
  };
  const op = short[check.operator];
  if (op !== undefined) return `${check.target} ${op} ${value}`.trim();
  const label = OPERATORS.find((o) => o.id === check.operator)?.label ?? check.operator;
  return `${check.target} ${label} ${value}`.trim();
}

/** Durée en secondes, à la française (« 2 s », « 0,5 s »). */
export function seconds(ms: number): string {
  return `${String(ms / 1000).replace(".", ",")} s`;
}

/** Adresse d'une requête sans `{{baseUrl}}` en tête : « /customers/{{client.id}} ». */
export function requestPath(request: StepView): string {
  return request.url.replace(/^\{\{\s*baseUrl\s*\}\}/, "") || request.url;
}

/** Ce que porte une étape (colonne « Données » de 4.3-a, ligne 2 d'un nœud de 4.3-b). */
export function stepSummary(step: FlowStep, requests: StepView[]): string {
  switch (step.kind) {
    case "request": {
      const request = stepRequest(step, requests);
      if (!request) return step.file;
      if (request.soap) return request.soap.operation || "opération à choisir";
      return `${request.method ?? "?"} ${requestPath(request)}`;
    }
    case "condition":
      return checkLabel(step.check);
    case "loop":
      return step.list !== undefined && step.list.trim() !== ""
        ? `pour chaque ${step.item || "item"} de ${step.list}`
        : `${String(step.count ?? 0)} fois`;
    case "wait":
      return `${checkLabel(step.check)} · ${seconds(step.intervalMs)} × ${String(step.attempts)} max`;
    case "variable":
      return step.variable === "" ? "à nommer" : `${step.variable} = ${step.value}`;
    case "script": {
      if (step.rewrite) return `${capitalize(step.rewrite.language)} · à réécrire`;
      const lines = step.code.split("\n").filter((l) => l.trim() !== "").length;
      return `JavaScript · ${String(lines)} ligne${lines > 1 ? "s" : ""}`;
    }
    case "test":
      return step.test === "" ? "test à choisir" : step.test;
    case "template": {
      const names = Object.keys(step.values);
      return step.template === ""
        ? "template à choisir"
        : names.length === 0
          ? "template"
          : `template · ${names.join(", ")}`;
    }
    case "nature": {
      const first =
        step.subject
          .split("\n")
          .find((l) => l.trim() !== "")
          ?.trim() ?? "";
      return first === "" ? "à configurer" : first;
    }
    case "ui":
      return `Navigateur · ${uiCount(step.actions.length)}`;
    case "manual":
      return step.action.trim() === "" ? "à décrire" : firstLine(step.action);
  }
}

/** Première ligne non vide d'un texte. */
function firstLine(text: string): string {
  return (
    text
      .split("\n")
      .find((l) => l.trim() !== "")
      ?.trim() ?? ""
  );
}

/** « 4 actions », « 1 action ». */
export function uiCount(count: number): string {
  return `${String(count)} action${count > 1 ? "s" : ""}`;
}

/**
 * Adresse d'où partir pour enregistrer (V6 lot D1) : la première ouverture de l'étape, si elle
 * est écrite en entier. Une adresse qui garde des variables `{{…}}` ne s'ouvre pas telle quelle.
 */
export function recordingStart(actions: UiAction[]): { url: string } | { problem: string } {
  const url = actions.find((a) => a.kind === "open")?.value?.trim() ?? "";
  if (url === "") return { problem: "Écrivez d'abord l'adresse de la page à ouvrir (action 1)." };
  if (url.includes("{{"))
    return {
      problem: "L'adresse contient des variables : écrivez une adresse complète pour enregistrer.",
    };
  return { url };
}

/**
 * Actions de l'étape après un enregistrement : les gestes s'ajoutent à la suite ; l'ouverture
 * d'où l'enregistrement est parti n'est pas répétée.
 */
export function mergeRecorded(current: UiAction[], recorded: UiAction[]): UiAction[] {
  const [first, ...rest] = recorded;
  if (!first) return current;
  const opened =
    first.kind === "open" &&
    current.some((a) => a.kind === "open" && a.value?.trim() === first.value?.trim());
  return [...current, ...(opened ? rest : recorded)];
}

function capitalize(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** Position (à partir de 1) de l'étape `id`, ou la fin. */
export function targetLabel(flow: Flow, target: string): string {
  if (target === "end") return "Fin ✓";
  if (target === "fail") return "Fin en échec";
  const index = flow.steps.findIndex((s) => s.id === target);
  return index < 0 ? "étape suivante" : String(index + 1);
}

/** Suite effective de l'étape `index` : son renvoi, sinon l'étape suivante, sinon la fin. */
export function following(flow: Flow, index: number): string {
  return flow.steps[index]?.next ?? flow.steps[index + 1]?.id ?? "end";
}

/** Enchaînement d'une étape (4.3-a) : [libellé, cible] ; une condition en a deux. */
export function chain(flow: Flow, index: number): { label: string; target: string }[] {
  const step = flow.steps[index];
  if (!step) return [];
  const next = following(flow, index);
  if (step.kind === "condition") {
    return [
      { label: "si oui", target: targetLabel(flow, next) },
      { label: "sinon", target: targetLabel(flow, step.otherwise ?? next) },
    ];
  }
  if (step.kind === "loop") {
    const until = step.until ?? flow.steps[index + 1]?.id;
    return [
      { label: "répète jusqu'à", target: until === undefined ? "—" : targetLabel(flow, until) },
    ];
  }
  return [{ label: "puis", target: targetLabel(flow, next) }];
}

/**
 * Enchaînement écrit sur la ligne d'une étape de la liste (4.2-a, T10) : seulement quand il ne
 * va pas à la ligne suivante (la dernière ligne : à la fin réussie). Une condition et une boucle
 * gardent le leur.
 */
export function shownChain(flow: Flow, index: number): { label: string; target: string }[] {
  const step = flow.steps[index];
  if (!step) return [];
  if (step.kind === "condition" || step.kind === "loop") return chain(flow, index);
  const next = flow.steps[index + 1]?.id ?? "end";
  return following(flow, index) === next ? [] : chain(flow, index);
}

/**
 * Lien de la liste entre l'étape `index` et la suivante, où « + » insère une étape (T10) : la
 * suite de l'étape est la ligne d'après.
 */
export function linksToNext(flow: Flow, index: number): boolean {
  const next = flow.steps[index + 1];
  return next !== undefined && following(flow, index) === next.id;
}

/** Ligne du run d'une étape du schéma. */
export function stepItem(items: RunItem[] | undefined, test: string, id: string): RunItem | null {
  return items?.find((i) => i.test === test && i.stepId === id) ?? null;
}

/**
 * Marque d'une ligne de run (4.3-d, 4.2-a) : « ✓ 201 · 88 ms » pour une requête (code HTTP de
 * sa dernière exécution, puis durée), « ✓ oui », « ✕ 9/12 », « non jouée ».
 */
export function runMark(
  item: RunItem | null,
): { text: string; tone: "ok" | "ko" | "muted" } | null {
  if (item === null) return null;
  const time = item.durationMs === null ? "" : ` ${formatMs(item.durationMs)}`;
  const detail = item.detail === null ? "" : ` ${item.detail}`;
  const exchange = [
    item.httpStatus === null ? null : String(item.httpStatus),
    item.durationMs === null ? null : formatMs(item.durationMs),
  ].filter((part) => part !== null);
  const request = exchange.length === 0 ? "" : ` ${exchange.join(" · ")}`;
  switch (item.status) {
    case "passed":
      return { text: `✓${item.kind === "request" ? request : detail || time}`, tone: "ok" };
    case "failed":
    case "error":
      return { text: `✕${item.kind === "request" ? request : detail}`, tone: "ko" };
    case "skipped":
      return { text: "non jouée", tone: "muted" };
    case "running":
      return { text: "en cours…", tone: "muted" };
    case "pending":
      return { text: "en attente", tone: "muted" };
    case "cancelled":
      return { text: "annulé", tone: "muted" };
  }
}

/** Millisecondes : « 52 ms », « 2,3 s ». */
export function formatMs(ms: number): string {
  return ms < 1000 ? `${String(ms)} ms` : seconds(Math.round(ms / 100) * 100);
}
