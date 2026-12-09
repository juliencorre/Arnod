/**
 * Onglets de l'éditeur d'une requête (étude des parcours, X1, X9, révisé au § 12) : un ensemble
 * fixe par nature, dans un ordre fixe, puis « Plus ▾ » pour les onglets rares. Un onglet ne paraît
 * ni ne disparaît selon son contenu : vide, il est estompé. Affichage seulement (pur).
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
  docs: "Docs",
  settings: "Réglages",
  data: "Données",
  team: "Équipe",
};

const COMMON: EditorTab[] = ["params", "body", "headers", "auth", "assertions"];

/**
 * Onglets montrés et onglets de « Plus ▾ » d'une requête de nature `nature`. « Données » n'est
 * jamais proposé sur l'étape d'un test (T11) ; « Équipe » seulement pour un projet relié (`team`).
 * Une requête GraphQL (V3 lot A, GQ1) : Requête, En-têtes, Auth, Variables, Assertions ; une
 * connexion WebSocket (V3 lot C, 4.5-c) : Connexion, En-têtes, Auth, Variables, Assertions ;
 * une requête SOAP (V5, 4.3-f) : Enveloppe, En-têtes, Auth, Variables, Assertions.
 */
export function editorTabs(
  nature: EditorNature,
  team: boolean,
  protocol: Protocol = "http",
): { shown: EditorTab[]; more: EditorTab[] } {
  const last: EditorTab[] = team ? ["team"] : [];
  if (protocol === "websocket") {
    return {
      shown: ["connection", "headers", "auth", "variables", "assertions"],
      more: ["settings", "docs", ...last],
    };
  }
  if (protocol === "soap") {
    return {
      shown: ["envelope", "headers", "auth", "variables", "assertions"],
      more: ["settings", "docs", ...last],
    };
  }
  if (protocol === "graphql") {
    return {
      shown: ["query", "headers", "auth", "variables", "assertions"],
      more: ["settings", "docs", ...last],
    };
  }
  switch (nature) {
    case "endpoint":
      return { shown: [...COMMON, "docs"], more: ["settings", "data", "variables", ...last] };
    case "step":
      return { shown: [...COMMON, "variables"], more: ["settings", "docs", ...last] };
    case "request":
      return { shown: [...COMMON, "variables"], more: ["settings", "data", "docs", ...last] };
  }
}

/** Méthodes qui portent un corps : l'éditeur s'ouvre sur « Corps ». */
const WITH_BODY: HttpMethod[] = ["POST", "PUT", "PATCH"];

/**
 * Onglet ouvert à défaut d'un choix gardé (X9) : Corps pour une méthode qui porte un corps,
 * Requête pour une requête GraphQL, Connexion pour une connexion WebSocket, Enveloppe pour une
 * requête SOAP.
 */
export function defaultTab(method: HttpMethod, protocol: Protocol = "http"): EditorTab {
  if (protocol === "graphql") return "query";
  if (protocol === "websocket") return "connection";
  if (protocol === "soap") return "envelope";
  return WITH_BODY.includes(method) ? "body" : "params";
}
