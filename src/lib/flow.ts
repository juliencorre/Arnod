/**
 * Affichage des tests en schéma (docs/plan-v4.md, 4.3-a à 4.3-e) : libellés des natures, résumé
 * d'une étape, suite écrite « puis → 2 », palette. Aucune règle : le cœur calcule le schéma et
 * le joue ; ce module ne fait que nommer et compter pour l'affichage.
 */
import { OPERATORS } from "@/lib/assertions";
import type {
  ContractSummary,
  Flow,
  FlowCheck,
  FlowStep,
  Protocol,
  RequestDoc,
  RequestStatus,
  RequestStatuses,
  RunItem,
  ShownStep,
  StepKind,
  StepView,
  UiAction,
} from "@/types/ipc";

/** Libellé d'une nature (4.3-a) : « Requête », « Condition ». */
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

/** Raison d'être de chaque nature, en une ligne du choix (4.3-e). */
export const KIND_HINTS: Record<StepKind, string> = {
  request: "Une requête HTTP",
  condition: "Deux suites : si oui, si non",
  loop: "N fois, ou pour chaque élément",
  wait: "Jusqu'à ce qu'une condition soit vraie",
  variable: "Une valeur pour les étapes suivantes",
  script: "Quelques lignes de JavaScript",
  test: "Un test du référentiel, tel quel",
  template: "Avec ses paramètres",
  nature: "Une nature du catalogue des étapes",
  ui: "Des actions dans une page web",
  manual: "Une personne agit et répond",
};

/**
 * Aide d'une étape, derrière le « ? » de son panneau (docs/plan-meme-barre.md, R8) : ce que ses champs
 * ne disent pas ; `null` quand ils suffisent.
 */
export function stepHelp(step: FlowStep): string | null {
  switch (step.kind) {
    case "condition":
      return "La condition est lue sur la dernière réponse ; vars.nom lit une variable du test.";
    case "wait":
      return "La condition est lue sur la réponse à chaque essai ; vars.nom lit une variable du test.";
    case "script":
      // Un script repris de SoapUI n'est pas encore joué : sa réécriture se propose dans la page.
      return step.rewrite ? null : "Le script s'exécute sans disque ni réseau, 2 s au plus.";
    case "test":
      return "Le test est joué tel quel, avec les variables de celui-ci ; ce qu'il extrait passe à la suite.";
    case "nature":
      return "Les {{variables}} du test et de l'environnement sont remplacées avant l'exécution.";
    case "ui":
      return "Les actions sont jouées dans le navigateur du poste (Edge, Chrome ou Chromium) ; une capture est gardée à chacune, sur ce poste.";
    case "manual":
      return "À l'exécution, la personne répond Réussi, Échec ou Bloqué, avec un commentaire si besoin. Le test attend sa réponse ; les autres tests du run continuent.";
    default:
      return null;
  }
}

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
  if (entry === "soap") return "Une opération d'un contrat WSDL";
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

/** Nature d'une étape, telle que la nomme la palette ; pour une requête, d'après son protocole. */
export function stepNature(step: FlowStep, requests: StepView[]): string {
  if (step.kind !== "request") return stepKindLabel(step);
  const names: Record<Protocol, string> = {
    http: "REST",
    graphql: "GraphQL",
    websocket: "WebSocket",
    soap: "SOAP",
  };
  return names[stepRequest(step, requests)?.protocol ?? "http"];
}

