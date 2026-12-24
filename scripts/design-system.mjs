#!/usr/bin/env node
// Génère la partie calculée du design system d'Arnod (docs/design-system/) depuis le code :
// jetons (tokens.json et tokens.css) tirés de src/styles.css et de la grille de la barre latérale,
// styles des composants (components/bundle.css) recopiés des composants Vue, icônes des sections
// (assets/Icones/*.svg). Le reste du dossier (README, guides et aperçus des composants, couverture)
// est écrit à la main. Avec --check, ne réécrit rien et échoue si un fichier n'est plus à jour
// (`npm run check`, CI).
//
// Usage : node scripts/design-system.mjs [--check]
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

const OUT = "docs/design-system";
const CHECK = process.argv.includes("--check");

/** Note d'usage de chaque couleur : un jeton ajouté à styles.css sans note fait échouer le script. */
const COLOR_NOTES = {
  "color-bg": "Fond de la zone principale. Texte : color-text, color-muted.",
  "color-surface":
    "Cartes, champs, menus, fenêtres modales, éléments posés sur color-bg. Texte : color-text, color-muted.",
  "color-sidebar": "Barre latérale et barres d'onglets. Texte : color-text, color-muted.",
  "color-chip":
    "Badges et pastilles neutres, têtes de tableau et de bloc, fond d'un choix segmenté, champ désactivé, survol d'une commande sans cadre.",
  "color-accent-soft":
    "Ligne sélectionnée ou mise en évidence, élément actif d'un menu, réponse choisie, état en cours, avis. Texte : color-text.",
  "color-border": "Bordure des boutons secondaires, cartes, menus et fenêtres ; séparateurs.",
  "color-border-strong":
    "Bord des champs et des listes, séparateurs marqués, survol d'un bouton secondaire.",
  "color-border-control":
    "Bord des cases à cocher et des boutons radio : 3:1 au moins sur color-bg, color-surface et color-sidebar (WCAG 1.4.11, vérifié par tests/theme.spec.ts).",
  "color-text":
    "Texte principal, 4,5:1 sur color-bg, color-surface, color-sidebar, color-chip et color-accent-soft (vérifié par tests/theme.spec.ts).",
  "color-muted":
    "Texte secondaire (descriptions, compteurs, en-têtes de menu, icônes des sections), 4,5:1 sur les mêmes fonds que color-text.",
  "color-subtle":
    "Indications, textes désactivés, texte indicatif des champs : 4,5:1 au moins sur color-bg, color-surface et color-sidebar.",
  "color-link":
    "Liens et actions textuelles (« + Ajouter un projet »), méthodes POST, PUT et PATCH, mentions de menu : 4,5:1 sur color-bg, color-surface, color-sidebar.",
  "color-success":
    "Réussite : ✓ d'un statut, méthode GET, assertion réussie ; 4,5:1 sur color-bg, color-surface, color-sidebar et color-success-soft.",
  "color-success-soft": "Fond d'une assertion ou d'une ligne de run réussie, d'un état « réussi ».",
  "color-danger-inverse":
    "Action destructrice sur une barre inversée (fond color-text, comme la barre de sélection) : 4,5:1 sur color-text dans les deux thèmes (vérifié par tests/theme.spec.ts).",
  "color-danger":
    "Échec, erreur, action destructrice, méthode DELETE ; 4,5:1 sur color-bg, color-surface, color-sidebar et color-danger-soft.",
  "color-danger-soft":
    "Fond d'une assertion ou d'une ligne de run en échec, d'un état « en échec ».",
  "color-accent":
    "Seule couleur d'action : fond du bouton principal, case cochée, trait de l'onglet montré, réponse choisie. Texte posé dessus : color-accent-text.",
  "color-accent-hover": "Bouton principal survolé.",
  "color-accent-text": "Texte sur color-accent et color-accent-hover, 4,5:1 dans les deux thèmes.",
  "color-focus":
    "Contour de focus au clavier : 2 px plein, juste autour du contrôle, à l'intérieur dans une rangée d'onglets, un menu ou une liste ; 3:1 sur color-bg, color-surface et color-sidebar.",
  "color-toast-bg": "Fond des notifications (sombre en thème clair, relevé en thème sombre).",
  "color-toast-text": "Texte des notifications, 4,5:1 sur color-toast-bg.",
  "color-toast-action": "Action d'une notification (« Annuler »), 4,5:1 sur color-toast-bg.",
  backdrop: "Voile derrière une fenêtre modale (::backdrop de BaseDialog).",
  "color-code-string":
    "Corps de réponse : chaînes JSON et valeurs d'attribut, 4,5:1 sur color-surface, color-bg et color-match.",
  "color-code-number": "Corps de réponse : nombres JSON, 4,5:1 sur les mêmes fonds.",
  "color-code-keyword": "Corps de réponse : true, false et null, 4,5:1 sur les mêmes fonds.",
  "color-code-tag": "Corps de réponse : noms de balise XML et HTML, 4,5:1 sur les mêmes fonds.",
  "color-code-attr": "Corps de réponse : noms d'attribut XML et HTML, 4,5:1 sur les mêmes fonds.",
  "color-match":
    "Valeur trouvée par le filtre JSONPath ; la correspondance courante ajoute un contour color-accent.",
};
const WORKSPACES = {
  gray: "Gris",
  orange: "Orange",
  blue: "Bleu",
  green: "Vert",
  purple: "Violet",
  red: "Rouge",
  yellow: "Jaune",
  teal: "Turquoise",
};
const FAMILIES = {
  calls: "Appels",
  data: "Données",
  messages: "Messages",
  jobs: "Traitements",
  interface: "Interface",
  code: "Code",
  files: "Fichiers",
};
for (const [key, label] of Object.entries(WORKSPACES)) {
  COLOR_NOTES[`color-ws-${key}`] =
    `Pastille du workspace « ${label} » (ColorDot, menus) : décorative, toujours à côté du nom du workspace.`;
}
for (const [key, label] of Object.entries(FAMILIES)) {
  COLOR_NOTES[`color-family-${key}-bg`] =
    `Famille « ${label} » : fond de la pastille de nature (NaturePill).`;
  COLOR_NOTES[`color-family-${key}-border`] =
    `Famille « ${label} » : bord de la pastille de nature.`;
  COLOR_NOTES[`color-family-${key}-text`] =
    `Famille « ${label} » : texte de la pastille, 4,5:1 sur son fond et sur color-surface.`;
}

