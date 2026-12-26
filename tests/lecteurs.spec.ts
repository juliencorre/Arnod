/**
 * Lecteurs d'écran (docs/plan-meme-barre.md, MB14) : le nom d'un bouton reprend le texte qu'il
 * montre, un arbre ne contient que ses lignes et une rangée d'onglets que ses onglets, toute
 * commande est dans une zone de la page, et chaque fenêtre a un titre.
 */
import { clearMocks } from "@tauri-apps/api/mocks";
import { flushPromises } from "@vue/test-utils";
import { afterEach, describe, expect, it } from "vitest";

import { misplacedChildren, mismatchedNames, outsideLandmarks } from "./a11y";
import { PETSTORE_OPERATIONS, PETSTORE_SOURCE } from "./fakeContracts";
import { installFakeCore, type FakeCore } from "./fakeCore";
import { seedPaiements } from "./fakeMocks";
import { boutique } from "./fakeRecette";
import { newWindow, tab } from "./fakeWindows";
import { BOUTIQUE_TESTS, boutiqueSnapshot } from "./fixtures";
import { type AppWrapper, mountApp } from "./mountApp";
import { click, openProject, runWholeProject, stepTitle } from "./workbench/helpers";

let app: AppWrapper | undefined;

afterEach(() => {
  app?.unmount();
  app = undefined;
  clearMocks();
  document.body.innerHTML = "";
});

function page(): AppWrapper {
  if (!app) throw new Error("application absente");
  return app;
}

/** Projet qui montre une ligne de chaque sorte : contrats, mocks, produits, dossiers et tests. */
async function openFullProject(setup?: (core: FakeCore) => void): Promise<FakeCore> {
  const opened = await openProject((c) => {
    seedPaiements(c.mocks, c.contracts, BOUTIQUE_TESTS, { running: true });
    c.contracts.files.set("contracts/petstore.yaml", {
      name: "Petstore",
      version: "1.0.0",
      source: PETSTORE_SOURCE,
      operations: structuredClone(PETSTORE_OPERATIONS),
    });
    c.recette.products[BOUTIQUE_TESTS] = [boutique()];
    setup?.(c);
  });
  app = opened.app;
  await click(page(), '[aria-label="Déplier le contrat Petstore"]');
  await click(page(), ".crow__resource", "/pets");
  return opened.core;
}

/** Ce qui est en faute dans la page, par règle. */
function faults(): Record<string, string[]> {
  return {
    noms: mismatchedNames(document.body),
    contenus: misplacedChildren(document.body),
    zones: outsideLandmarks(document.body),
  };
}
const NONE = { noms: [], contenus: [], zones: [] };

describe("les règles voient un écart", () => {
  it("un nom qui oublie le texte montré, un bouton dans un arbre, une commande hors de toute zone", () => {
    document.body.innerHTML = `
      <button aria-label="Plus de sections : 6">Plus 6</button>
      <main>
        <button aria-label="Créer (Ctrl+N), réussi">Créer</button>
        <ul role="tree">
          <li role="presentation">
            <button role="treeitem">Clients</button>
            <button class="outil">⋯</button>
            <button class="souris" aria-hidden="true">+</button>
          </li>
        </ul>
      </main>`;
    expect(faults()).toEqual({
      noms: ["« plus 6 » dans « Plus de sections : 6 »"],
      contenus: ["tree : button outil"],
      zones: ["button"],
    });
  });
});

