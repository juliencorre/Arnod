/**
 * Onglets de l'envoi d'une requête (docs/plan-requete-allegee.md, R3, RA3) : une rangée courte et
 * fixe, puis « ⋯ » pour les sections qui servent moins souvent. Ce que lit la réponse (assertions,
 * variables) est à côté d'elle ; quand la réponse a sa fenêtre, l'éditeur les garde. Un onglet ne
 * paraît ni ne disparaît selon son contenu : vide, il est estompé. Affichage seulement (pur).
 */
import type { HttpMethod, Protocol } from "@/types/ipc";

export type EditorTab =
  | "query"
  | "connection"
  | "envelope"
  | "params"
  | "body"
  | "headers"
  | "auth"
  | "assertions"
  | "variables"
  | "flow"
  | "docs"
  | "settings"
  | "data"
  | "team";

/** Nature de la requête : étape d'un test, requête libre, ou endpoint (liée à un contrat). */
export type EditorNature = "step" | "request" | "endpoint";

export const TAB_LABELS: Record<EditorTab, string> = {
  query: "Requête",
  connection: "Connexion",
  envelope: "Enveloppe",
  params: "Paramètres",
  body: "Corps",
  headers: "En-têtes",
  auth: "Auth",
  assertions: "Assertions",
  variables: "Variables",
  flow: "Enchaînement",
  docs: "Documentation",
  settings: "Réglages",
  data: "Données",
  team: "Équipe",
};

/** Ce que l'on envoie, selon le protocole (RA3) : le contenu d'abord, puis en-têtes et accès. */
const SENT: Record<Protocol, EditorTab[]> = {
  http: ["params", "headers", "body", "auth"],
  graphql: ["query", "headers", "auth"],
  websocket: ["connection", "headers", "auth"],
  soap: ["envelope", "headers", "auth"],
};

/**
 * Onglets montrés et sections rangées sous « ⋯ » d'une requête de nature `nature`. « Enchaînement »
 * n'existe que pour l'étape d'un test (docs/plan-test-une-page.md, PT6) ; « Données » ne concerne
 * qu'une requête HTTP et n'est jamais proposé sur une étape (T11) ; « Équipe » seulement pour un
 * projet relié (`team`). `alone` : la réponse est dans sa propre fenêtre, ses assertions et ses
 * variables se règlent alors ici (RA12).
 */
export function editorTabs(
  nature: EditorNature,
  options: { team: boolean; protocol?: Protocol; alone?: boolean },
): { shown: EditorTab[]; more: EditorTab[] } {
  const protocol = options.protocol ?? "http";
  const shown = [...SENT[protocol]];
  if (options.alone === true) shown.push("assertions", "variables");
  const more: EditorTab[] = nature === "step" ? ["flow", "settings"] : ["settings"];
  if (protocol === "http" && nature !== "step") more.push("data");
  more.push("docs");
  if (options.team) more.push("team");
  return { shown, more };
}

/** Méthodes qui portent un corps : l'éditeur s'ouvre sur « Corps ». */
const WITH_BODY: HttpMethod[] = ["POST", "PUT", "PATCH"];

/** La méthode porte un corps (RA4). */
export function carriesBody(method: HttpMethod): boolean {
  return WITH_BODY.includes(method);
}

/**
 * Onglet ouvert à défaut d'un choix gardé (X9) : Corps pour une méthode qui porte un corps,
 * Requête pour une requête GraphQL, Connexion pour une connexion WebSocket, Enveloppe pour une
 * requête SOAP.
 */
export function defaultTab(method: HttpMethod, protocol: Protocol = "http"): EditorTab {
  if (protocol === "graphql") return "query";
  if (protocol === "websocket") return "connection";
  if (protocol === "soap") return "envelope";
  return carriesBody(method) ? "body" : "params";
}
