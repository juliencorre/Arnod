/**
 * Libellés d'affichage des natures d'étape (catalogue des étapes). Aucune règle :
 * les familles, moteurs et origines viennent du cœur, ce module ne fait que les
 * nommer en français.
 */
import type { StepEngine, StepFamily, StepField, StepNature, StepRule } from "@/types/ipc";

/** Nom d'une famille, comme dans le catalogue. */
export const FAMILY_LABELS: Record<StepFamily, string> = {
  calls: "Appels",
  data: "Données",
  messages: "Messages",
  jobs: "Traitements",
  interface: "Interface",
  code: "Code",
  files: "Fichiers",
};

/** Moteur d'une nature : « intégré », « navigateur » (IHM) ou « WASM » (4.4-c). */
export function engineLabel(engine: StepEngine): string {
  if (engine.kind === "wasm") return "WASM";
  return engine.id === "ui" ? "navigateur" : "intégré";
}

/** Filtre des onglets du catalogue (4.4-c). */
export type CatalogFilter = "all" | "project" | "updates" | "new";

/** Onglets du catalogue, dans l'ordre (4.4-c). */
export const CATALOG_FILTERS: { id: CatalogFilter; label: string }[] = [
  { id: "all", label: "Toutes" },
  { id: "project", label: "Dans le projet" },
  { id: "updates", label: "Mises à jour" },
  { id: "new", label: "Nouvelles" },
];

/** La nature passe-t-elle le filtre ? Filtre d'affichage. */
export function inFilter(nature: StepNature, filter: CatalogFilter): boolean {
  switch (filter) {
    case "all":
      return true;
    case "project":
      return nature.inProject;
    case "updates":
      return nature.update;
    case "new":
      return nature.new;
  }
}

/** Version affichée : « 0.9.0 → 1.0.0 » quand une mise à jour attend, sinon celle du projet. */
export function versionLabel(nature: StepNature): string {
  if (nature.update && nature.pinned !== null) return `${nature.pinned} → ${nature.version}`;
  return nature.pinned ?? nature.version;
}

/** « 2 400 projets » (4.4-d). */
export function projectsLabel(count: number): string {
  return `${count.toLocaleString("fr-FR")} projet${count > 1 ? "s" : ""}`;
}

/** Valeur affichée d'un champ : saisie, sinon valeur par défaut, sinon première option. */
export function fieldValue(field: StepField, values: Record<string, string>): string {
  return (
    values[field.key] ?? field.default ?? (field.kind === "choice" ? (field.options[0] ?? "") : "")
  );
}

/** Le champ est-il affiché ? Sa condition porte sur un choix placé avant lui. */
export function isVisible(
  nature: StepNature,
  field: StepField,
  values: Record<string, string>,
): boolean {
  const condition = field.visibleWhen;
  if (condition === null) return true;
  const target = nature.form.find((f) => f.key === condition.key);
  return target !== undefined && condition.in.includes(fieldValue(target, values));
}

/** Règle de reconnaissance, en clair. */
export function ruleLabel(rule: StepRule): string {
  switch (rule.kind) {
    case "url": {
      const schemes = rule.schemes.map((s) => `${s}://`).join(" ou ");
      return rule.methodField === null
        ? `Une adresse ${schemes}.`
        : `Une adresse ${schemes}, éventuellement précédée de la méthode (POST https://…).`;
    }
    case "keywords":
      return `Un texte qui commence par ${rule.words.join(", ")}.`;
    case "prefix":
      return `Un texte qui commence par « ${rule.text} ».`;
    case "suffix":
      return `Un texte qui finit par « ${rule.text} ».`;
    case "curl":
      return "Une commande cURL (curl …) : méthode, adresse, en-têtes et corps repris.";
  }
}

/** Nature d'un champ, en clair. */
export function fieldKindLabel(field: StepField): string {
  switch (field.kind) {
    case "choice":
      return field.options.join(", ");
    case "text":
      return "une ligne de texte";
    case "multiline":
      return "plusieurs lignes";
    case "secret":
      return "gardé au coffre du poste";
  }
}
