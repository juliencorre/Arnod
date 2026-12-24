/**
 * Étude des parcours, lot T1 (docs/etude-parcours-utilisateurs.md : X6, X7, X8, T1, T4, T5, T8,
 * T9, T12, T14) : arborescence et vue des dossiers, écrans 4.1-a, 4.1-a bis, 4.1-a quater, 4.1-b,
 * 4.7-c et 5.2-d. Chaque test est la preuve d'un écart `aligner: code` de docs/maquette-etat.yml.
 */
import { clearMocks } from "@tauri-apps/api/mocks";
import { flushPromises } from "@vue/test-utils";
import { afterEach, describe, expect, it } from "vitest";

import { EVENTS } from "@/lib/ipc";

import type { FakeCore } from "./fakeCore";
import { newRequest } from "./fakeWorkbench";
import { BOUTIQUE_TESTS } from "./fixtures";
import type { AppWrapper } from "./mountApp";
import { click, openProject } from "./workbench/helpers";

let app: AppWrapper | undefined;

afterEach(() => {
  app?.unmount();
  app = undefined;
  clearMocks();
  document.body.innerHTML = "";
});

function page(): AppWrapper {
  if (!app) throw new Error("application non montée");
  return app;
}

/**
 * « commandes » (dossier ordinaire) : la requête libre « Annuler », le test « v2 » (deux étapes)
 * et le sous-dossier « archives » ; à la racine, le test « Clients » et « Santé » (helpers).
 */
async function openShop(setup?: (core: FakeCore) => void): Promise<FakeCore> {
  let core: FakeCore;
  ({ app, core } = await openProject((c) => {
    const wb = c.workbench;
    wb.folders.add("commandes");
    wb.folders.add("commandes/v2");
    wb.folders.add("commandes/archives");
    wb.requests.set("commandes/v2/creer.yml", newRequest("Créer", { method: "POST", seq: 1 }));
    wb.requests.set("commandes/v2/relire.yml", newRequest("Relire", { seq: 2 }));
    wb.requests.set("commandes/annuler.yml", newRequest("Annuler", { method: "DELETE" }));
    wb.requests.set("commandes/archives/vieux.yml", newRequest("Vieux"));
    setup?.(c);
  }));
  return core;
}

/** Template « Paiement » du projet (4.8-c), pour « Depuis un template ▸ ». */
function withTemplate(core: FakeCore): void {
  core.workbench.templates.push({
    path: "templates/Paiement",
    name: "Paiement",
    kind: "test",
    category: "",
    params: 0,
    folders: 0,
    tests: 1,
    assertions: 0,
    parameters: [],
    content: [],
    uses: [],
  });
}

function row(path: string) {
  const item = page().get(`[role="treeitem"][data-path="${path}"]`);
  const found = page()
    .findAll(".row")
    .find((r) => r.element === item.element.closest(".row"));
  if (!found) throw new Error(`ligne ${path} introuvable`);
  return found;
}

/** Libellés d'une liste d'entrées de menu (`[role^="menuitem"]`). */
function labels(selector: string): string[] {
  return page()
    .findAll(`${selector} > [role^="menuitem"], ${selector} > template > [role^="menuitem"]`)
    .map((item) => item.get(".menu__label").text());
}

function lastOpened(core: FakeCore): unknown {
  return core.calls.filter((c) => c.cmd === "layout_open_selection").at(-1)?.args;
}

describe("▶ sur la ligne d'un test (X7, 1.2-a, 5.2-d)", () => {
  it("lance le run du test, comme sur un dossier", async () => {
    const core = await openShop();
    await row("Clients").get('[aria-label="Exécuter le test Clients"]').trigger("click");
    await flushPromises();
    expect(core.calls.find((c) => c.cmd === "run_start")?.args).toMatchObject({
      folder: "Clients",
    });
    // Visible au survol, au focus et sur la ligne active, comme ⋯ (même règle CSS).
    expect(row("Clients").find(".row__tool").classes()).toContain("row__tool");
  });
});