const SHADOW_NOTES = {
  "shadow-popover": "Menus, sous-menus et notifications.",
  "shadow-dialog": "Fenêtres modales (BaseDialog).",
};

// Tailles de texte : les variables --text-* de styles.css, dans l'ordre de la plus grande à la plus
// petite, avec la graisse d'emploi de chacune ; les styles de données reprennent deux d'entre elles
// en police à chasse fixe.
const TEXT_WEIGHTS = {
  "text-display": 600,
  "text-title": 600,
  "text-body-large": 600,
  "text-body": 400,
  "text-small": 400,
  "text-caption": 600,
};
const MONO_STYLES = [
  ["mono-caption", "text-caption", 600, "Méthodes HTTP, compteurs, natures d'une étape."],
  [
    "mono-small",
    "text-small",
    400,
    "Raccourcis clavier et détails d'un menu, pastilles de nature, chemins et valeurs.",
  ],
];

const SPACING = [
  ["space-2", "2px", "Décalage du contour de focus ; marges fines."],
  ["space-4", "4px", "Petits écarts : fil d'Ariane et son titre, lignes d'une barre repliée."],
  ["space-6", "6px", "Écart icône-libellé d'un bouton, rembourrage des menus et de leurs lignes."],
  ["space-8", "8px", "Écart entre deux commandes ou deux réponses ; le plus employé."],
  [
    "space-10",
    "10px",
    "Rembourrage horizontal d'un champ, d'un petit bouton, d'une ligne de menu et d'un choix segmenté ; écart icône-libellé des menus.",
  ],
  [
    "space-12",
    "12px",
    "Rembourrage horizontal des boutons ; écart entre les blocs d'une page et entre les boutons d'un pied de fenêtre modale.",
  ],
  [
    "space-16",
    "16px",
    "Marge haute et basse du contenu d'une page ; marge intérieure d'une carte ; écart entre les blocs d'une fenêtre modale.",
  ],
  [
    "space-20",
    "20px",
    "Marge gauche et droite d'une page : sa barre, ses onglets, son contenu ; écart entre le message et l'action d'une notification.",
  ],
  ["space-24", "24px", "Rembourrage des fenêtres modales."],
  ["space-32", "32px", "Marges des vues entières (Tous les projets, accueil d'un workspace)."],
];
const TREE_NOTES = {
  "tree-pad": "Barre latérale : marge des lignes, à gauche et à droite.",
  "tree-indent": "Barre latérale : retrait d'un niveau de l'arborescence.",
  "tree-lead":
    "Barre latérale : colonne de tête (chevron de 14 px, numéro d'une étape), de largeur fixe (1.2-h).",
  "tree-gap": "Barre latérale : écart entre la colonne de tête et le libellé.",
};

