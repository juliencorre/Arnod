/**
 * Alignement sur la maquette, lot E (docs/plan-alignement-maquette.md, T12 à T14) : dossiers.
 * Chaque test est la preuve d'un écart `aligner: code` de docs/maquette-etat.yml.
 */
import { clearMocks } from "@tauri-apps/api/mocks";
import { flushPromises } from "@vue/test-utils";
import { afterEach, describe, expect, it } from "vitest";

import { rawSource } from "./css";
import type { FakeCore } from "./fakeCore";
import { newRequest } from "./fakeWorkbench";
import type { AppWrapper } from "./mountApp";
import { click, openProject } from "./workbench/helpers";

let app: AppWrapper | undefined;

afterEach(() => {
  app?.unmount();
  app = undefined;
  clearMocks();
  document.body.innerHTML = "";
});

/** « commandes » : un dossier qui range le test « v2 » (deux étapes) et une requête libre. */
async function openShop(): Promise<{ app: AppWrapper; core: FakeCore }> {
  return openProject((c) => {
    const wb = c.workbench;
    wb.folders.add("commandes");
    wb.folders.add("commandes/v2");
    wb.requests.set("commandes/v2/creer.yml", newRequest("Créer", { method: "POST", seq: 1 }));
    wb.requests.set("commandes/v2/relire.yml", newRequest("Relire", { seq: 2 }));
    wb.requests.set("commandes/annuler.yml", newRequest("Annuler", { method: "DELETE" }));
  });
}

/** Entrées d'un menu : libellé et raccourci, séparés d'une espace. */
function entries(menu: ReturnType<AppWrapper["get"]>): string[] {
  const top = menu
    .findAll('[role="menuitem"]')
    .filter((item) => item.element.closest(".menu__list--sub") === null);
  return top.map((item) => {
    const label = item.get(".menu__label").text();
    const shortcut = item.find(".menu__shortcut");
    return shortcut.exists() ? `${label} ${shortcut.text()}` : label;
  });
}

function folderRow(wrapper: AppWrapper, path: string) {
  const item = wrapper.get(`[role="treeitem"][data-path="${path}"]`);
  const row = item.element.closest(".row");
  if (!row) throw new Error(`ligne ${path} introuvable`);
  return wrapper.findAll(".row").find((r) => r.element === row) ?? wrapper.get(".row");
}

