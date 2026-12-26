/**
 * Ce que lit un lecteur d'écran d'une page montée (docs/plan-meme-barre.md, MB14). Chaque fonction
 * rend ce qui est en faute, vide si la page est juste ; elles reprennent trois règles d'axe-core
 * (`label-content-name-mismatch`, `aria-required-children`, `region`) sur ce que happy-dom sait lire,
 * sans mise en page.
 */

/** Mots d'un texte, comme axe les compare : ni casse, ni ponctuation, ni ce qui est entre parenthèses. */
function words(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/\([^)]*\)/g, " ")
    .split(/[^\p{L}\p{N}]+/u)
    .filter((word) => word !== "");
}

function isShown(element: Element): boolean {
  return (
    !element.classList.contains("visually-hidden") &&
    !(element instanceof HTMLElement && element.style.display === "none")
  );
}

/** Texte montré par un élément, y compris ce qu'il cache aux lecteurs d'écran (`aria-hidden`). */
function shownText(element: Element): string {
  return [...element.childNodes]
    .map((node) => {
      if (node instanceof Element) return isShown(node) ? shownText(node) : "";
      return node.nodeType === Node.TEXT_NODE ? (node.textContent ?? "") : "";
    })
    .join("");
}

/** Éléments nommés par `aria-label` dont le nom ne reprend pas le texte montré, dans l'ordre. */
export function mismatchedNames(root: Element): string[] {
  return [...root.querySelectorAll("button, a[href], summary, [role]")]
    .filter((element) => element.hasAttribute("aria-label") && isOperable(element))
    .flatMap((element) => {
      const name = element.getAttribute("aria-label") ?? "";
      const shown = words(shownText(element)).join(" ");
      return ` ${words(name).join(" ")} `.includes(` ${shown} `) || shown === ""
        ? []
        : [`« ${shown} » dans « ${name} »`];
    });
}

const OPERABLE = ["button", "link", "menuitem", "option", "radio", "switch", "tab", "treeitem"];

function isOperable(element: Element): boolean {
  const role = element.getAttribute("role");
  return role === null || OPERABLE.includes(role);
}

/** Ce qu'une liste d'éléments choisis peut contenir. */
const CHILDREN: Record<string, string[]> = {
  tree: ["treeitem", "group"],
  tablist: ["tab"],
  listbox: ["option", "group"],
  menu: ["menuitem", "menuitemcheckbox", "menuitemradio", "group", "separator"],
};

/** Rôle porté par un élément, `null` pour une simple boîte, qui laisse voir son contenu. */
function roleOf(element: Element): string | null {
  const role = element.getAttribute("role");
  if (role !== null) return role === "presentation" || role === "none" ? null : role;
  return ["BUTTON", "INPUT", "SELECT", "TEXTAREA", "A"].includes(element.tagName)
    ? element.tagName.toLowerCase()
    : null;
}

/** Éléments d'un arbre, d'une rangée d'onglets, d'un menu… qui n'y ont pas leur place. */
export function misplacedChildren(root: Element): string[] {
  const misplaced = (parent: Element, allowed: string[]): string[] =>
    [...parent.children].flatMap((child) => {
      if (child.getAttribute("aria-hidden") === "true") return [];
      const role = roleOf(child);
      if (role === null) return misplaced(child, allowed);
      if (role === "group") return misplaced(child, allowed);
      return allowed.includes(role) ? [] : [`${role} ${child.className}`.trim()];
    });
  return Object.entries(CHILDREN).flatMap(([role, allowed]) =>
    [...root.querySelectorAll(`[role="${role}"]`)].flatMap((list) =>
      misplaced(list, allowed).map((child) => `${role} : ${child}`),
    ),
  );
}

const LANDMARKS =
  'main, nav, aside, header, footer, dialog, section[aria-label], section[aria-labelledby], [role="region"], [role="dialog"], [role="search"], [role="status"], [role="alert"]';

/** Commandes hors de toute zone de la page : un lecteur d'écran ne les trouve pas en y sautant. */
export function outsideLandmarks(root: Element): string[] {
  return [...root.querySelectorAll('button, input, select, textarea, a[href], [tabindex="0"]')]
    .filter((element) => element.closest(LANDMARKS) === null)
    .map((element) => element.className || element.tagName.toLowerCase());
}
