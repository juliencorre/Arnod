/**
 * Ce qu'un composant doit au design system (docs/plan-meme-barre.md, MB15) : ses tailles de texte,
 * ses graisses, ses rayons, la hauteur et l'habillage de ses contrôles, leurs libellés, ses onglets,
 * ses choix, ses boutons pleins et ses « Supprimer ». Tout est lu dans le fichier `.vue`, gabarit et
 * style, sans le monter : la règle vaut aussi pour un état que rien n'affiche dans un test.
 *
 * Les écarts voulus se déclarent avec leur raison dans `design-system.spec.ts`.
 */
import { parse } from "vue/compiler-sfc";

import { rulesOf, type CssRule } from "./css";

export type Rule =
  | "texte"
  | "graisse"
  | "rayon"
  | "hauteur"
  | "champ"
  | "libelle"
  | "couleur"
  | "onglets"
  | "choix"
  | "plein"
  | "supprimer";

export interface Deviation {
  rule: Rule;
  /** Sélecteur ou élément concerné ; un bouton est suivi de son texte. */
  where: string;
  value: string;
}

/** Élément d'un gabarit : sa balise, ses classes (fixes ou calculées), ses attributs, ses parents. */
export interface TemplateElement {
  tag: string;
  classes: string[];
  attributes: Map<string, string>;
  /** Balises englobantes, de la plus proche à la racine ; un créneau s'écrit `#nom`. */
  ancestors: string[];
  /** Texte écrit directement dans l'élément, textes possibles d'une expression compris. */
  text: string;
}

/** Composants de base qui posent leur classe sur un bouton. */
const BUTTONS = ["button", "BaseButton", "IconButton", "MenuButton", "MoreMenu", "RowRemoveButton"];
const FIELDS = ["input", "select", "textarea"];

/** Libellé d'un champ, relié par `for`, ou d'un groupe : son style vient de la feuille commune. */
const isLabel = ({ tag, attributes }: TemplateElement): boolean =>
  tag === "legend" || (tag === "label" && (attributes.has("for") || attributes.has(":for")));

// Formes du gabarit lues ici : `parse` ne rend que ces nœuds avant toute transformation.
interface Node {
  type: number;
  tag?: string;
  props?: Node[];
  children?: Node[];
  name?: string;
  value?: { content: string };
  exp?: { content: string };
  arg?: { content: string };
  content?: string | { content: string };
}
const ELEMENT = 1;
const TEXT = 2;
const INTERPOLATION = 5;
const ATTRIBUTE = 6;
const DIRECTIVE = 7;