/** Couleur de texte d'une famille de natures. */
export function familyColor(family: string): string {
  return `var(--color-family-${family}-text)`;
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

/**
 * L'étape a-t-elle un champ où le cœur remplace les `{{variables}}` ? Une valeur reçue s'y dépose
 * (docs/plan-test-une-page.md, PT8) ; ce champ porte `data-variables`.
 */
export function takesValue(step: FlowStep): boolean {
  return ["request", "variable", "manual", "nature", "ui"].includes(step.kind);
}

/** Place d'une étape dans la page de son test (docs/plan-test-une-page.md, PT3, PT4). */
export interface StepPlace {
  /** Chemin du test. */
  test: string;
  id: string;
  /** Numéro de l'étape, à partir de 1. */
  number: number;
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
export function requestPath(request: Pick<StepView, "url">): string {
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

/**
 * Ce qu'une ligne ajoute à la nature de l'étape, déjà écrite devant (docs/plan-test-une-page.md,
 * PT2) : « 4 actions », « 4 lignes », « creditOk = true », le chemin d'une requête.
 */
export function stepDetail(
  step: FlowStep,
  requests: StepView[],
  services: Record<string, string>,
): string {
  if (step.kind === "request") {
    const request = stepRequest(step, requests);
    if (!request) return step.file;
    if (request.protocol === "soap") return soapDetail(request, services);
    return request.url.trim() === "" ? "à configurer" : requestPath(request);
  }
  if (step.kind === "manual" && step.action.trim() !== "") return "une personne répond";
  return stepSummary(step, requests).replace(/^(?:JavaScript|Navigateur|template) · /, "");
}

/** Le détail d'une ligne est une phrase (« 4 actions »), pas un chemin ni une comparaison. */
export function isWordedDetail(step: FlowStep, detail: string): boolean {
  if (/^(?:à |opération à |test à |template à )/.test(detail)) return true;
  return ["ui", "manual", "script", "template", "test"].includes(step.kind);
}

/** Marque d'une requête : sa méthode, ou son protocole quand elle part toujours en POST. */
export function requestMark(request: Pick<StepView, "method" | "protocol"> | null): string {
  const marks: Partial<Record<Protocol, string>> = {
    graphql: "GQL",
    websocket: "WS",
    soap: "SOAP",
  };
  return (request && (marks[request.protocol] ?? request.method)) ?? "?";
}

/**
 * La requête d'une étape telle que l'écrit son éditeur ouvert : la liste et le schéma suivent la
 * frappe, sans attendre l'enregistrement.
 */
export function withDraft(request: StepView, draft: RequestDoc | null | undefined): StepView {
  if (!draft) return request;
  return {
    ...request,
    name: draft.name,
    method: draft.method,
    url: draft.url,
    protocol: draft.protocol,
    extractions: draft.extractions
      .filter((e) => e.enabled && e.name.trim() !== "")
      .map((e) => e.name.trim()),
    soap: draft.protocol === "soap" ? draft.soap : request.soap,
  };
}

/**
 * Contrats dont une étape requête peut reprendre une opération (4.3-b quater, 4.3-f) : ceux qui se
 * lisent, WSDL pour une étape SOAP.
 */
export function stepServices(
  contracts: ContractSummary[] | undefined,
  soap: boolean,
): ContractSummary[] {
  return (contracts ?? []).filter((c) => c.error === null && (!soap || c.wsdl));
}

/** Adresses que personne n'a écrites : aucune, ou celle d'une requête neuve (`Request::new`). */
const UNWRITTEN_URLS = new Set(["", "{{baseUrl}}", "{{baseUrl}}/"]);

/**
 * La requête d'une étape attend-elle son adresse (PT7, 4.3-b quater) ? « Service » et « Opération » se
 * proposent tant que personne ne l'a écrite. Une requête GraphQL ou une connexion WebSocket ne vient
 * pas d'une opération.
 */
export function awaitsOperation(request: Pick<RequestDoc, "protocol" | "url">): boolean {
  return (
    (request.protocol === "http" || request.protocol === "soap") &&
    UNWRITTEN_URLS.has(request.url.trim())
  );
}

/** Première ligne non vide d'un texte. */
export function firstLine(text: string): string {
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

/** Enchaînement d'une étape en pastille (docs/plan-test-une-page.md, PT2) : « oui → 4 ». */
export interface ChainLink {
  /** « oui », « non » d'une condition ; « répète jusqu'à » d'une boucle ; vide pour la suite. */
  label: string;
  target: string;
  /** Fin réussie, fin en échec, ou une autre étape. */
  tone: "ok" | "ko" | "step";
}

/** Ce que la liste écrit de l'enchaînement de l'étape `index` : rien s'il va à la suivante. */
export function chainLinks(flow: Flow, index: number): ChainLink[] {
  const step = flow.steps[index];
  if (!step) return [];
  const next = following(flow, index);
  const link = (label: string, target: string, tone?: ChainLink["tone"]): ChainLink => ({
    label,
    target: targetLabel(flow, target).replace(" ✓", ""),
    tone: tone ?? (target === "end" ? "ok" : target === "fail" ? "ko" : "step"),
  });
  if (step.kind === "condition")
    return [link("oui", next, "ok"), link("non", step.otherwise ?? next, "ko")];
  if (step.kind === "loop") {
    const until = step.until ?? flow.steps[index + 1]?.id;
    return until === undefined ? [] : [link("répète jusqu'à", until)];
  }
  return next === (flow.steps[index + 1]?.id ?? "end") ? [] : [link("", next)];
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
  // Une nature du catalogue donne son résumé, puis toute sa sortie.
  const detail = item.detail === null ? "" : ` ${firstLine(item.detail)}`;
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

/**
 * Dernier statut gardé d'une étape : celui de sa requête ; pour une autre nature, l'échec que son test
 * garde d'elle (docs/plan-accueil-du-projet.md, R1).
 */
export function stepStatus(
  step: FlowStep,
  requests: StepView[],
  test: string,
  statuses: RequestStatuses | undefined,
): RequestStatus | null {
  if (step.kind === "request") {
    const request = stepRequest(step, requests);
    return (request && statuses?.[request.path]) ?? null;
  }
  const verdict = statuses?.[test];
  return verdict?.failure?.step === step.id ? verdict : null;
}

/** Résultat d'une étape sur sa ligne : une marque, et le ton qui la colore. */
export interface StepMark {
  text: string;
  tone: "ok" | "ko" | "muted" | "wait";
}

/**
 * Dernier résultat d'une étape (docs/plan-test-une-page.md, PT2) : sa ligne du run montré (« ✓ 201 »,
 * « ✓ 2,3 s », « non jouée », « en attente » d'une réponse), sinon son dernier statut gardé
 * (`stepStatus`). La marque reste courte : ce qu'une étape a écrit se lit dans son panneau.
 */
export function stepMark(
  item: RunItem | null,
  status: RequestStatus | null | undefined,
): StepMark | null {
  if (item?.manual?.waiting) return { text: "en attente", tone: "wait" };
  // « en attente » se dit d'une réponse attendue : une étape à jouer est « à venir ».
  if (item?.status === "pending") return { text: "à venir", tone: "muted" };
  if (item) {
    const mark = runMark(item);
    // Une étape IHM : sa durée, ou l'action où elle s'est arrêtée ; leur nombre est dit dessous.
    if (mark && item.kind === "ui" && item.detail !== null)
      return mark.tone === "ok" && item.durationMs !== null
        ? { ...mark, text: `✓ ${formatMs(item.durationMs)}` }
        : { ...mark, text: mark.text.replace(/ actions?$/, "") };
    // La sortie d'une commande ou d'un script n'a pas de longueur connue : la durée, ou l'échec seul.
    if (mark && (item.kind === "nature" || item.kind === "script"))
      return mark.tone === "ko"
        ? { ...mark, text: "✕" }
        : mark.tone === "ok" && item.durationMs !== null
          ? { ...mark, text: `✓ ${formatMs(item.durationMs)}` }
          : mark;
    // La durée d'une requête se lit avec sa réponse : la ligne ne garde que le code.
    return mark && item.kind === "request" && item.httpStatus !== null
      ? { text: mark.text.split(" · ")[0] ?? mark.text, tone: mark.tone }
      : mark;
  }
  if (!status) return null;
  const code = status.httpStatus === undefined ? "" : ` ${String(status.httpStatus)}`;
  return status.passed ? { text: `✓${code}`, tone: "ok" } : { text: `✕${code}`, tone: "ko" };
}

/** Le verdict en mots, pour une marque qui ne le dit que par ✓ ou ✕ (jamais la couleur seule). */
export function markWords(mark: StepMark | null): string {
  return mark?.tone === "ok" ? "réussie" : mark?.tone === "ko" ? "en échec" : "";
}

/**
 * Étape montrée tant qu'aucune n'est choisie (docs/plan-test-une-page.md, R5) : celle qui attend une
 * réponse, sinon la première en échec, sinon la première.
 */
export function defaultStep(
  steps: readonly FlowStep[],
  markOf: (step: FlowStep) => StepMark | null,
): FlowStep | null {
  return (
    steps.find((step) => markOf(step)?.tone === "wait") ??
    steps.find((step) => markOf(step)?.tone === "ko") ??
    steps[0] ??
    null
  );
}

/**
 * Étape que désigne l'onglet d'un test (`ShownStep`, docs/plan-test-une-page.md, R1) : une requête
 * par son chemin, une autre nature par son identifiant. `null` si le schéma ne l'a pas.
 */
export function findShown(
  steps: readonly FlowStep[],
  test: string,
  shown: ShownStep,
): FlowStep | null {
  if (shown.kind === "other") return steps.find((s) => s.id === shown.id) ?? null;
  return steps.find((s) => s.kind === "request" && `${test}/${s.file}` === shown.path) ?? null;
}

/** Ce que l'onglet du test retient pour montrer cette étape. */
export function shownStep(test: string, step: FlowStep): ShownStep {
  return step.kind === "request"
    ? { kind: "request", path: `${test}/${step.file}` }
    : { kind: "other", id: step.id };
}

/** Les deux désignent la même étape ou le même endpoint, ou aucun. */
export function sameShown(a: ShownStep | null, b: ShownStep | null): boolean {
  if (a === null || b === null) return a === b;
  if (a.kind === "request") return b.kind === "request" && a.path === b.path;
  return b.kind === "other" && a.id === b.id;
}

/** Millisecondes : « 52 ms », « 2,3 s ». */
export function formatMs(ms: number): string {
  return ms < 1000 ? `${String(ms)} ms` : seconds(Math.round(ms / 100) * 100);
}
