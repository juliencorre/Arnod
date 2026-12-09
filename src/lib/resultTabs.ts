/**
 * Onglets du résultat d'une requête (étude des parcours, X2, X9, E6, E7 ; écrans 5.1-a, 5.1-b,
 * 5.1-i, 3.2-a) : une seule rangée, Corps, En-têtes, Assertions, Envoyé, Historique, puis
 * « Réponses attendues » pour une requête liée à un contrat ou qui en a déjà, et « Plus ▾ »
 * (Chronologie). Un échec réseau garde Erreur, Envoyé et Chronologie ; une erreur d'envoi
 * (variable inconnue…) n'a que son panneau. Une connexion WebSocket (V3 lot C, 4.5-c) : Messages,
 * Assertions, Envoyé, Historique, puis « Plus ▾ » (En-têtes de la poignée de main, Chronologie).
 * Affichage seulement (pur).
 */
export type ResultTab =
  | "body"
  | "messages"
  | "headers"
  | "assertions"
  | "sent"
  | "history"
  | "expected"
  | "timeline"
  | "error";

/** État du résultat montré : réponse (ou envoi en cours, ou rien encore), échec réseau, erreur. */
export type ResultState = "response" | "failure" | "error";

export const RESULT_TAB_LABELS: Record<ResultTab, string> = {
  body: "Corps",
  messages: "Messages",
  headers: "En-têtes",
  assertions: "Assertions",
  sent: "Envoyé",
  history: "Historique",
  expected: "Réponses attendues",
  timeline: "Chronologie",
  error: "Erreur",
};

/** Onglets de la rangée et onglets de « Plus ▾ » pour un état du résultat. */
export function resultTabs(
  state: ResultState,
  expected: boolean,
  websocket = false,
): { shown: ResultTab[]; more: ResultTab[] } {
  if (websocket && state === "response") {
    return { shown: ["messages", "assertions", "sent", "history"], more: ["headers", "timeline"] };
  }
  switch (state) {
    case "failure":
      return { shown: ["error", "sent", "timeline"], more: [] };
    case "error":
      return { shown: [], more: [] };
    case "response":
      return {
        shown: [
          "body",
          "headers",
          "assertions",
          "sent",
          "history",
          ...(expected ? (["expected"] as const) : []),
        ],
        more: ["timeline"],
      };
  }
}

/**
 * Onglet ouvert (X9) : le dernier choisi pour cette requête s'il existe dans l'état montré ;
 * sinon Erreur sur un échec, Réponses attendues pour un endpoint pas encore envoyé, Assertions
 * sur un résultat en échec (E6), Messages pour une connexion WebSocket, Corps à défaut.
 */
export function openResultTab(
  chosen: ResultTab | null,
  state: ResultState,
  options: {
    expected: boolean;
    linked: boolean;
    received: boolean;
    failing: boolean;
    websocket?: boolean;
  },
): ResultTab {
  const websocket = options.websocket ?? false;
  const { shown, more } = resultTabs(state, options.expected, websocket);
  if (chosen !== null && (shown.includes(chosen) || more.includes(chosen))) return chosen;
  if (state !== "response") return "error";
  if (!options.received && options.linked) return "expected";
  if (options.failing) return "assertions";
  return websocket ? "messages" : "body";
}
