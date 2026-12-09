// Affichage des tests de sécurité (V9 lot C) : marques et gravités, sans logique métier.
import type { SecurityMark, SecuritySeverity } from "@/types/ipc";

/** Marque d'un contrôle : glyphe (jamais la couleur seule) et texte lu. */
export const MARKS: Record<SecurityMark, { glyph: string; text: string }> = {
  passed: { glyph: "✓", text: "réussi" },
  failed: { glyph: "✕", text: "constat" },
  error: { glyph: "○", text: "non joué" },
};

/** Libellé d'une gravité. */
export const SEVERITIES: Record<SecuritySeverity, string> = {
  high: "Haute",
  medium: "Moyenne",
};