// Composants dont les styles sont recopiés dans components/bundle.css, dans cet ordre.
const COMPONENTS = {
  PageBar: "src/components/ui/PageBar.vue",
  EditableTitle: "src/components/ui/EditableTitle.vue",
  BarFact: "src/components/ui/BarFact.vue",
  StateTag: "src/components/ui/StateTag.vue",
  OutcomeBar: "src/components/ui/OutcomeBar.vue",
  TabRow: "src/components/ui/TabRow.vue",
  Button: "src/components/ui/BaseButton.vue",
  MenuButton: "src/components/ui/MenuButton.vue",
  SplitButton: "src/components/ui/SplitButton.vue",
  MoreMenu: "src/components/ui/MoreMenu.vue",
  IconButton: "src/components/ui/IconButton.vue",
  HelpButton: "src/components/ui/HelpButton.vue",
  SearchInput: "src/components/ui/SearchInput.vue",
  SuggestInput: "src/components/ui/SuggestInput.vue",
  SuggestList: "src/components/ui/SuggestList.vue",
  TagsField: "src/components/ui/TagsField.vue",
  ItemRow: "src/components/ui/ItemRow.vue",
  ListFilter: "src/components/ui/ListFilter.vue",
  FilterChip: "src/components/ui/FilterChip.vue",
  SegmentedControl: "src/components/ui/SegmentedControl.vue",
  ChoiceGroup: "src/components/ui/ChoiceGroup.vue",
  Menu: "src/components/ui/BaseMenu.vue",
  Dialog: "src/components/ui/BaseDialog.vue",
  Toast: "src/components/ui/ToastHost.vue",
  DropFrame: "src/components/ui/DropFrame.vue",
  SectionHeading: "src/components/ui/SectionHeading.vue",
  SectionIcon: "src/components/ui/SectionIcon.vue",
  ColorDot: "src/components/ui/ColorDot.vue",
  StatusMark: "src/components/workbench/StatusMark.vue",
  NaturePill: "src/components/steps/NaturePill.vue",
  FactsList: "src/components/ui/FactsList.vue",
};

const read = (file) => readFileSync(file, "utf8");
const errors = [];

/** Variables `--nom: valeur;` d'un bloc CSS, avec leur commentaire de fin de ligne. */
function variables(block) {
  const found = new Map();
  for (const line of block.split("\n")) {
    const m = /^ *--([a-z0-9-]+):([^;]+);(.*)$/.exec(line);
    if (!m) continue;
    const comment = /\/\*(.*)\*\//.exec(m[3])?.[1].trim() ?? "";
    found.set(m[1], { value: m[2].trim(), comment });
  }
  return found;
}