describe("créer d'abord, nommer sur place (X6, T1, T4 ; 4.1-b)", () => {
  it("Entrée renomme le test créé et ouvre son étape 1, le curseur dans l'adresse", async () => {
    const core = await openShop();
    await click(page(), '[aria-label="Ajouter dans commandes"]');
    await click(page(), '[role="menuitem"]', "Nouveau test");
    expect(core.calls.find((c) => c.cmd === "tree_create_test")?.args).toMatchObject({
      parent: "commandes",
      name: null,
    });
    // Rien ne s'ouvre avant le nom ; la ligne est en saisie, nom proposé sélectionné.
    expect(lastOpened(core)).toBeUndefined();
    const field = page().get<HTMLInputElement>(".row__input");
    expect(field.element.closest('[role="treeitem"]')?.getAttribute("data-path")).toBe(
      "commandes/Nouveau test",
    );
    expect(document.activeElement).toBe(field.element);
    expect([field.element.selectionStart, field.element.selectionEnd]).toEqual([0, 12]);
    expect(field.attributes("aria-describedby")).toBe(page().get(".row__naming").attributes("id"));
    await field.setValue("Créer puis lire");
    await field.trigger("keydown", { key: "Enter" });
    await flushPromises();
    expect(core.calls.find((c) => c.cmd === "tree_rename")?.args).toMatchObject({
      path: "commandes/Nouveau test",
      name: "Créer puis lire",
    });
    expect(lastOpened(core)).toMatchObject({
      content: { kind: "test", path: "commandes/Créer puis lire" },
      step: { kind: "request", path: "commandes/Créer puis lire/etape-1.yml" },
    });
    expect(document.activeElement).toBe(page().get(".editor__url").element);
  });

  it("Échap garde le nom proposé, n'ouvre rien et rend le focus à la ligne", async () => {
    const core = await openShop();
    await click(page(), '[aria-label="Ajouter dans commandes"]');
    await click(page(), '[role="menuitem"]', "Nouveau dossier");
    expect(core.calls.find((c) => c.cmd === "tree_create_folder")?.args).toMatchObject({
      parent: "commandes",
      name: null,
    });
    await page().get(".row__input").setValue("Autre");
    await page().get(".row__input").trigger("keydown", { key: "Escape" });
    await flushPromises();
    expect(core.calls.some((c) => c.cmd === "tree_rename")).toBe(false);
    expect(core.workbench.folders.has("commandes/Nouveau dossier")).toBe(true);
    expect(lastOpened(core)).toBeUndefined();
    expect((document.activeElement as HTMLElement | null)?.dataset.path).toBe(
      "commandes/Nouveau dossier",
    );
  });

  it("un dossier nommé par Entrée s'ouvre dans sa vue ; quitter le champ valide sans ouvrir", async () => {
    const core = await openShop();
    await click(page(), '[aria-label="Ajouter dans commandes"]');
    await click(page(), '[role="menuitem"]', "Nouveau dossier");
    await page().get(".row__input").setValue("Paiements");
    await page().get(".row__input").trigger("keydown", { key: "Enter" });
    await flushPromises();
    expect(lastOpened(core)).toMatchObject({
      content: { kind: "folder", path: "commandes/Paiements" },
    });

    await click(page(), '[aria-label="Ajouter dans commandes"]');
    await click(page(), '[role="menuitem"]', "Requête libre");
    const opened = core.calls.filter((c) => c.cmd === "layout_open_selection").length;
    await page().get(".row__input").setValue("Rembourser");
    await page().get(".row__input").trigger("blur");
    await flushPromises();
    expect(core.calls.filter((c) => c.cmd === "tree_rename").at(-1)?.args).toMatchObject({
      name: "Rembourser",
    });
    expect(core.calls.filter((c) => c.cmd === "layout_open_selection")).toHaveLength(opened);
    expect(page().find(".row__input").exists()).toBe(false);
  });

  it("Ctrl+N crée dans le dossier de l'onglet actif ; sur une étape, il ajoute une étape (T1)", async () => {
    const core = await openShop();
    await click(page(), '[role="treeitem"]', "Annuler");
    (document.activeElement as HTMLElement | null)?.blur();
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "n", code: "KeyN", ctrlKey: true }));
    await flushPromises();
    expect(core.calls.find((c) => c.cmd === "tree_create_test")?.args).toMatchObject({
      parent: "commandes",
    });
    await page().get(".row__input").trigger("keydown", { key: "Escape" });
    await flushPromises();

    // La ligne focalisée l'emporte : une étape du test « Clients » ajoute une étape.
    const step = page().get('[role="treeitem"][data-path="Clients/lister.yml"]');
    (step.element as HTMLElement).focus();
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "n", code: "KeyN", ctrlKey: true }));
    await flushPromises();
    expect(core.calls.find((c) => c.cmd === "tree_add_step")?.args).toMatchObject({
      test: "Clients",
    });

    // Ctrl+Maj+N sur une étape : le dossier va à côté du test, jamais dedans.
    (
      page().get('[role="treeitem"][data-path="Clients/lister.yml"]').element as HTMLElement
    ).focus();
    window.dispatchEvent(
      new KeyboardEvent("keydown", { key: "N", code: "KeyN", ctrlKey: true, shiftKey: true }),
    );
    await flushPromises();
    expect(core.calls.find((c) => c.cmd === "tree_create_folder")?.args).toMatchObject({
      parent: "",
    });
  });

  it("Ctrl+N sur la ligne d'un test ajoute une étape", async () => {
    const core = await openShop();
    const test = page().get('[role="treeitem"][data-path="commandes/v2"]');
    (test.element as HTMLElement).focus();
    await test.trigger("keydown", { key: "n", code: "KeyN", ctrlKey: true });
    await flushPromises();
    expect(core.calls.find((c) => c.cmd === "tree_add_step")?.args).toMatchObject({
      test: "commandes/v2",
    });
    expect(core.calls.some((c) => c.cmd === "tree_create_test")).toBe(false);
  });
});