describe("menu d'un dossier et outils au survol (AM36, AM39 ; 4.1-a, 5.2-d)", () => {
  it("en-tête, entrées et raccourcis de la maquette", async () => {
    ({ app } = await openShop());
    await folderRow(app, "commandes").get(".row__more").trigger("click");
    await flushPromises();
    const menu = app.get('[role="menu"][aria-label="Actions pour commandes"]');
    // Étude des parcours (X7, T14) : sept entrées, ▶ sur la ligne exécute le dossier ; plus
    // « Copier ou déplacer vers… », équivalent au clavier du glisser entre projets (écart 4.1-a).
    expect(entries(menu)).toEqual([
      "Nouveau",
      "Dupliquer un test…",
      "Renommer F2",
      "Déplacer vers…",
      "Copier ou déplacer vers…",
      "Créer un template…",
      "Copier la commande",
      "Supprimer",
    ]);
    // « Nouveau ▸ » porte le titre « Dans le dossier « … » » et les raccourcis.
    await menu.get('[role="menuitem"]').trigger("keydown", { key: "ArrowRight" });
    await flushPromises();
    const sub = app.get(".menu__list--sub");
    expect(sub.get(".menu__heading").text()).toBe("Dans le dossier « commandes »");
    expect(
      sub.findAll('[role="menuitem"]').map((item) => {
        const shortcut = item.find(".menu__shortcut");
        const label = item.get(".menu__label").text();
        return shortcut.exists() ? `${label} ${shortcut.text()}` : label;
      }),
    ).toEqual(["Nouveau test Ctrl+N", "Requête libre", "Nouveau dossier Ctrl+Maj+N"]);
  });

  it("« Dupliquer un test… » copie le test choisi ; « Déplacer vers… » ouvre le choix du dossier", async () => {
    let core;
    ({ app, core } = await openShop());
    await folderRow(app, "commandes").get(".row__more").trigger("click");
    await flushPromises();
    await click(app, '[role="menuitem"]', "Dupliquer un test…");
    await click(app, '.menu__list--sub [role="menuitem"]', "v2");
    expect(core.calls.find((c) => c.cmd === "tree_batch")?.args).toMatchObject({
      paths: ["commandes/v2"],
      action: { kind: "duplicate" },
    });
    await folderRow(app, "commandes").get(".row__more").trigger("click");
    await flushPromises();
    await click(app, '[role="menuitem"]', "Déplacer vers…");
    expect(app.find("dialog[open]").text()).toContain("Déplacer");
  });

  it("Ctrl+N et Ctrl+Maj+N sur un dossier créent dedans", async () => {
    let core;
    ({ app, core } = await openShop());
    const item = app.get('[role="treeitem"][data-path="commandes"]');
    (item.element as HTMLElement).focus();
    await item.trigger("keydown", { key: "n", code: "KeyN", ctrlKey: true });
    await flushPromises();
    expect(core.calls.find((c) => c.cmd === "tree_create_test")?.args).toMatchObject({
      parent: "commandes",
    });
    // X6 : le test se nomme sur place ; Échap garde le nom proposé.
    await app.get(".row__input").trigger("keydown", { key: "Escape" });
    await flushPromises();
    await app
      .get('[role="treeitem"][data-path="commandes"]')
      .trigger("keydown", { key: "N", code: "KeyN", ctrlKey: true, shiftKey: true });
    await flushPromises();
    expect(core.calls.find((c) => c.cmd === "tree_create_folder")?.args).toMatchObject({
      parent: "commandes",
      name: null,
    });
    expect(app.find("dialog[open]").exists()).toBe(false);
    expect(document.activeElement).toBe(app.get(".row__input").element);
    expect(app.get(".row__input").attributes("aria-label")).toBe("Nom du nouveau dossier");
  });

  it("▶ au survol lance le run du dossier ; « + » propose test, requête et dossier", async () => {
    let core;
    ({ app, core } = await openShop());
    const row = folderRow(app, "commandes");
    await row.get('[aria-label="Exécuter les tests de commandes"]').trigger("click");
    await flushPromises();
    expect(core.calls.find((c) => c.cmd === "run_start")?.args).toMatchObject({
      folder: "commandes",
    });
    await folderRow(app, "commandes").get('[aria-label="Ajouter dans commandes"]').trigger("click");
    await flushPromises();
    expect(entries(app.get('[role="menu"][aria-label="Ajouter dans commandes"]'))).toEqual([
      "Nouveau test Ctrl+N",
      "Requête libre",
      "Nouveau dossier Ctrl+Maj+N",
    ]);
    // X7 : un test a son ▶, pas de « + » (on y ajoute une étape).
    expect(
      folderRow(app, "commandes/v2")
        .findAll(".row__tool")
        .map((tool) => tool.attributes("aria-label")),
    ).toEqual(["Exécuter le test v2"]);
  });
});