/** `rgb(29 27 24 / 14%)` → `rgba(29, 27, 24, 0.14)` : la forme que lit la page du design system. */
const rgba = (value) =>
  value.replace(
    /rgb\((\d+) (\d+) (\d+) \/ (\d+)%\)/g,
    (_, r, g, b, a) => `rgba(${r}, ${g}, ${b}, ${String(Number(a) / 100)})`,
  );

const css = read("src/styles.css");
const [lightPart, darkPart = ""] = css.split("@media (prefers-color-scheme: dark)");
const light = variables(lightPart);
// Les adaptations au contraste renforcé ne font pas partie de la palette de base.
const dark = variables(darkPart.split("}")[0]);
const sans = /font-family:([^;]+);/.exec(lightPart)?.[1].replace(/\s+/g, " ").trim() ?? "";

const colors = [];
const shadows = [];
for (const [name, { value, comment }] of light) {
  const darkValue = dark.get(name)?.value;
  if (name.startsWith("color-") || name === "backdrop") {
    const usage = COLOR_NOTES[name] ?? "";
    if (usage === "")
      errors.push(
        `--${name} : note d'usage manquante dans COLOR_NOTES (scripts/design-system.mjs)${comment ? ` ; commentaire : « ${comment} »` : ""}`,
      );
    if (darkValue === undefined) errors.push(`--${name} : valeur du thème sombre manquante`);
    colors.push({ name, value: { light: rgba(value), dark: rgba(darkValue ?? value) }, usage });
  } else if (name.startsWith("shadow-")) {
    shadows.push({
      name,
      value: { light: rgba(value), dark: rgba(darkValue ?? value) },
      usage: SHADOW_NOTES[name] ?? "",
    });
  }
}
const mono = light.get("font-mono")?.value ?? "";

/** Longueur en rem ou en px d'une variable, en px (la racine est à 16 px). */
function px(name) {
  const value = light.get(name)?.value ?? "";
  const rem = /^([\d.]+)rem$/.exec(value);
  if (rem) return `${String(Number(rem[1]) * 16)}px`;
  if (!/^\d+px$/.test(value)) errors.push(`--${name} : longueur attendue dans src/styles.css`);
  return value;
}
/** Jetons d'une famille de variables (`--radius-*`…), la note d'usage étant le commentaire. */
function family(prefix) {
  return [...light.keys()]
    .filter((name) => name.startsWith(prefix))
    .map((name) => {
      const usage = light.get(name)?.comment ?? "";
      if (usage === "") errors.push(`--${name} : commentaire d'usage manquant dans src/styles.css`);
      return { name, value: px(name), usage };
    });
}
const textStyles = Object.entries(TEXT_WEIGHTS).map(([name, fontWeight]) => ({
  name,
  fontSize: px(name),
  lineHeight: ["text-display", "text-title"].includes(name) ? 1.25 : 1.5,
  fontWeight,
  usage: light.get(name)?.comment ?? "",
}));
const monoStyles = MONO_STYLES.map(([name, size, fontWeight, usage]) => ({
  name,
  fontSize: px(size),
  lineHeight: 1.5,
  fontWeight,
  usage,
}));
for (const name of light.keys()) {
  if (name.startsWith("text-") && !(name in TEXT_WEIGHTS)) {
    errors.push(`--${name} : graisse manquante dans TEXT_WEIGHTS (scripts/design-system.mjs)`);
  }
}
const radius = family("radius-");
const controls = family("control-");

const sidebar = variables(read("src/components/layout/AppSidebar.vue"));
const tree = Object.entries(TREE_NOTES).map(([name, usage]) => {
  const value = sidebar.get(name)?.value ?? "";
  if (value === "") errors.push(`--${name} introuvable dans AppSidebar.vue`);
  const rem = /^([\d.]+)rem$/.exec(value);
  return { name, value: rem ? `${String(Number(rem[1]) * 16)}px` : value, usage };
});