describe("menu ⋯ d'un dossier (4.1-a, T14)", () => {
  it("« Nouveau ▸ Depuis un template ▸ » crée une utilisation, nommée sur place", async () => {
    const core = await openShop(withTemplate);
    await row("commandes").get(".row__more").trigger("click");
    await flushPromises();
    await page().get('[role="menuitem"]').trigger("keydown", { key: "ArrowRight" });
    await flushPromises();
    expect(labels(".menu__list--sub")).toEqual([
      "Nouveau test",
      "Requête libre",
      "Nouveau dossier",
      "Depuis un template",
    ]);
    await page().get('.menu__list--sub [data-level="1"][data-index="3"]').trigger("mouseenter");
    await flushPromises();
    await click(page(), '.menu__list--deep [role="menuitem"]', "Paiement");
    expect(core.calls.find((c) => c.cmd === "template_use")?.args).toMatchObject({
      template: "templates/Paiement",
      folder: "commandes",
      name: null,
    });
    expect(page().get(".row__input").attributes("aria-label")).toBe(
      "Nom de l'utilisation du template",
    );
    expect((page().get(".row__input").element as HTMLInputElement).value).toBe("Paiement");
  });

  it("« Depuis un template » est masqué tant que le projet n'a pas de template", async () => {
    await openShop();
    await click(page(), '[aria-label="Ajouter dans commandes"]');
    expect(page().text()).not.toContain("Depuis un template");
  });

  it("« Créer un template… » ouvre la fenêtre de création pour ce dossier", async () => {
    const core = await openShop();
    await row("commandes").get(".row__more").trigger("click");
    await flushPromises();
    await click(page(), '[role="menuitem"]', "Créer un template…");
    expect(page().get("dialog[open]").text()).toContain(
      "À partir de commandes : 2 tests · 1 requête libre.",
    );
    expect(core.calls.find((c) => c.cmd === "template_candidates")?.args).toMatchObject({
      folder: "commandes",
    });
  });
});