/** Classes nommées par une expression `:class` : chaînes, clés d'objet, préfixe d'un gabarit. */
function dynamicClasses(expression: string): string[] {
  const quoted = [...expression.matchAll(/['"]([\w -]+)['"]/g)].flatMap((m) =>
    (m[1] ?? "").split(" "),
  );
  const keys = [...expression.matchAll(/(?:[{,]\s*)([\w]+)\s*:/g)].map((m) => m[1] ?? "");
  const templates = [...expression.matchAll(/`([\w-]+)\$\{/g)].map((m) => `${m[1] ?? ""}*`);
  return [...quoted, ...keys, ...templates].filter((name) => name !== "");
}

/** Texte d'un nœud ; d'une expression, les textes qu'elle peut donner : « Réessayer / Installer ». */
function textOf(node: Node): string {
  if (node.type === TEXT) return typeof node.content === "string" ? node.content : "";
  if (node.type !== INTERPOLATION || typeof node.content !== "object") return "";
  const texts = node.content.content.matchAll(/"([^"]*)"|'([^']*)'|`([^`]*)`/g);
  return [...texts]
    .map((m) => m[1] ?? m[2] ?? m[3] ?? "")
    .filter((text) => /\s|^\p{Lu}/u.test(text))
    .join(" / ");
}

/** Éléments du gabarit d'un `.vue`, dans l'ordre du fichier. */
export function templateElements(source: string): TemplateElement[] {
  const ast = parse(source, { sourceMap: false }).descriptor.template?.ast as Node | undefined;
  const out: TemplateElement[] = [];
  const walk = (nodes: Node[], ancestors: string[]): void => {
    for (const node of nodes) {
      if (node.type !== ELEMENT || node.tag === undefined) continue;
      const attributes = new Map<string, string>();
      const classes: string[] = [];
      let slot: string | undefined;
      for (const prop of node.props ?? []) {
        if (prop.type === ATTRIBUTE && prop.name !== undefined) {
          attributes.set(prop.name, prop.value?.content ?? "");
          if (prop.name === "class") classes.push(...(prop.value?.content ?? "").split(/\s+/));
        } else if (prop.type === DIRECTIVE) {
          const expression = prop.exp?.content ?? "";
          if (prop.name === "bind" && prop.arg?.content === "class") {
            classes.push(...dynamicClasses(expression));
          } else if (prop.name === "bind") {
            attributes.set(`:${prop.arg?.content ?? ""}`, expression);
          } else if (prop.name === "slot") slot = `#${prop.arg?.content ?? "default"}`;
        }
      }
      const text = (node.children ?? []).map(textOf).join(" ").replace(/\s+/g, " ").trim();
      out.push({ tag: node.tag, classes: classes.filter(Boolean), attributes, ancestors, text });
      walk(node.children ?? [], [slot ?? node.tag, ...ancestors]);
    }
  };
  walk(ast?.children ?? [], []);
  return out;
}

/** Dernier élément visé par un sélecteur : « .a > button.b:hover » donne « button.b:hover ». */
function subject(selector: string): string {
  let depth = 0;
  let from = 0;
  for (let i = 0; i < selector.length; i++) {
    const c = selector.charAt(i);
    if (c === "(" || c === "[") depth += 1;
    else if (c === ")" || c === "]") depth -= 1;
    else if (depth === 0 && /[\s>+~]/.test(c)) from = i + 1;
  }
  return selector.slice(from);
}

/** Le sélecteur vise-t-il un élément de ces balises, par son nom ou par une de ses classes ? */
function targets(selector: string, elements: TemplateElement[], tags: string[]): boolean {
  const last = subject(selector);
  if (/::(before|after|placeholder|slotted)/.test(last) || /::/.test(last)) return false;
  // `:not(…)` écarte, il ne vise pas ; `:is(…)` et `:where(…)` visent ce qu'ils nomment.
  const plain = last.replace(/:not\([^)]*\)/g, "").replace(/:has\([^)]*\)/g, "");
  const named = plain.match(/(?<![\w.#[-])[a-z][\w-]*/gi) ?? [];
  if (named.some((name) => tags.includes(name)) && !/^\./.test(plain)) return true;
  const names = [...plain.matchAll(/\.([\w-]+)/g)].map((m) => m[1] ?? "");
  return elements.some(
    (e) =>
      tags.includes(e.tag) &&
      names.length > 0 &&
      names.every((name) =>
        e.classes.some((c) => (c.endsWith("*") ? name.startsWith(c.slice(0, -1)) : c === name)),
      ),
  );
}

/** Rayon de l'échelle, ou coin imbriqué : celui de son cadre, moins ce qui l'en sépare. */
const isRadius = (value: string): boolean =>
  value
    .replace(/calc\((var\(--radius-[\w-]+\)) - \d+px\)/g, "$1")
    .split(/[\s/]+/)
    .every(
      (part) => /^var\(--radius-[\w-]+\)$/.test(part) || ["0", "50%", "inherit"].includes(part),
    );

const TEXT_SIZE = /^(var\(--(text-[\w-]+|editor-font-size)\)|inherit|0)$/;
// `--tree-lead` : la colonne de tête de la barre latérale ; `1px` : ce qui est masqué à l'écran.
const HEIGHT =
  /^(var\(--(control-[\w-]+|tree-lead)\)|auto|0|1px|100%|inherit|max-content|min-content|fit-content)$/;

function styleDeviations(rules: CssRule[], elements: TemplateElement[]): Deviation[] {
  const out: Deviation[] = [];
  const labels = elements.filter(isLabel);
  for (const { selectors, declarations } of rules) {
    const where = selectors.join(", ");
    const add = (rule: Rule, value: string): void => {
      out.push({ rule, where, value });
    };
    const size = declarations.get("font-size");
    if (size !== undefined && !TEXT_SIZE.test(size)) add("texte", size);
    const weight = declarations.get("font-weight");
    if (weight !== undefined && !["400", "600", "inherit"].includes(weight)) add("graisse", weight);
    const font = declarations.get("font");
    if (font !== undefined && font !== "inherit") {
      if (!/var\(--(text-[\w-]+|editor-font-size)\)/.test(font)) add("texte", font);
      const bold = font.match(/\b[1-9]00\b/)?.[0];
      if (bold !== undefined && bold !== "400" && bold !== "600") add("graisse", font);
    }
    for (const [name, value] of declarations) {
      if (/^border(-\w+)*-radius$/.test(name) && !isRadius(value)) add("rayon", value);
      if (/#[0-9a-f]{3,8}\b|\brgba?\(|\bhsla?\(/i.test(value)) add("couleur", `${name}: ${value}`);
    }
    // Une zone de texte prend la hauteur de ce qu'on y écrit.
    const control = selectors.some((s) => targets(s, elements, [...BUTTONS, "input", "select"]));
    if (control) {
      for (const name of ["height", "min-height"]) {
        const value = declarations.get(name);
        if (value !== undefined && !HEIGHT.test(value)) add("hauteur", `${name}: ${value}`);
      }
    }
    if (labels.length > 0 && selectors.some((s) => targets(s, labels, ["label", "legend"]))) {
      for (const name of ["font", "font-size", "font-weight", "color"]) {
        const value = declarations.get(name);
        if (value !== undefined && value !== "inherit") add("libelle", `${name}: ${value}`);
      }
    }
    if (selectors.some((s) => targets(s, elements, FIELDS))) {
      for (const name of [
        "border",
        "border-radius",
        "border-color",
        "background",
        "background-color",
      ]) {
        const value = declarations.get(name);
        if (value !== undefined) add("champ", `${name}: ${value}`);
      }
    }
  }
  return out;
}

/** Une hauteur est-elle donnée à ce bouton par une de ses classes, ou par la rangée qu'il remplit ? */
function hasHeight(element: TemplateElement, rules: CssRule[]): boolean {
  return rules.some(
    ({ selectors, declarations }) =>
      (declarations.has("height") ||
        declarations.has("min-height") ||
        declarations.get("align-self") === "stretch") &&
      selectors.some((s) => targets(s, [element], [element.tag])),
  );
}

function templateDeviations(
  elements: TemplateElement[],
  rules: CssRule[],
  shared: CssRule[],
): Deviation[] {
  const out: Deviation[] = [];
  for (const element of elements) {
    const { tag, attributes, ancestors, text, classes } = element;
    const where = classes.length > 0 ? `${tag}.${classes[0] ?? ""}` : tag;
    const role = attributes.get("role") ?? "";
    if (role === "tablist") out.push({ rule: "onglets", where, value: "tablist" });
    if (role === "radiogroup" || attributes.get("type") === "radio") {
      out.push({ rule: "choix", where, value: role || "radio" });
    }
    const named = text === "" ? where : `${where} « ${text} »`;
    // Une fenêtre a son bouton plein, une page le sien, au bout de sa barre.
    const dialog = ancestors.includes("BaseDialog");
    const variant = attributes.get("variant") ?? attributes.get(":variant") ?? "";
    if (/\bprimary\b/.test(variant) && !dialog && !ancestors.includes("#main")) {
      out.push({ rule: "plein", where: named, value: variant });
    }
    if (/^Supprimer\b/.test(text) && BUTTONS.includes(tag) && !dialog) {
      out.push({ rule: "supprimer", where: named, value: "visible" });
    }
    if (tag === "button" && !hasHeight(element, [...rules, ...shared])) {
      out.push({ rule: "hauteur", where, value: "aucune" });
    }
  }
  return out;
}

/** Écarts d'un composant ; `shared` : règles de la feuille de style commune. */
export function deviations(source: string, shared: CssRule[] = []): Deviation[] {
  const elements = templateElements(source);
  const css = [...source.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)].map((m) => m[1] ?? "");
  const rules = rulesOf(css.join("\n"));
  return [...styleDeviations(rules, elements), ...templateDeviations(elements, rules, shared)];
}
