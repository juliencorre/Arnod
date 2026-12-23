/**
 * Onglets de la réponse d'une requête (docs/plan-requete-allegee.md, R3, R6, RA6) : Réponse,
 * Assertions, Variables, les mêmes dans tous les états (rien d'envoyé, envoi en cours, échec) ;
 * le reste sous « ⋯ », d'où une section choisie rejoint la rangée. Affichage seulement (pur).
 */
import type { MenuItem } from "@/components/ui/menu";
import type { Placement } from "@/types/ipc";

export type ResultTab =
  "response" | "assertions" | "variables" | "sent" | "timeline" | "history" | "expected";

export const RESULT_TAB_LABELS: Record<ResultTab, string> = {
  response: "Réponse",
  assertions: "Assertions",
  variables: "Variables",
  sent: "Envoyé",
  timeline: "Chronologie",
  history: "Historique",
  expected: "Réponses attendues",
};

/** Nom d'un onglet dans la rangée : « Réponses attendues » s'y abrège, à côté de « Réponse ». */
export function resultTabLabel(tab: ResultTab): string {
  return tab === "expected" ? "Attendues" : RESULT_TAB_LABELS[tab];
}

/**
 * Onglets de la rangée et sections de « ⋯ ». `expected` : la requête est liée à un contrat ou a
 * déjà des réponses attendues. `detached` : la réponse est dans sa fenêtre, qui ne montre que ce
 * qu'elle a reçu ; les variables se règlent dans l'éditeur (RA12).
 */
export function resultTabs(options: { expected: boolean; detached?: boolean }): {
  shown: ResultTab[];
  more: ResultTab[];
} {
  return {
    shown:
      options.detached === true
        ? ["response", "assertions"]
        : ["response", "assertions", "variables"],
    more: ["sent", "timeline", "history", ...(options.expected ? (["expected"] as const) : [])],
  };
}

/**
 * Onglet ouvert (X9, R6) : une erreur d'envoi se lit dans « Réponse » ; sinon le dernier choisi
 * pour cette requête ; à défaut, les réponses attendues d'un endpoint jamais envoyé qui en a, et
 * « Réponse » dans tous les autres cas.
 */
export function openResultTab(
  chosen: ResultTab | null,
  options: {
    expected: boolean;
    detached?: boolean;
    /** Endpoint (requête liée à un contrat) dont au moins une réponse attendue est écrite. */
    documented: boolean;
    /** Une réponse est là, ou l'envoi est en cours. */
    played: boolean;
    /** Échec réseau ou erreur d'envoi, pas encore quitté pour un autre onglet. */
    trouble: boolean;
  },
): ResultTab {
  if (options.trouble) return "response";
  const { shown, more } = resultTabs(options);
  if (chosen !== null && (shown.includes(chosen) || more.includes(chosen))) return chosen;
  return options.documented && !options.played ? "expected" : "response";
}

/** Entrées de « ⋯ » qui changent la place de la réponse (1.4-j, RA12). */
export const PLACE = "place";
export const DETACH = "detach";

/**
 * « Mettre la réponse dessous » (ou « à côté ») et « Ouvrir la réponse dans une fenêtre », à la fin
 * du « ⋯ » de la réponse ; rien quand elle est déjà dans sa fenêtre (`placement` absent).
 */
export function placementItems(
  placement: Exclude<Placement, "auto"> | undefined,
  shortcut: string | undefined,
): MenuItem[] {
  if (placement === undefined) return [];
  return [
    {
      id: PLACE,
      label: placement === "below" ? "Mettre la réponse à côté" : "Mettre la réponse dessous",
      shortcut,
      separatorBefore: true,
    },
    { id: DETACH, label: "Ouvrir la réponse dans une fenêtre" },
  ];
}
