/**
 * Libellés d'affichage des assertions : opérateurs d'OpenCollection et de Bruno, résultat d'une
 * assertion tel qu'on le lit (« status égal à 200 », « reçu 400 »), et l'assertion de durée
 * (« responseTime inférieur à 500 ms », 5.1-c). Pur : le cœur évalue, l'interface met en mots.
 */
import type {
  Assertion,
  AssertionOperator,
  AssertionResult,
  FilterMatch,
  RequestDoc,
  Scalar,
} from "@/types/ipc";

/** Opérateurs d'OpenCollection et de Bruno (R4), dans l'ordre du menu. */
export const OPERATORS: { id: AssertionOperator; label: string }[] = [
  { id: "equals", label: "est égal à" },
  { id: "notEquals", label: "est différent de" },
  { id: "contains", label: "contient" },
  { id: "notContains", label: "ne contient pas" },
  { id: "startsWith", label: "commence par" },
  { id: "endsWith", label: "se termine par" },
  { id: "lessThan", label: "est inférieur à" },
  { id: "lessOrEqual", label: "est inférieur ou égal à" },
  { id: "greaterThan", label: "est supérieur à" },
  { id: "greaterOrEqual", label: "est supérieur ou égal à" },
  { id: "between", label: "est entre (min, max)" },
  { id: "in", label: "est parmi (a, b, …)" },
  { id: "notIn", label: "n'est pas parmi (a, b, …)" },
  { id: "length", label: "a pour longueur" },
  { id: "exists", label: "existe" },
  { id: "isUndefined", label: "n'existe pas" },
  { id: "isNull", label: "est null" },
  { id: "isEmpty", label: "est vide" },
  { id: "isNotEmpty", label: "n'est pas vide" },
  { id: "isTruthy", label: "est vrai (truthy)" },
  { id: "isFalsy", label: "est faux (falsy)" },
  { id: "isNumber", label: "est un nombre" },
  { id: "isText", label: "est un texte" },
  { id: "isBoolean", label: "est un booléen" },
  { id: "isArray", label: "est une liste" },
  { id: "isJson", label: "est un objet JSON" },
  { id: "matches", label: "correspond à l'expression (non évaluée)" },
  { id: "notMatches", label: "ne correspond pas à l'expression (non évaluée)" },
];

/** Opérateurs sans valeur : la case de la valeur reste vide. */
export const NO_VALUE: ReadonlySet<AssertionOperator> = new Set<AssertionOperator>([
  "exists",
  "isUndefined",
  "isNull",
  "isEmpty",
  "isNotEmpty",
  "isTruthy",
  "isFalsy",
  "isNumber",
  "isText",
  "isBoolean",
  "isArray",
  "isJson",
]);

/**
 * Libellé d'un opérateur entre la cible et la valeur : « status égal à 200 », sans le « est » que
 * porte un opérateur seul (« body.total est un nombre »).
 */
export function operatorLabel(operator: AssertionOperator): string {
  const label = OPERATORS.find((o) => o.id === operator)?.label ?? operator;
  return NO_VALUE.has(operator) ? label : label.replace(/^est /, "");
}

/** Valeur attendue, dans un champ de texte. */
export function scalarText(value: Scalar | null | undefined): string {
  return value === null || value === undefined ? "" : String(value);
}

/** Convertit la saisie : nombre ou booléen si le texte en a la forme, sinon texte. */
export function parseScalar(text: string): Scalar {
  if (text === "true") return true;
  if (text === "false") return false;
  const number = Number(text);
  return text.trim() !== "" && Number.isFinite(number) ? number : text;
}

/** Assertion ajoutée à la main (« + Assertion ») : le statut 200, à modifier. */
export function manualAssertion(): Assertion {
  return {
    id: `manuelle-${crypto.randomUUID().slice(0, 8)}`,
    target: "status",
    operator: "equals",
    value: 200,
    origin: "manual",
    enabled: true,
  };
}

/** Valeur d'un en-tête reçu, avec l'assertion d'égalité qu'elle donne. */
export function headerMatch(name: string, value: string): FilterMatch {
  const target = `headers.${name}`;
  return { path: target, value, assertion: { ...manualAssertion(), target, value } };
}