const tokens = {
  name: "Arnod",
  version: 1,
  meta: {
    source: "github",
    repo: "juliencorre/Arnod",
    generator: "scripts/design-system.mjs",
    paths: {
      tokens: ["src/styles.css", "src/components/layout/AppSidebar.vue"],
      assets: ["src/components/ui/sectionIcons.ts", "src/components/ui/TrayIcon.vue"],
      docs: ["docs/design-system/README.md"],
    },
    components: COMPONENTS,
  },
  color: {
    themes: [
      { id: "light", name: "Clair" },
      { id: "dark", name: "Sombre" },
    ],
    tokens: colors,
  },
  type: {
    fonts: [],
    families: { sans, mono },
    groups: [
      { name: "Interface", family: "sans", styles: textStyles },
      { name: "Données", family: "mono", styles: monoStyles },
    ],
  },
  spacing: {
    note: "Pas observés dans les composants, puis la grille des lignes de la barre latérale (AppSidebar.vue).",
    tokens: [...SPACING.map(([name, value, usage]) => ({ name, value, usage })), ...tree],
  },
  radius: {
    note: "Variables --radius-* de src/styles.css : 2, 8 et 14 px, plus les formes rondes.",
    tokens: radius,
  },
  hauteur: {
    note: "Hauteur des contrôles : variables --control-* de src/styles.css.",
    tokens: controls,
  },
  shadow: { tokens: shadows },
};

// tokens.css, disposé comme le compile la page du design system (format.md).
const decl = (name, value) => `  --${name}: ${value};`;
const cssOut = [
  "/* Arnod — generated from tokens.json */",
  ':root, [data-theme="light"] {',
  ...colors.map((t) => decl(t.name, t.value.light)),
  ...shadows.map((t) => decl(t.name, t.value.light)),
  "}",
  '[data-theme="dark"] {',
  ...colors.map((t) => decl(t.name, t.value.dark)),
  ...shadows.map((t) => decl(t.name, t.value.dark)),
  "}",
  ":root {",
  ...tokens.spacing.tokens.map((t) => decl(t.name, t.value)),
  ...tokens.radius.tokens.map((t) => decl(t.name, t.value)),
  ...tokens.hauteur.tokens.map((t) => decl(t.name, t.value)),
  decl("font-sans", sans),
  decl("font-mono", mono),
  "}",
  ...tokens.type.groups.flatMap((group) =>
    group.styles.map(
      (s) =>
        `.${s.name} { font-family: var(--font-${group.family}); font-size: ${s.fontSize}; line-height: ${String(s.lineHeight)}; font-weight: ${String(s.fontWeight)}; }`,
    ),
  ),
  "",
].join("\n");

// components/bundle.css : styles des composants, tels qu'écrits dans le code, précédés des règles
// de base de styles.css (listes déroulantes, cases à cocher, texte réservé aux lecteurs d'écran).
const baseStart = css.indexOf("h1,\nh2 {");
const baseRules = baseStart === -1 ? "" : css.slice(baseStart).trim();
if (baseRules === "") errors.push("règles de base introuvables dans src/styles.css");
/** Style d'un composant hors de Vue : ce que l'appelant fournit (`:deep(x)`) devient `x`. */
const standalone = (style) => style.replace(/:deep\(((?:[^()]|\([^()]*\))*)\)/g, "$1");
const bundle = [
  "/* Styles des composants d'Arnod, recopiés du code par scripts/design-system.mjs (ne pas modifier). */",
  "",
  "/* src/styles.css : tailles de texte, règles de base des contrôles natifs */",
  `:root {\n${[...textStyles.map((t) => t.name), "ease-out", "ease-settle"].map((name) => `  --${name}: ${light.get(name)?.value ?? ""};`).join("\n")}\n  accent-color: var(--color-accent);\n}`,
  baseRules,
  ...Object.values(COMPONENTS).map((file) => {
    const style = /<style scoped>([\s\S]*?)<\/style>/.exec(read(file))?.[1].trim() ?? "";
    if (style === "") errors.push(`${file} : pas de bloc <style scoped>`);
    return `\n/* ${file} */\n${standalone(style)}`;
  }),
  "",
].join("\n");

