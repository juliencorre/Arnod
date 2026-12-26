/**
 * Formes et dispositions (docs/plan-alignement-maquette.md, lot B) : ce que la maquette dessine
 * et que Vitest ne calcule pas, lu dans les styles (tests/css.ts). Les comportements sont
 * vérifiés avec leurs composants.
 */
import { describe, expect, it } from "vitest";

import { componentPaths, cssRules, cssValue, rawSource } from "./css";

/** Mots en « s » qui se lisent bien après « 1 ». */
const INVARIABLE = /^(après|cas|corps|dans|fois|hors|mais|ms|pts|sans|vers)$/;
/** Ce qui ne compte rien : un pourcentage, une taille, un nom, un plafond (« les 20 derniers »). */
const NOT_A_COUNT = /percent\(|formatBytes\(|name\b|\.max\b/;

/** Nombres suivis d'un mot écrit au pluriel : « {{ tests }} tests » donnerait « 1 tests ». */
function fixedPlurals(path: string): string[] {
  const [, template = ""] = /<template>(.*)\n<\/template>/s.exec(rawSource(path)) ?? [];
  const parts = template.replaceAll(/<!--.*?-->/gs, "").split("}}");
  return parts.slice(1).flatMap((text, i) => {
    const value = parts[i]?.split("{{").at(-1)?.trim() ?? "";
    const word = /^(?:<[^>]+>)?\s+(?:cas\s+)?(\p{Ll}+s)(?![\p{L}-])/u.exec(text)?.[1];
    if (word === undefined || INVARIABLE.test(word) || NOT_A_COUNT.test(value)) return [];
    return [`${path} : {{ ${value} }} ${word}`];
  });
}

describe("formes et dispositions (lot B)", () => {
  it("AM16 (1.1-e, 2.2-f) : recherche et boutons à droite du titre de « Tous les projets »", () => {
    const file = "src/components/projects/AllProjects.vue";
    expect(cssValue(file, ".all__title", "flex")).toBe("1 1 18rem");
    expect(cssValue(file, ".all__tools", "flex")).toBe("0 1 34rem");
    expect(cssValue(file, ".all__tools", "flex-wrap")).toBe("nowrap");
  });

  it("AM18 (1.2-e, 4.1-g) : aucun champ de recherche ne montre le bouton natif d'effacement", () => {
    const selector = 'input[type="search"]::-webkit-search-cancel-button';
    expect(cssValue("src/styles.css", selector, "display")).toBe("none");
    expect(cssValue("src/styles.css", selector, "-webkit-appearance")).toBe("none");
    // 4.1-g : la loupe est une icône posée sur le champ, plus un caractère du texte indicatif.
    expect(
      cssValue("src/components/workbench/CopyMoveDialog.vue", ".copy-move__loupe", "position"),
    ).toBe("absolute");
  });

  it("un nombre s'accorde avec ce qu'il compte : « 1 test », jamais « 1 tests »", () => {
    expect(componentPaths().flatMap(fixedPlurals)).toEqual([]);
  });

  it("5.1-h : le plus long nom d'une valeur dynamique tient sur une ligne", () => {
    const file = "src/components/workbench/DynamicValuesMenu.vue";
    const columns = cssValue(file, ".dynamic-values__option", "grid-template-columns");
    // `$randomAlphaNumeric`, en chasse fixe de 12 px : 0,61 em par caractère au plus.
    const longest = "$randomAlphaNumeric".length * 0.61 * 0.75;
    expect(Number.parseFloat(columns ?? "")).toBeGreaterThan(longest);
  });

  it("la barre de défilement d'une fenêtre se pose à côté du contenu, jamais dessus", () => {
    const file = "src/components/ui/BaseDialog.vue";
    const sides = (property: string): string[] =>
      (cssValue(file, ".dialog__body", property) ?? "").split(" ");
    // Le retrait rend la marge : le contenu garde sa largeur, la barre a la sienne à sa droite.
    const [top, right, bottom, left] = sides("padding");
    expect(sides("margin")).toEqual([top, right, bottom, left].map((v) => `-${String(v)}`));
    expect(Number.parseFloat(right ?? "")).toBeGreaterThanOrEqual(1);
  });

  it("AM19 (1.3-a, Q1) : × visible sur l'onglet actif, sur un autre au survol ou au focus", () => {
    const file = "src/components/zones/ZoneView.vue";
    expect(cssValue(file, ".zone__close", "opacity")).toBe("0");
    for (const shown of [
      ".zone__tab--active .zone__close",
      ".zone__tab:hover .zone__close",
      ".zone__tab:focus-within .zone__close",
    ]) {
      expect(cssValue(file, shown, "opacity")).toBe("1");
    }
  });

  it("AM23 (2.2-b, 2.2-d) : libellés des champs en texte secondaire, taille small, partout", () => {
    const file = "src/styles.css";
    for (const selector of [":where(label[for], legend)", ".field-label"]) {
      expect(cssValue(file, selector, "color")).toBe("var(--color-muted)");
      expect(cssValue(file, selector, "font-size")).toBe("var(--text-small)");
      expect(cssValue(file, selector, "font-weight")).toBe("400");
    }
  });

  it("AM25, X1 (3.2-a) : une seule ligne de titre au-dessus de l'adresse, sans rangée Nom / Description / Étiquettes", () => {
    const file = "src/components/workbench/RequestEditor.vue";
    expect(cssValue(file, ".editor__title", "flex-wrap")).toBe("nowrap");
    expect(cssValue(file, ".editor__prefix", "text-overflow")).toBe("ellipsis");
    expect(cssValue(file, ".editor__state", "flex")).toBe("none");
    expect(cssValue(file, ".editor__meta", "grid-template-columns")).toBeUndefined();
  });

  it("la réponse se distingue de la requête : un trait et son fond, le même dans sa fenêtre (1.4-j)", () => {
    const file = "src/components/workbench/RequestEditor.vue";
    const line = "1px solid var(--color-border)";
    expect(cssValue(file, ".editor__receive", "border-left")).toBe(line);
    expect(cssValue(file, ".editor--stacked .editor__receive", "border-top")).toBe(line);
    expect(cssValue(file, ".editor__receive", "background-color")).toBe("var(--color-bg)");
    expect(cssValue("src/components/zones/ResultTab.vue", ".result-tab", "background-color")).toBe(
      "var(--color-bg)",
    );
    // Ce qui s'y détache prend l'autre fond : un envoi déplié, le certificat d'une autorité.
    for (const [path, selector, property] of [
      ["HistoryPanel", ".history__item--open", "background-color"],
      ["NetworkFailurePanel", ".net-failure__facts--authority", "background"],
    ] as const) {
      expect(cssValue(`src/components/workbench/${path}.vue`, selector, property)).toBe(
        "var(--color-surface)",
      );
    }
  });

  it("AM26 (3.4-a) : le libellé « Type » au-dessus de sa liste, comme les autres champs", () => {
    const file = "src/components/workbench/AuthEditor.vue";
    expect(cssValue(file, ".field", "flex-direction")).toBe("column");
    expect(cssValue(file, ".field", "grid-template-columns")).toBeUndefined();
  });

  it("la fenêtre ne défile jamais : sa racine retient ce qui échappe à un volet", () => {
    expect(cssValue("src/styles.css", "#app", "position")).toBe("relative");
    expect(cssValue("src/styles.css", "#app", "overflow")).toBe("clip");
  });

  it("AM27 (4.1-a quater) : « Supprimer » de la barre de sélection en rouge sur fond inversé", () => {
    expect(
      cssValue("src/components/workbench/SelectionBar.vue", ".selection__action--danger", "color"),
    ).toBe("var(--color-danger-inverse)");
  });

  it("écarte l'état d'une version de sa date et aligne ses nombres à droite (6.7-b)", () => {
    const file = "src/components/dashboard/DashboardProduct.vue";
    expect(cssValue(file, ".prod__state", "margin-right")).toBe("0.375rem");
    expect(cssValue(file, ".prod__table .prod__num", "text-align")).toBe("right");
  });

  it("AM17 (1.2-a bis) : une ligne d'ajout de menu en couleur de lien", () => {
    expect(cssValue("src/components/ui/BaseMenu.vue", ".menu__item--link", "color")).toBe(
      "var(--color-link)",
    );
  });
});

describe("champs de texte (docs/plan-creer-en-glissant.md, CG11)", () => {
  /** Règle de base des champs, dans la feuille globale. */
  const base = cssRules("src/styles.css").find((r) => r.selectors[0]?.startsWith(":where(input"));

  it("un champ que son composant ne style pas prend le style du design system", () => {
    // docs/design-system/components/Field : sans cette règle, il gardait celui du navigateur.
    expect(Object.fromEntries(base?.declarations ?? [])).toMatchObject({
      "box-sizing": "border-box",
      "min-height": "var(--control-md)",
      border: "1px solid var(--color-border-strong)",
      "border-radius": "var(--radius-md)",
      font: "inherit",
      color: "var(--color-text)",
      "background-color": "var(--color-surface)",
    });
  });

  it("sur une ligne, la hauteur du champ est celle de l'échelle : pas de marge en haut ni en bas", () => {
    // Avec 5 px en haut et en bas, un champ de 28 px en mesurait 31,5.
    expect(base?.declarations.get("padding")).toBe("0 0.625rem");
    expect(cssValue("src/styles.css", ":where(textarea)", "padding-block")).toBe("0.3125rem");
  });

  it("la règle vaut pour chaque champ de texte des écrans, et cède au style d'un composant", () => {
    // `:where` n'a aucune priorité : la règle d'un composant l'emporte toujours.
    expect(base?.selectors).toHaveLength(1);
    const inner = /^:where\((.*)\)$/.exec(base?.selectors[0] ?? "")?.[1] ?? "";
    expect(inner).not.toBe("");
    const covered = (tag: string, type: string | undefined): boolean => {
      const field = document.createElement(tag);
      if (type !== undefined) field.setAttribute("type", type);
      return field.matches(inner);
    };
    const fields = componentPaths().flatMap((path) => {
      const template = rawSource(path).split("<style")[0] ?? "";
      const tags = template.matchAll(/<(input|textarea)\b((?:"[^"]*"|'[^']*'|[^>"'])*)>/g);
      return [...tags].map(([, tag = "", attributes = ""]) => ({
        path,
        tag,
        type: /(?:^|\s)type="([^"]*)"/.exec(attributes)?.[1],
      }));
    });
    expect(fields.length).toBeGreaterThan(200);
    // La case et le bouton radio ont chacun leur règle.
    const wrong = fields.filter(
      (f) => covered(f.tag, f.type) === (f.type === "checkbox" || f.type === "radio"),
    );
    expect(wrong).toEqual([]);
  });
});

describe("conseils d'Apple (Liquid Glass)", () => {
  /** Règles de tous les composants et de la feuille globale, avec leur fichier. */
  const rules = [...componentPaths(), "src/styles.css"].flatMap((path) =>
    cssRules(path).map((rule) => ({ path, ...rule })),
  );

  it("aucun texte mis en capitales par le style : un en-tête s'écrit comme une phrase", () => {
    const upper = rules
      .filter((r) => r.declarations.get("text-transform") === "uppercase")
      .map((r) => `${r.path} ${r.selectors.join(", ")}`);
    expect(upper).toEqual([]);
  });

  it("le texte de l'accent ne se pose que sur l'accent plein, jamais sur son fond doux", () => {
    // Sombre des deux thèmes, il donnait 1,46:1 sur --color-accent-soft en thème sombre.
    const unreadable = rules
      .filter((r) => r.declarations.get("color") === "var(--color-accent-text)")
      .filter((r) =>
        [r.declarations.get("background"), r.declarations.get("background-color")].includes(
          "var(--color-accent-soft)",
        ),
      )
      .map((r) => `${r.path} ${r.selectors.join(", ")}`);
    expect(unreadable).toEqual([]);
  });

  it("le flou d'un menu est sur son calque : le menu reste sans repère pour ses sous-menus", () => {
    const menu = "src/components/ui/BaseMenu.vue";
    expect(cssValue(menu, ".menu__popover::before", "backdrop-filter")).toBe(
      "var(--popover-filter, none)",
    );
    for (const selector of [".menu__popover", ".menu__list--sub"]) {
      expect(cssValue(menu, selector, "backdrop-filter")).toBeUndefined();
      expect(cssValue(menu, selector, "background")).toBe(
        "var(--popover-bg, var(--color-surface))",
      );
    }
  });
});