/** « responseTime inférieur à 500 ms » : l'assertion de durée, sans le « est » du menu (5.1-c). */
export function durationLabel(assertion: Assertion): string {
  const { target, operator, value } = assertion;
  return `${target} ${operatorLabel(operator)} ${scalarText(value)} ms`.trim();
}

/** Identifiant du résultat de conformité au contrat lié (`CONTRACT_CHECK` du cœur, R8). */
const CONTRACT_CHECK = "contrat";
/** Identifiant de l'attente d'une connexion WebSocket (`WAIT_ID` du cœur, WS2). */
const WAIT_CHECK = "attente";
/** Cible des résultats des scripts Bruno et Postman (`test()`, erreur d'un script). */
const SCRIPT_TARGET = "script";

/**
 * Origine d'un résultat : une assertion de la requête, qui se modifie et se retire ; la conformité
 * au contrat lié ; l'attente d'un message WebSocket ; le `test()` d'un script.
 */
export type CheckKind = "assertion" | "contract" | "wait" | "script";

/** Résultat d'une assertion tel qu'on le lit : « status », « égal à », « 200 ». */
export interface CheckText {
  kind: CheckKind;
  label: string;
  operator: string;
  value: string;
  /** D'où vient un résultat qui n'est pas une ligne de la requête (« test du script »). */
  note: string;
}

/** Résultat d'une assertion de la requête `request`, en mots (5.1-b, 4.2-b). */
export function checkText(check: AssertionResult, request: RequestDoc | null): CheckText {
  const written = request?.assertions.find((a) => a.id === check.id);
  if (written) {
    const unit = written.target === "responseTime" ? " ms" : "";
    const value = NO_VALUE.has(written.operator) ? "" : scalarText(written.value);
    return {
      kind: "assertion",
      label: check.target || written.target,
      operator: operatorLabel(written.operator),
      value: value === "" ? "" : `${value}${unit}`,
      note: "",
    };
  }
  const plain = { operator: "", value: "", note: "" };
  if (check.id === CONTRACT_CHECK) {
    return { ...plain, kind: "contract", label: "Conformité au contrat" };
  }
  const wait = check.id === WAIT_CHECK ? request?.websocket.wait : undefined;
  if (wait) {
    return {
      kind: "wait",
      label: wait.target.replace(/^body\.?/, "") || "message",
      operator: operatorLabel(wait.operator),
      value: NO_VALUE.has(wait.operator) ? "" : scalarText(wait.value),
      note: "message attendu",
    };
  }
  if (check.target === SCRIPT_TARGET) {
    return { ...plain, kind: "script", label: check.actual ?? "script", note: "test du script" };
  }
  // Une assertion retirée depuis l'envoi garde son résultat, sa cible seulement.
  return { ...plain, kind: "assertion", label: check.target || check.id };
}

/** Comparaison du cœur : « attendu 200, reçu 201 », « longueur attendue 3, reçue 2 ». */
const COMPARISON =
  /^(?:attendu|devait|ne devait pas|longueur attendue)\b[\s\S]*?, (reçue? [\s\S]*)$/;

/** Attente du cœur : « Aucun message où event égal à order.paid en 5 s (3 reçus). » */
const WAITED = /^Aucun message où [\s\S]* ((?:en|avant) [^(]*\(\d+ reçus?\))\.$/;

/**
 * Ce que la réponse a donné, à droite de la bande d'un échec : « reçu 400 » quand l'attendu est
 * déjà écrit à gauche, sinon le message entier du cœur (« en-tête absent de la réponse »).
 */
export function receivedText(check: AssertionResult, text: CheckText): string {
  const message = check.message ?? "";
  if (message === "") return "en échec";
  if (text.operator === "") return message;
  if (text.kind === "wait") {
    const waited = WAITED.exec(message)?.[1];
    return waited === undefined ? message : `aucun message ${waited}`;
  }
  return COMPARISON.exec(message)?.[1] ?? message;
}