// Icônes : traits de 1,4 px sur 16 px, encre color-muted du thème clair (une image ne prend pas
// la couleur du texte).
const ink = light.get("color-muted")?.value ?? "#6b665e";
const icons = new Map();
const iconSource = read("src/components/ui/sectionIcons.ts");
for (const m of iconSource.matchAll(/^ {2}([a-z]+): \[([\s\S]*?)\],?$/gm)) {
  const paths = [...m[2].matchAll(/"([^"]+)"/g)].map((p) => `<path d="${p[1]}"/>`).join("");
  icons.set(
    `section-${m[1]}.svg`,
    `<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="${ink}" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round">${paths}</svg>\n`,
  );
}
const tray = [...read("src/components/ui/TrayIcon.vue").matchAll(/d="([^"]+)"/g)].map((m) => m[1]);
if (icons.size === 0 || tray.length !== 2)
  errors.push("icônes introuvables (sectionIcons.ts, TrayIcon.vue)");
icons.set(
  "non-classes.svg",
  `<svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="${ink}" stroke-width="1.1" stroke-linejoin="round"><path d="${tray[0] ?? ""}" fill="${light.get("color-surface")?.value ?? "#ffffff"}"/><path d="${tray[1] ?? ""}"/></svg>\n`,
);

// DESIGN.md (racine du dépôt) : le même design system au format DESIGN.md
// (https://github.com/google-labs-code/design.md), lu par la skill Impeccable
// (.claude/skills/impeccable/) et par les outils qui suivent ce format. En-tête YAML : jetons du
// thème clair ; corps : les deux thèmes et les règles d'emploi. Généré, jamais écrit à la main.
const short = (name) => name.replace(/^color-/, "");
const quote = (value) => JSON.stringify(value);
const pxOf = (name) => controls.find((t) => t.name === name)?.value ?? "";
const yaml = [
  "---",
  "name: Arnod",
  `description: ${quote("Application de bureau de test d'API (remplaçant de SoapUI et Bruno) : interface dense, en mode Operate.")}`,
  "colors:",
  ...colors.map((t) => `  ${short(t.name)}: ${quote(t.value.light)}`),
  "typography:",
  ...[
    ...textStyles.map((s) => ({ ...s, family: sans })),
    ...monoStyles.map((s) => ({ ...s, family: mono })),
  ].flatMap((s) => [
    `  ${s.name}:`,
    `    fontFamily: ${quote(s.family)}`,
    `    fontSize: ${quote(s.fontSize)}`,
    `    fontWeight: ${String(s.fontWeight)}`,
    `    lineHeight: ${String(s.lineHeight)}`,
  ]),
  "rounded:",
  ...radius.map((t) => `  ${t.name.replace(/^radius-/, "")}: ${quote(t.value)}`),
  "spacing:",
  ...tokens.spacing.tokens.map((t) => `  ${t.name}: ${quote(t.value)}`),
  "components:",
  "  button-primary:",
  '    backgroundColor: "{colors.accent}"',
  '    textColor: "{colors.accent-text}"',
  '    typography: "{typography.text-body}"',
  '    rounded: "{rounded.md}"',
  '    padding: "0 12px"',
  `    height: ${quote(pxOf("control-md"))}`,
  "  button-primary-hover:",
  '    backgroundColor: "{colors.accent-hover}"',
  "  button-secondary:",
  '    backgroundColor: "{colors.surface}"',
  '    textColor: "{colors.text}"',
  '    rounded: "{rounded.md}"',
  '    padding: "0 12px"',
  `    height: ${quote(pxOf("control-md"))}`,
  "  button-link:",
  '    textColor: "{colors.link}"',
  "  input:",
  '    backgroundColor: "{colors.surface}"',
  '    textColor: "{colors.text}"',
  '    typography: "{typography.text-body}"',
  '    rounded: "{rounded.md}"',
  '    padding: "0 10px"',
  `    height: ${quote(pxOf("control-md"))}`,
  "  address-bar:",
  '    typography: "{typography.text-body}"',
  `    height: ${quote(pxOf("control-md"))}`,
  "  chip:",
  '    backgroundColor: "{colors.chip}"',
  '    textColor: "{colors.muted}"',
  '    typography: "{typography.text-small}"',
  '    rounded: "{rounded.pill}"',
  "  row-selected:",
  '    backgroundColor: "{colors.accent-soft}"',
  '    textColor: "{colors.text}"',
  "  toast:",
  '    backgroundColor: "{colors.toast-bg}"',
  '    textColor: "{colors.toast-text}"',
  '    rounded: "{rounded.lg}"',
  "---",
];
const cell = (text) => text.replaceAll("|", "\\|");
const designMd = [
  ...yaml,
  "",
  "<!-- Généré par scripts/design-system.mjs depuis src/styles.css : ne pas modifier à la main. -->",
  "",
  "# Arnod",
  "",
  "## Overview",
  "",
  "Outil de test d'API utilisé des heures durant, clavier en main : le mode est **Operate**. La",
  "lisibilité, la constance et la densité priment sur l'expression ; la marque tient dans les",
  "détails précis (accent orange, statuts ✓ / ✕, grille de la barre latérale). La maquette",
  "(Claude Design) et `docs/design-system/` sont la référence ; ce fichier les résume pour les",
  "agents. Thème clair et sombre suivant le système, police système (la CSP interdit toute police",
  "distante).",
  "",
  "## Colors",
  "",
  "Une seule couleur d'action, `accent` (bouton principal, ce qui est choisi). Texte à 4,5:1,",
  "bords de contrôle et focus à 3:1 dans les deux thèmes, vérifiés par `tests/theme.spec.ts`. Un",
  "statut ne passe jamais par la couleur seule.",
  "",
  "| Jeton | Clair | Sombre | Emploi |",
  "| --- | --- | --- | --- |",
  ...colors.map(
    (t) => `| \`--${t.name}\` | \`${t.value.light}\` | \`${t.value.dark}\` | ${cell(t.usage)} |`,
  ),
  "",
  "## Typography",
  "",
  `Police système (\`${cell(sans)}\`) ; données, méthodes et chemins en chasse fixe (\`${cell(mono)}\`).`,
  "Texte courant à 13 px, graisses 400 et 600 seulement.",
  "",
  "| Style | Taille | Graisse | Emploi |",
  "| --- | --- | --- | --- |",
  ...[...textStyles, ...monoStyles].map(
    (s) => `| \`${s.name}\` | ${s.fontSize} | ${String(s.fontWeight)} | ${cell(s.usage)} |`,
  ),
  "",
  "## Layout",
  "",
  "Barre latérale de projets, zones d'onglets redimensionnables (envoi et réponse côte à côte",
  "dès 1280 × 775), fenêtres détachées. Toute ligne de la barre latérale suit la grille",
  "`--tree-*` : une colonne de tête de largeur fixe, le libellé après.",
  "",
  "Toute page ouverte dans un onglet a la même forme : une barre (`PageBar` : d'où l'on vient, le",
  "titre, ce qu'il faut savoir, puis « ⋯ » et l'action principale au bord droit), des onglets au",
  "besoin (`TabRow`), puis son contenu, qui défile dessous (`.page__body`) ou se partage entre une",
  "liste et un détail (`.page__split`).",
  "",
  "| Jeton | Valeur | Emploi |",
  "| --- | --- | --- |",
  ...tokens.spacing.tokens.map((t) => `| \`${t.name}\` | ${t.value} | ${cell(t.usage)} |`),
  "",
  "## Elevation & Depth",
  "",
  "À plat ; seules les surfaces posées au-dessus du contenu portent une ombre.",
  "",
  "| Jeton | Emploi |",
  "| --- | --- |",
  ...shadows.map((t) => `| \`--${t.name}\` | ${cell(t.usage)} |`),
  "",
  "## Shapes",
  "",
  "| Jeton | Valeur | Emploi |",
  "| --- | --- | --- |",
  ...[...radius, ...controls].map((t) => `| \`--${t.name}\` | ${t.value} | ${cell(t.usage)} |`),
  "",
  "## Components",
  "",
  "Réutiliser les composants de base plutôt que d'en écrire de nouveaux :",
  "",
  ...Object.entries(COMPONENTS).map(([name, file]) => `- ${name} : \`${file}\``),
  "",
  "## Do's and Don'ts",
  "",
  "### Do:",
  "",
  "- Prendre tailles de texte, rayons et hauteurs dans `--text-*`, `--radius-*`, `--control-*`.",
  "- Écrire chaque couleur en `var(--color-*)` ; un nouveau jeton est défini pour les deux thèmes,",
  "  en `#rrggbb`, avec sa note d'usage dans `scripts/design-system.mjs`.",
  "- Écrire un même état d'une seule façon : compteur en pastille, sélection en fond `accent-soft`.",
  "- Donner à toute action glissée son équivalent au clavier ; focus visible en `--color-focus`.",
  "- Ouvrir une page sur `PageBar` ; ranger ce qui sert peu sous « ⋯ », avec son raccourci.",
  "- Laisser un champ à l'habillage de `styles.css` ; varier par `field--quiet`, `field-group` et",
  "  `field--bare`.",
  "- Mettre l'aide d'une page derrière un seul « ? » (`HelpButton`) ; une conséquence se lit toujours",
  "  sans l'ouvrir.",
  "",
  "### Don't:",
  "",
  "- Plus d'un bouton plein par vue.",
  "- Une police, une image ou une ressource distante (CSP stricte).",
  "- `--color-accent-text` hors d'un fond `accent` ; `--color-subtle` pour un texte à lire.",
  "- Une couleur, une taille ou un rayon écrits en dur dans un composant ; un écart voulu se déclare,",
  "  avec sa raison, dans `tests/design-system.spec.ts`.",
  "- « Supprimer » visible dans une barre : c'est la dernière entrée de « ⋯ ».",
  "",
].join("\n");