describe("sélection multiple (T8, 4.1-a quater)", () => {
  it("le premier Ctrl+clic ne prend que l'élément cliqué, pas celui de l'onglet actif", async () => {
    await openShop();
    await click(page(), '[role="treeitem"]', "Santé");
    await page().get('[role="treeitem"][data-path="commandes/annuler.yml"]').trigger("click", {
      ctrlKey: true,
    });
    expect(
      page()
        .findAll(".row--picked .row__name")
        .map((n) => n.text()),
    ).toEqual(["Annuler"]);
    expect(page().get(".selection__count").text()).toBe("1 sélectionné");
  });

  it("dans la vue d'un dossier, Ctrl+clic, Maj+clic et Ctrl+Espace alimentent la même barre", async () => {
    await openShop();
    await click(page(), '[role="treeitem"][data-path="commandes"]');
    const names = (): string[] =>
      page()
        .findAll(".folder__row--picked .folder__name")
        .map((n) => n.text());
    const name = (text: string) => {
      const found = page()
        .findAll(".folder__name")
        .find((n) => n.text() === text);
      if (!found) throw new Error(`ligne ${text} introuvable`);
      return found;
    };
    await name("archives").trigger("click", { ctrlKey: true });
    await flushPromises();
    expect(names()).toEqual(["archives"]);
    // La même sélection que l'arborescence.
    expect(
      page()
        .findAll(".row--picked .row__name")
        .map((n) => n.text()),
    ).toEqual(["archives"]);
    await name("Annuler").trigger("click", { shiftKey: true });
    await flushPromises();
    expect(names()).toEqual(["archives", "v2", "Annuler"]);
    expect(page().get(".selection__count").text()).toBe("3 sélectionnés");
    await name("v2").trigger("keydown", { key: " ", ctrlKey: true });
    await flushPromises();
    expect(names()).toEqual(["archives", "Annuler"]);
    // Un clic simple sur un nom l'ouvre et vide la sélection.
    await name("Annuler").trigger("click");
    await flushPromises();
    expect(names()).toEqual([]);
    expect(page().find(".selection").exists()).toBe(false);
  });
});

describe("en-tête commun d'une vue de dossier (4.1-a bis, 4.7-c, 5.2-d ; T5, T9, X8)", () => {
  async function openView(setup?: (core: FakeCore) => void): Promise<FakeCore> {
    const core = await openShop(setup);
    await click(page(), '[role="treeitem"][data-path="commandes"]');
    return core;
  }

  it("provenance, titre modifiable, dernière exécution, « ⋯ », puis « ▶ Exécuter le dossier » au bord", async () => {
    const core = await openView((c) => {
      c.workbench.statuses["commandes/annuler.yml"] = {
        passed: false,
        at: Date.now() - 5 * 60_000,
      };
    });
    const bar = page().get(".folder .page-bar");
    // Un seul bouton plein, au bord ; la barre latérale montre déjà l'environnement.
    expect(bar.findAll(".button--primary").map((b) => b.text())).toEqual(["▶ Exécuter le dossier"]);
    expect(bar.findAll("button").at(-1)?.text()).toBe("▶ Exécuter le dossier");
    expect(bar.find(".chip").exists()).toBe(false);
    expect(bar.get(".folder__last").text()).toMatch(
      /^✕ 0\/1En échec, 0 réussie sur 1 exécutée \(\d+ requêtes\) il y a 5 min$/,
    );
    expect(bar.get(".folder__summary").text()).toBe("2 tests · 1 requête libre");
    // Tout ce qui sert moins souvent est dans le « ⋯ », sous son nom.
    await click(page(), '.folder [aria-label="Actions du dossier commandes"]');
    expect(labels('[role="menu"][aria-label="Actions du dossier commandes"]')).toEqual([
      "Nouveau sous-dossier",
      "Étiquettes…",
      "Créer un template de ce dossier",
      "Copier la commande",
    ]);

    // Le titre se valide par Entrée, par la même commande que « Renommer ».
    const title = page().get<HTMLInputElement>(".folder .page-bar__title input");
    expect(title.attributes("aria-label")).toBe("Nom du dossier");
    await title.setValue("ventes");
    await title.trigger("keydown", { key: "Enter" });
    await title.trigger("blur");
    await flushPromises();
    expect(core.calls.find((c) => c.cmd === "tree_rename")?.args).toMatchObject({
      path: "commandes",
      name: "ventes",
    });
  });

  it("un titre refusé par le cœur revient au nom du dossier, la notification dit pourquoi", async () => {
    await openView((c) => c.workbench.folders.add("Clients/autre"));
    const title = page().get<HTMLInputElement>(".folder .page-bar__title input");
    await title.setValue("Clients");
    await title.trigger("blur");
    await flushPromises();
    expect(page().get(".toast").text()).toContain("existe déjà");
    expect(title.element.value).toBe("commandes");
  });

  it("onglets Contenu, Propriétés, Avant / Après et Qualité, au clavier", async () => {
    await openView();
    const tabs = page().findAll('[role="tablist"][aria-label="Vue du dossier"] [role="tab"]');
    expect(tabs.map((t) => t.text())).toEqual([
      "Contenu",
      "Propriétés",
      "Avant / Après",
      "Qualité",
    ]);
    expect(tabs.map((t) => t.attributes("tabindex"))).toEqual(["0", "-1", "-1", "-1"]);
    (tabs[0]?.element as HTMLElement).focus();
    await tabs[0]?.trigger("keydown", { key: "ArrowLeft" });
    await flushPromises();
    expect(document.activeElement?.textContent).toContain("Qualité");
    // Aucune étiquette dans le dossier : rien à filtrer.
    expect(page().find(".folder__filter-button").exists()).toBe(false);
    // Plus de rangées « Étiquettes du dossier » et « Filtrer par étiquettes », ni de note.
    expect(page().get(".folder").text()).not.toContain("Filtrer par étiquettes");
    expect(page().get(".folder").text()).not.toContain("L'ordre de la liste est l'ordre");
  });
});