describe("vue d'un dossier (AM37, 4.1-a bis)", () => {
  async function openView(): Promise<FakeCore> {
    const opened = await openShop();
    app = opened.app;
    await click(app, '[role="treeitem"][data-path="commandes"]');
    return opened.core;
  }

  it("un clic sur un dossier ouvre sa vue en aperçu ; le chevron plie", async () => {
    const core = await openView();
    expect(core.calls.filter((c) => c.cmd === "layout_open_selection").at(-1)?.args).toEqual({
      content: { kind: "folder", projectId: "p-boutique-tests", path: "commandes" },
      preview: true,
    });
    if (!app) throw new Error("application absente");
    // Étude des parcours (T5) : un fil court, le titre modifiable, ce que range le dossier.
    expect(app.get(".folder .page-bar__crumbs").text()).toBe("boutique-tests ›");
    expect((app.get(".folder .page-bar__title input").element as HTMLInputElement).value).toBe(
      "commandes",
    );
    expect(app.get(".folder__summary").text()).toBe("1 test · 1 requête libre");
    const rows = app
      .findAll(".folder__row")
      .map((row) =>
        [
          ".folder__num",
          "td:nth-child(3)",
          ".folder__name",
          ".folder__contents",
          ".folder__result",
        ].map((cell) => row.get(cell).text()),
      );
    expect(rows).toEqual([
      ["1", "test", "v2", "2 étapes", "—"],
      ["2", "DELETE", "Annuler", "—", "—"],
    ]);
    await folderRow(app, "commandes").get(".row__chevron").trigger("click");
    await flushPromises();
    expect(core.workbench.collapsed).toContain("commandes");
  });

  it("à l'étroit, ce que contient un test passe à côté de son nom : la colonne laisse sa place", async () => {
    await openView();
    if (!app) throw new Error("application absente");
    // Une requête ne contient rien : seul le test le répète à côté de son nom.
    const beside = app.findAll(".folder__row").map((row) => {
      const text = row.find(".folder__cell .folder__inside");
      return text.exists() ? text.text() : null;
    });
    expect(beside).toEqual(["2 étapes", null]);
    // Jamais les deux à la fois : la colonne en large, le texte à côté du nom à l'étroit.
    const css = rawSource("src/components/zones/FolderTab.vue").split(
      "@container (max-width: 28rem)",
    );
    expect(css).toHaveLength(2);
    expect(css[0]).toMatch(/\.folder__inside \{\s*display: none;/);
    expect(css[1]).toMatch(
      /^ \{\s*\.folder__contents \{\s*display: none;\s*\}\s*\.folder__inside \{\s*display: inline;/,
    );
  });

  it("« Nouveau sous-dossier » et « + Test » nomment sur place, « ▶ Exécuter le dossier » lance le run", async () => {
    const core = await openView();
    if (!app) throw new Error("application absente");
    await click(app, '.folder [aria-label="Actions du dossier commandes"]');
    await click(app, '[role="menuitem"]', "Nouveau sous-dossier");
    const field = app.get(".folder__create input");
    expect(document.activeElement).toBe(field.element);
    await field.setValue("erreurs");
    await app.get(".folder__create").trigger("submit");
    await flushPromises();
    expect(core.calls.find((c) => c.cmd === "tree_create_folder")?.args).toMatchObject({
      parent: "commandes",
      name: "erreurs",
    });
    await click(app, ".folder button", "▶ Exécuter le dossier");
    expect(core.calls.find((c) => c.cmd === "run_start")?.args).toMatchObject({
      folder: "commandes",
    });
    await click(app, ".zone__tab-button", "commandes");
    await click(app, ".folder button", "+ Test");
    await app.get(".folder__create input").setValue("Relancer");
    await app.get(".folder__create").trigger("submit");
    await flushPromises();
    // Le test est créé avec son nom ; son étape 1 s'ouvre, comme depuis la barre latérale.
    expect(core.calls.find((c) => c.cmd === "tree_create_test")?.args).toMatchObject({
      parent: "commandes",
      name: "Relancer",
    });
    expect(core.workbench.folders.has("commandes/Relancer")).toBe(true);
  });
});

describe("réordonner et ranger dans la vue d'un dossier (AM38, 4.1-a ter)", () => {
  async function openView(withFolder = false): Promise<FakeCore> {
    const opened = await openProject((c) => {
      const wb = c.workbench;
      wb.folders.add("commandes");
      wb.folders.add("commandes/v2");
      wb.requests.set("commandes/v2/creer.yml", newRequest("Créer", { method: "POST", seq: 1 }));
      wb.requests.set("commandes/annuler.yml", newRequest("Annuler", { method: "DELETE" }));
      if (withFolder) wb.folders.add("commandes/erreurs");
    });
    app = opened.app;
    await click(app, '[role="treeitem"][data-path="commandes"]');
    return opened.core;
  }

  const names = (): string[] =>
    app?.findAll(".folder__row .folder__name").map((n) => n.text()) ?? [];

  it("↑ sur la poignée fait monter la ligne ; le rang est écrit par le cœur", async () => {
    const core = await openView();
    expect(names()).toEqual(["v2", "Annuler"]);
    const handle = app?.get('.folder__handle[data-path="commandes/annuler.yml"]');
    (handle?.element as HTMLElement).focus();
    await handle?.trigger("keydown", { key: "ArrowUp" });
    await flushPromises();
    expect(core.calls.find((c) => c.cmd === "tree_reorder")?.args).toEqual({
      project: "p-boutique-tests",
      folder: "commandes",
      order: ["commandes/annuler.yml", "commandes/v2"],
    });
    expect(names()).toEqual(["Annuler", "v2"]);
    // Le focus reste sur la poignée de la ligne déplacée.
    expect((document.activeElement as HTMLElement | null)?.dataset.path).toBe(
      "commandes/annuler.yml",
    );
  });

  it("déposer une ligne sur un sous-dossier l'y range", async () => {
    const core = await openView(true);
    const handle = app?.get('.folder__handle[data-path="commandes/annuler.yml"]');
    await handle?.trigger("dragstart");
    const target = app
      ?.findAll(".folder__row")
      .find((row) => row.find(".folder__name").text() === "erreurs");
    await target?.trigger("dragover");
    expect(target?.classes()).toContain("folder__row--into");
    await target?.trigger("drop");
    await flushPromises();
    expect(core.calls.find((c) => c.cmd === "tree_move")?.args).toMatchObject({
      path: "commandes/annuler.yml",
      targetFolder: "commandes/erreurs",
    });
  });
});
