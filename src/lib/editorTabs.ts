/**
 * Onglets de l'éditeur d'une requête (étude des parcours, X1, X9, révisé au § 12) : un ensemble
 * fixe par nature, dans un ordre fixe, puis « Plus ▾ » pour les onglets rares. Un onglet ne paraît
 * ni ne disparaît selon son contenu : vide, il est estompé. Affichage seulement (pur).
 */
import type { HttpMethod } from "@/types/ipc";

export type EditorTab =
  | "query"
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
 * Une requête GraphQL (V3 lot A, GQ1) : Requête, En-têtes, Auth, Variables, Assertions.
 */
export function editorTabs(
  nature: EditorNature,
  team: boolean,
  graphql = false,
): { shown: EditorTab[]; more: EditorTab[] } {
  const last: EditorTab[] = team ? ["team"] : [];
  if (graphql) {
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
 * Requête pour une requête GraphQL.
 */
export function defaultTab(method: HttpMethod, graphql = false): EditorTab {
  if (graphql) return "query";
  return WITH_BODY.includes(method) ? "body" : "params";
}