describe("Avant / Après dans son onglet (4.7-c, T12)", () => {
  async function openHooks(setup?: (core: FakeCore) => void): Promise<FakeCore> {
    const core = await openShop(setup);
    await click(page(), '[role="treeitem"][data-path="commandes"]');
    await click(page(), ".folder__view", "Avant / Après");
    return core;
  }

  it("seules les phases utilisées, les tests entre elles, un bouton par phase vide", async () => {
    await openHooks((c) => {
      c.workbench.hooks.set("commandes", {
        beforeAll: [{ id: "h1", name: "", kind: "variable", variable: "jeton", value: "abc" }],
        beforeEach: [],
        afterEach: [],
        afterAll: [{ id: "h2", name: "", kind: "script", code: "" }],
      });
    });
    expect(
      page()
        .findAll(".hooks__phase .hooks__title b")
        .map((b) => b.text()),
    ).toEqual(["Avant le dossier", "Après le dossier"]);
    expect(page().get(".hooks__between").text()).toBe(
      "puis 2 tests et 1 requête libre de commandes",
    );
    expect(
      page()
        .findAll(".hooks__new")
        .map((b) => b.text()),
    ).toEqual(["+ Avant chaque test ▾", "+ Après chaque test ▾"]);
  });

  /** L'étape « Variable » d'un « Avant le dossier », ouverte et encore vide. */
  async function openVariable(): Promise<FakeCore> {
    const core = await openHooks((c) => {
      c.workbench.hooks.set("commandes", {
        beforeAll: [{ id: "h1", name: "", kind: "variable", variable: "", value: "" }],
        beforeEach: [],
        afterEach: [],
        afterAll: [],
      });
    });
    await click(page(), ".hooks__name");
    return core;
  }
  const field = (label: string) =>
    page().get<HTMLInputElement>(`.hooks__edit input[aria-label="${label}"]`);

  it("deux champs remplis à la suite sont gardés tous les deux, même si le cœur tarde", async () => {
    const core = await openVariable();
    const release = core.holdNext("hooks_save");
    await field("Variable").setValue("jeton");
    await field("Valeur").setValue("abc");
    // L'écran montre ce qui est saisi, sans attendre l'écriture.
    expect(page().get(".hooks__content").text()).toBe("jeton = abc");
    release();
    await flushPromises();
    expect(core.workbench.hooks.get("commandes")?.beforeAll).toMatchObject([
      { variable: "jeton", value: "abc" },
    ]);
    expect(page().get(".hooks__content").text()).toBe("jeton = abc");
  });

  it("la réponse du cœur n'efface pas une frappe en cours dans le champ suivant", async () => {
    const core = await openVariable();
    const release = core.holdNext("hooks_save");
    await field("Variable").setValue("jeton");
    // Une frappe, sans quitter le champ : rien n'est encore à enregistrer.
    field("Valeur").element.value = "ab";
    await field("Valeur").trigger("input");
    release();
    await flushPromises();
    expect(core.workbench.hooks.get("commandes")?.beforeAll).toMatchObject([
      { variable: "jeton", value: "" },
    ]);
    expect(field("Valeur").element.value).toBe("ab");
    // Frappe effacée, champ quitté : une valeur écrite ailleurs y paraît.
    field("Valeur").element.value = "";
    await field("Valeur").trigger("input");
    await field("Valeur").trigger("blur");
    const [step] = core.workbench.hooks.get("commandes")?.beforeAll ?? [];
    if (step?.kind === "variable") step.value = "écrite ailleurs";
    await core.emit(EVENTS.project, {
      projectId: BOUTIQUE_TESTS,
      scope: "tree",
      path: null,
      origin: "autre",
      renamed: [],
      removed: [],
    });
    await flushPromises();
    expect(field("Valeur").element.value).toBe("écrite ailleurs");
  });

  it("une modification refusée le dit, et l'écran revient à ce qui est écrit", async () => {
    const core = await openVariable();
    core.failNext("hooks_save", { kind: "io", message: "Disque plein." });
    await field("Variable").setValue("jeton");
    await flushPromises();
    expect(page().get(".toast").text()).toContain("Disque plein.");
    expect(page().get(".hooks__content").text()).toBe("à nommer");
    expect(field("Variable").element.value).toBe("");
  });

  it("« + Étape » ne propose que les natures jouées avant ou après des tests", async () => {
    const core = await openHooks();
    expect(page().get(".hooks__none").text()).toBe(
      "Aucune étape avant ou après les tests de commandes.",
    );
    await click(page(), ".hooks__new", "+ Après chaque test");
    const menu = page().get('[role="menu"][aria-label="+ Après chaque test"]');
    expect(
      menu
        .findAll('[role="menuitem"]')
        .map((i) => [i.get(".menu__label").text(), i.get(".menu__detail").text()]),
    ).toEqual([
      ["Requête", "HTTP"],
      ["Test existant", "du projet"],
      ["Script", "JavaScript"],
      ["Variable", "nom = valeur"],
      ["Template", "à choisir"],
    ]);
    await click(page(), '[role="menuitem"]', "Template");
    expect(core.calls.find((c) => c.cmd === "hooks_add_step")?.args).toMatchObject({
      phase: "afterEach",
      kind: "template",
    });
  });

  it("une étape template choisit son template parmi ceux du projet", async () => {
    const core = await openHooks((c) => {
      withTemplate(c);
      c.workbench.hooks.set("commandes", {
        beforeAll: [],
        beforeEach: [{ id: "h1", name: "", kind: "template", template: "", values: {} }],
        afterEach: [],
        afterAll: [],
      });
    });
    await click(page(), ".hooks__name");
    const select = page().get<HTMLSelectElement>('.hooks__edit select[aria-label="Template"]');
    expect(select.findAll("option").map((o) => o.text())).toEqual([
      "Choisir un template…",
      "Paiement",
    ]);
    await select.setValue("templates/Paiement");
    await flushPromises();
    expect(core.calls.find((c) => c.cmd === "hooks_save")?.args).toMatchObject({
      hooks: { beforeEach: [{ id: "h1", template: "templates/Paiement" }] },
    });
  });
});