if (errors.length > 0) {
  console.error(`Design system : ${String(errors.length)} problème(s)`);
  for (const error of errors) console.error(`  - ${error}`);
  process.exit(1);
}

const outputs = new Map([
  [path.join(OUT, "tokens.json"), `${JSON.stringify(tokens, null, 2)}\n`],
  [path.join(OUT, "tokens.css"), cssOut],
  [path.join(OUT, "components/bundle.css"), bundle],
  ...[...icons].map(([name, svg]) => [path.join(OUT, `assets/Icones/${name}`), svg]),
  ["DESIGN.md", designMd],
]);

const stale = [];
for (const [file, content] of outputs) {
  const current = existsSync(file) ? read(file) : null;
  if (current === content) continue;
  if (CHECK) {
    stale.push(file);
  } else {
    mkdirSync(path.dirname(file), { recursive: true });
    writeFileSync(file, content);
    console.log(`écrit : ${file}`);
  }
}
if (stale.length > 0) {
  console.error("Design system pas à jour avec le code : lancer node scripts/design-system.mjs");
  for (const file of stale) console.error(`  - ${file}`);
  process.exit(1);
}
console.log(
  `Design system : ${String(colors.length)} couleurs × 2 thèmes, ${String(tokens.spacing.tokens.length)} espacements, ` +
    `${String(radius.length)} rayons, ${String(controls.length)} hauteurs, ${String(Object.keys(COMPONENTS).length)} composants, ${String(icons.size)} icônes.`,
);
