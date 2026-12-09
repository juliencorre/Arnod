/**
 * Affichage des mocks (docs/plan-v5.md, lot D) : réponse d'un endpoint, règle en clair, phrase
 * qui explique ce que le mock a fait d'un appel. Module pur : le cœur décide de la réponse.
 */
import { checkLabel } from "@/lib/flow";
import type { MockCall, MockEndpoint, MockRule, MockView, RunItem } from "@/types/ipc";

/** Condition d'une règle en clair : « body.amount > 5000 », « headers.Authorization absent ». */
export function ruleCondition(rule: MockRule): string {
  if (rule.when.operator === "isUndefined") return `${rule.when.target} absent`;
  if (rule.when.operator === "exists") return `${rule.when.target} présent`;
  return checkLabel(rule.when);
}

/** Réponse d'une règle : « Paiement refusé · plafond », sinon le texte du statut. */
export function ruleAnswer(rule: MockRule): string {
  return rule.note.trim() === "" ? statusText(rule.status) : rule.note;
}

const REASONS: Record<number, string> = {
  200: "OK",
  201: "Created",
  202: "Accepted",
  204: "No Content",
  400: "Bad Request",
  401: "Non authentifié",
  402: "Paiement refusé",
  403: "Interdit",
  404: "Not Found",
  409: "Conflit",
  422: "Données invalides",
  429: "Trop de requêtes",
  500: "Erreur du serveur",
  502: "Bad Gateway",
  503: "Service indisponible",
};

/** Texte d'un statut : « Created », « Non authentifié ». */
export function statusText(status: number): string {
  return REASONS[status] ?? "";
}

/** Colonne « Réponse » d'un endpoint : « exemple du contrat », « sans exemple ». */
export function endpointAnswer(endpoint: MockEndpoint): string {
  return endpoint.example ? "exemple du contrat" : "sans exemple";
}

/** « +2 règles », « +1 règle », rien sans règle. */
export function rulesCount(endpoint: MockEndpoint): string {
  const n = endpoint.rules.length;
  if (n === 0) return "";
  return `+${String(n)} ${n > 1 ? "règles" : "règle"}`;
}

/** Délai d'un endpoint : « 50 ms », « — » sans délai. */
export function delayText(delay: number): string {
  return delay > 0 ? `${String(delay)} ms` : "—";
}

/** Origine d'un appel : chemin sans le chemin de base du contrat. */
export function shortPath(view: MockView, path: string): string {
  const base = view.url.replace(/^https?:\/\/[^/]+/, "");
  return base !== "" && path.startsWith(base) ? path.slice(base.length) || "/" : path;
}

/** Ce qu'a fait le mock d'un appel, pour la ligne en échec d'un test (3.5-c). */
export function callExplanation(call: MockCall, view: MockView): string {
  if (call.endpoint === undefined) {
    return `Le mock ne simule pas ${call.method} ${shortPath(view, call.path.split("?")[0] ?? "")} : le contrat ${view.contractTitle} ne le décrit pas encore.`;
  }
  if (call.rule !== undefined) {
    const endpoint = view.endpoints.find((e) => e.key === call.endpoint);
    const rule = endpoint?.rules[call.rule - 1];
    return rule
      ? `Le mock a appliqué la règle ${String(call.rule)} (${ruleCondition(rule)}).`
      : `Le mock a appliqué la règle ${String(call.rule)}.`;
  }
  if (call.hasRules) {
    return "Le mock a répondu par l'exemple : aucune règle ne correspondait.";
  }
  return "Le mock a répondu par l'exemple du contrat.";
}

/** Première raison d'échec d'une ligne de run : assertion en échec, sinon l'erreur. */
export function failureOf(item: RunItem): string | null {
  const failed = item.assertions.find((a) => !a.passed && !a.ignored);
  if (failed) return failed.message ? `${failed.target} : ${failed.message}` : failed.target;
  return item.error;
}

/** Dernier appel d'un journal fait par cette ligne de run (même nom). */
export function callOf(calls: MockCall[], item: RunItem): MockCall | null {
  for (let i = calls.length - 1; i >= 0; i--) {
    const call = calls[i];
    if (call?.origin === item.name) return call;
  }
  return null;
}