describe("ce que lit un lecteur d'écran (MB14)", () => {
  it("la barre latérale, un test et la réponse d'une étape", async () => {
    await openFullProject();
    await click(page(), '[role="treeitem"]', "Clients");
    expect(page().findAll(".mocks__row, .products__row, .crow__main").length).toBeGreaterThan(3);
    expect(faults()).toEqual(NONE);
  });

  it("le schéma d'un test", async () => {
    await openFullProject();
    await click(page(), '[role="treeitem"]', "Clients");
    await click(page(), '[aria-label="Actions du test Clients"][aria-haspopup="menu"]');
    await click(page(), '[role="menuitem"]', "Voir en schéma");
    expect(
      page()
        .findAll(".node")
        .map((node) => stepTitle(node.element)),
    ).toEqual(["Étape 1 : Créer", "Étape 2 : Lister"]);
    expect(faults()).toEqual(NONE);
  });

  it("un run et ses assertions en échec", async () => {
    await openFullProject((c) => {
      const listed = c.workbench.requests.get("Clients/lister.yml");
      if (listed)
        listed.assertions = [
          {
            id: "code",
            target: "status",
            operator: "equals",
            value: 201,
            enabled: true,
            origin: "manual",
          },
        ];
    });
    await runWholeProject();
    expect(faults()).toEqual(NONE);
  });

  it("une étape se lit par son numéro, son nom, puis son résultat et ce qu'elle fait", async () => {
    await openFullProject();
    await click(page(), '[role="treeitem"]', "Clients");
    await click(page(), ".test button", "Exécuter");
    const row = page().get(".step__row");
    expect(row.attributes("aria-label")).toBeUndefined();
    expect(row.text().replace(/\s+/g, " ")).toMatch(/^Étape 1 : Créer ✓ 200, réussie POST \//);
  });

  it("les outils d'une ligne de l'arbre et la croix d'un onglet sont à la souris", async () => {
    await openFullProject();
    await click(page(), '[role="treeitem"]', "Santé");
    const tools = page().findAll(".tree .row__tool, .tree .row__more, .zone__close");
    expect(tools.length).toBeGreaterThan(3);
    for (const tool of tools) {
      expect([tool.attributes("aria-hidden"), tool.attributes("tabindex")]).toEqual(["true", "-1"]);
    }
    // Au clavier, la ligne a son menu, qui porte les mêmes commandes.
    const row = page().get('[role="treeitem"][data-path="sante.yml"]');
    expect(row.attributes("aria-haspopup")).toBe("menu");
    await row.trigger("keydown", { key: "F10", shiftKey: true });
    await flushPromises();
    expect(page().findAll('[role="menu"][aria-label="Actions pour Santé"]')).toHaveLength(1);
  });
});

describe("zones et titres des fenêtres (MB14)", () => {
  it("la séparation est dans la barre latérale, dont elle règle la largeur", async () => {
    await openFullProject();
    const side = page().get('aside[aria-label="Barre latérale"]');
    expect(side.find(".switcher__trigger").exists()).toBe(true);
    expect(
      side.find('[role="separator"][aria-label="Largeur de la barre latérale"]').exists(),
    ).toBe(true);
    expect(page().findAll("aside")).toHaveLength(1);
  });

  it("les éléments sélectionnés ont leur zone", async () => {
    await openFullProject();
    await page().get('[role="treeitem"][data-path="Clients"]').trigger("click", { ctrlKey: true });
    await flushPromises();
    expect(page().get('section[aria-label="Éléments sélectionnés"]').text()).toContain(
      "1 sélectionné",
    );
    expect(faults()).toEqual(NONE);
  });

  it("une fenêtre de contenu et la barre latérale détachée ont un titre et une zone principale", async () => {
    const core = installFakeCore(boutiqueSnapshot());
    const window = newWindow("content", [tab({ kind: "home", projectId: BOUTIQUE_TESTS })]);
    core.windows.windows.push(window);
    core.windows.label = window.label;
    app = await mountApp();
    expect(
      page()
        .findAll("h1")
        .map((h) => h.text()),
    ).toEqual(["boutique-tests"]);
    expect(page().findAll("main")).toHaveLength(1);
    page().unmount();

    const other = installFakeCore(boutiqueSnapshot());
    const sidebar = newWindow("sidebar", []);
    other.windows.windows.push(sidebar);
    other.windows.label = sidebar.label;
    app = await mountApp();
    expect(
      page()
        .findAll("h1")
        .map((h) => h.text()),
    ).toEqual(["Barre latérale"]);
    expect(page().get("main").find(".project__main").exists()).toBe(true);
  });

  it("le squelette du démarrage aussi", async () => {
    const core = installFakeCore(boutiqueSnapshot());
    core.startup.slow = true;
    app = await mountApp();
    expect(page().get("main[aria-busy='true'] h1").text()).toBe("Arnod");
  });
});
