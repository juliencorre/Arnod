import { flushPromises } from "@vue/test-utils";
import { afterEach, describe, expect, it } from "vitest";

import { cssValue } from "../css";
import type { AppWrapper } from "../mountApp";
import { click, openProject } from "./helpers";

/** Barre latérale du projet (docs/plan-barre-laterale-projet.md, B1 à B6). */
let app: AppWrapper | undefined;

afterEach(() => {
  app?.unmount();
  app = undefined;
});

const ADD = '[aria-label="Ajouter au projet boutique-tests"]';

function menuTexts(wrapper: AppWrapper, role = "menuitem"): string[] {
  return wrapper.findAll(`[role="${role}"]`).map((item) => item.text());
}

describe("barre latérale du projet", () => {
  it("une ligne par projet : chevron, nom en titre, puis + et ⋯ ; l'environnement dessous (1.2-h, O9)", async () => {
    ({ app } = await openProject());
    const row = app.findAll(".project__row")[0];
    // 1.2-h : chevron dessiné, pas de pastille-lettre devant le nom.
    expect(row?.find(".project__chevron svg").exists()).toBe(true);
    expect(row?.find(".project__initial").exists()).toBe(false);
    expect(row?.get(".project__main").text()).toBe("boutique-tests");
    const tools = row?.findAll(".project__tool").map((b) => b.attributes("aria-label"));
    // Pas de ▶ : un run du projet mêlerait contrats et tests (1.2-g, 1.2-h).
    expect(tools).toEqual([
      "Ajouter au projet boutique-tests",
      "Plus d'actions sur boutique-tests",
    ]);
    expect(row?.find('[aria-label^="Exécuter"]').exists()).toBe(false);
    // Ouvert : pas de pastille sur la ligne ; le sélecteur dessous, avec son ▾.
    expect(row?.find(".chip").exists()).toBe(false);
    const project = app.findAll(".project")[0];
    const chip = project?.get(".project__env .chip--block");
    expect(chip?.text()).toContain("Local");
    expect(chip?.find(".chip__caret").exists()).toBe(true);
    expect(project?.get(".project__env").element.previousElementSibling).toBeNull();
    // auth-sso, replié, garde son ⋯ (O9).
    const other = app.findAll(".project__row")[1];
    expect(other?.findAll(".project__tool").map((b) => b.attributes("aria-label"))).toEqual([
      "Plus d'actions sur auth-sso",
    ]);
    expect(app.findAll(".project")[1]?.find(".project__env").exists()).toBe(false);
  });

  it("1.2-h : un projet replié montre son environnement à droite de son nom, sans ▾", async () => {
    ({ app } = await openProject());
    await click(app, '[aria-label="Replier boutique-tests"]');
    const row = app.findAll(".project__row")[0];
    const chip = row?.get(".project__badge .chip--project");
    expect(chip?.text()).toBe("Local");
    expect(chip?.find(".chip__caret").exists()).toBe(false);
    expect(app.findAll(".project")[0]?.find(".project__env").exists()).toBe(false);
    const file = "src/components/workbench/EnvironmentChip.vue";
    expect(cssValue(file, ".chip--project", "font-size")).toBe("var(--text-caption)");
    expect(cssValue(file, ".chip--project", "color")).toBe("var(--color-muted)");
  });

  it("1.2-h : les sections dépliées s'ouvrent en bande, tête marquée et collée", async () => {
    ({ app } = await openProject());
    const tree = app.get(".tree");
    expect(tree.classes()).toContain("band--open");
    expect(tree.get(".section-head").classes()).toContain("section-head--open");
    expect(app.get(".contracts").classes()).not.toContain("band--open");
    const heading = "src/components/ui/SectionHeading.vue";
    expect(cssValue(heading, ".section-head--open", "position")).toBe("sticky");
    expect(cssValue(heading, ".section-head--open", "background-color")).toBe("var(--color-chip)");
    // La bande et sa tête débordent de 4 px de chaque côté des lignes.
    expect(cssValue(heading, ".section-head--open", "margin")).toBe("0 -0.25rem");
    const sidebar = "src/components/layout/AppSidebar.vue";
    expect(cssValue(sidebar, ".sidebar :deep(.band--open)", "background-color")).toBe(
      "var(--color-bg)",
    );
    expect(cssValue(sidebar, ".sidebar :deep(.band--open)", "margin")).toBe("0 -0.25rem");
  });

  it("1.2-h : en-tête d'une section : icône, nom, puis chevron ; replié, son nombre", async () => {
    ({ app } = await openProject());
    const head = app.get(".tree .section-head__toggle");
    const parts = [...head.element.children].map((child) => child.className);
    expect(parts[0]).toContain("section-head__lead");
    expect(parts[1]).toContain("section-head__title");
    expect(String(parts[2])).toContain("section-head__chevron");
    // Replié : le nombre au bord droit, le « + » seulement au survol ou au focus.
    const contracts = app.get(".contracts .section-head");
    expect(contracts.classes()).toContain("section-head--closed");
    const heading = "src/components/ui/SectionHeading.vue";
    expect(cssValue(heading, ".section-head--closed .section-head__actions", "display")).toBe(
      "none",
    );
    // Pas de libellé « Projets · N » visible : il reste pour les lecteurs d'écran.
    expect(app.get(".sidebar h2").classes()).toContain("visually-hidden");
  });

  it("⋯ d'un projet replié s'ouvre au clavier (O9)", async () => {
    ({ app } = await openProject());
    const more = app.get(`[aria-label="Plus d'actions sur auth-sso"]`);
    (more.element as HTMLElement).focus();
    await more.trigger("keydown", { key: "ArrowDown" });
    await flushPromises();
    const first = app.findAll('[role="menuitem"]')[0];
    expect(first?.text()).toBe("Ouvrir le projet");
    expect(document.activeElement).toBe(first?.element);
    await first?.trigger("keydown", { key: "Escape" });
    await flushPromises();
    expect(app.find('[role="menuitem"]').exists()).toBe(false);
    expect(document.activeElement).toBe(more.element);
  });

  it("le champ « Filtrer » n'est que sur le projet ouvert (O11)", async () => {
    ({ app } = await openProject());
    await click(app, '[aria-label="Déplier auth-sso"]');
    const [open, other] = app.findAll(".project");
    expect(open?.find(".tree-filter").exists()).toBe(true);
    expect(other?.find(".tree").exists()).toBe(true);
    expect(other?.find(".tree-filter").exists()).toBe(false);
  });

  it("le menu « + » se parcourt au clavier et crée une requête libre (B3, 1.2-a ter)", async () => {
    let core;
    ({ app, core } = await openProject());
    await app.get(ADD).trigger("keydown", { key: "ArrowDown" });
    await flushPromises();
    expect(menuTexts(app)).toEqual([
      "Nouveau testCtrl+N",
      "Requête libre",
      "Requête GraphQL",
      "Connexion WebSocket",
      "Requête SOAP",
      "Nouveau dossierCtrl+Maj+N",
      "Ajouter un contrat…",
      "Nouveau mock…",
      "Importer…",
      "Nouvel environnement…",
    ]);
    const first = app.findAll('[role="menuitem"]')[0];
    expect(document.activeElement).toBe(first?.element);
    await first?.trigger("keydown", { key: "ArrowDown" });
    await flushPromises();
    await app.findAll('[role="menuitem"]')[1]?.trigger("keydown", { key: "Enter" });
    await flushPromises();
    // X6 : la requête est créée, puis nommée sur place dans l'arbre (plus de fenêtre de nom).
    expect(core.calls.find((c) => c.cmd === "tree_create_request")?.args).toMatchObject({
      folder: "",
      name: null,
    });
    const field = app.get(".row__input");
    expect(document.activeElement).toBe(field.element);
    await field.setValue("Supprimer");
    await field.trigger("keydown", { key: "Enter" });
    await flushPromises();
    expect(core.calls.find((c) => c.cmd === "tree_rename")?.args).toMatchObject({
      name: "Supprimer",
    });
  });

  it("« Ajouter un contrat… » ouvre la fenêtre unique, « Importer… » l'import (S1, 1.2-a ter)", async () => {
    ({ app } = await openProject());
    await click(app, ADD);
    await click(app, '[role="menuitem"]', "Ajouter un contrat…");
    expect(app.get("dialog[open] h2").text()).toBe("Ajouter un contrat");
    expect(app.find("dialog[open] textarea").exists()).toBe(true);
    await app.get("dialog[open]").trigger("cancel");
    await flushPromises();

    await click(app, ADD);
    await click(app, '[role="menuitem"]', "Importer…");
    expect(app.get("dialog[open] h2").text()).toBe("Importer");
  });

  it("un projet vide propose « Nouveau test » à la place d'un texte d'aide (B4, 1.2-a ter)", async () => {
    let core;
    ({ app, core } = await openProject((core) => {
      core.workbench.folders.clear();
      core.workbench.requests.clear();
    }));
    // Sections vides repliées (1.2-d, lot D) ; dépliée, la ligne d'ajout (1.2-a ter).
    expect(app.find(".tree__ghost").exists()).toBe(false);
    await click(app, ".tree .section-head__toggle");
    const ghost = app.get(".tree__ghost");
    expect(ghost.text()).toBe("+ Nouveau test");
    // Rien à exécuter, et pas de ▶ sur la ligne du projet (1.2-g).
    expect(app.find('[aria-label^="Exécuter"]').exists()).toBe(false);
    await ghost.trigger("click");
    await flushPromises();
    expect(core.calls.some((c) => c.cmd === "tree_create_test")).toBe(true);
  });

  it("Ctrl+N crée un test et Ctrl+Maj+E ouvre les environnements du projet (B6, 1.2-a ter)", async () => {
    let core;
    ({ app, core } = await openProject());
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "n", ctrlKey: true }));
    await flushPromises();
    expect(core.calls.find((c) => c.cmd === "tree_create_test")?.args).toMatchObject({
      parent: "",
    });

    window.dispatchEvent(new KeyboardEvent("keydown", { key: "E", ctrlKey: true, shiftKey: true }));
    await flushPromises();
    // 3.3-a (AM43) : la page des environnements, dans un onglet.
    expect(app.get(".envs .page-bar__title").text()).toBe("Environnements");
  });

  it("⋯ ouvre le projet ou ses environnements, et le retire du workspace (B5)", async () => {
    ({ app } = await openProject());
    await click(app, `[aria-label="Plus d'actions sur boutique-tests"]`);
    expect(menuTexts(app)).toEqual([
      "Ouvrir le projet",
      "Gérer les environnements…Ctrl+Maj+E",
      "Réglages du projet…",
      "Partager avec l'équipe…",
      "Afficher dans « Tous les projets »",
      "Retirer de « Boutique »Le projet reste dans « Tous les projets ».",
    ]);
    await click(app, '[role="menuitem"]', "Gérer les environnements…");
    expect(app.get(".envs .page-bar__title").text()).toBe("Environnements");
  });

  it("menu ouvert, la pastille perd son infobulle ; la gestion s'ouvre dans un onglet", async () => {
    ({ app } = await openProject());
    const chip = app.get('.project__env [aria-label="Environnement de boutique-tests : Local"]');
    expect(chip.attributes("title")).toBe("Environnement du projet : Local");

    await chip.trigger("click");
    await flushPromises();
    // L'infobulle recouvrirait l'en-tête du menu.
    expect(chip.attributes("title")).toBeUndefined();

    await click(app, '[role="menuitem"]', "Gérer les environnements…");
    // 3.3-a (AM43, Q7) : un onglet « Environnements », plus une fenêtre modale.
    expect(app.find("dialog[open]").exists()).toBe(false);
    expect(app.get(".zone__tab--active").text()).toContain("Environnements");
    expect(chip.attributes("title")).toBe("Environnement du projet : Local");
  });
});

/** Icônes des sections d'un projet (docs/plan-selecteur-workspace.md, I1, I2). */
describe("sections d'un projet", () => {
  it("« Contrats de service » puis « Référentiel de tests » : icône décorative, nombre et « + » (I1, I2, RC6)", async () => {
    ({ app } = await openProject());
    const heads = app.findAll(".section-head");
    expect(heads.map((h) => h.get("h3").text())).toEqual([
      "Contrats de service",
      "Référentiel de tests",
    ]);
    expect(heads.map((h) => h.get("svg").attributes("data-icon"))).toEqual(["contracts", "tests"]);
    expect(heads.map((h) => h.get("svg").attributes("aria-hidden"))).toEqual(["true", "true"]);
    // Aucun contrat : pas de nombre, la ligne d'ajout suffit.
    expect(heads[0]?.find(".section-head__count").exists()).toBe(false);
    // Déplié, le référentiel montre ses requêtes : le nombre ne s'affiche que replié (lot D).
    expect(heads[1]?.find(".section-head__count").exists()).toBe(false);
    await heads[1]?.get(".section-head__toggle").trigger("click");
    await flushPromises();
    expect(app.findAll(".section-head")[1]?.get(".section-head__count").text()).toBe("3");
  });

  it("le « + » du référentiel de tests crée une requête ou un dossier, au clavier", async () => {
    let core;
    ({ app, core } = await openProject());
    const add = app.get('[aria-label="Ajouter au référentiel de tests de boutique-tests"]');
    await add.trigger("keydown", { key: "ArrowDown" });
    await flushPromises();
    expect(menuTexts(app)).toEqual([
      "Nouveau testCtrl+N",
      "Requête libre",
      "Requête GraphQL",
      "Connexion WebSocket",
      "Requête SOAP",
      "Nouveau dossierCtrl+Maj+N",
    ]);
    await app.findAll('[role="menuitem"]')[0]?.trigger("keydown", { key: "ArrowDown" });
    await flushPromises();
    await app.findAll('[role="menuitem"]')[1]?.trigger("keydown", { key: "ArrowDown" });
    await flushPromises();
    await app.findAll('[role="menuitem"]')[2]?.trigger("keydown", { key: "ArrowDown" });
    await flushPromises();
    await app.findAll('[role="menuitem"]')[3]?.trigger("keydown", { key: "ArrowDown" });
    await flushPromises();
    await app.findAll('[role="menuitem"]')[4]?.trigger("keydown", { key: "ArrowDown" });
    await flushPromises();
    await app.findAll('[role="menuitem"]')[5]?.trigger("keydown", { key: "Enter" });
    await flushPromises();
    // X6 : « Nouveau dossier » créé, nommé sur place ; Entrée le renomme et ouvre sa vue.
    expect(core.calls.find((c) => c.cmd === "tree_create_folder")?.args).toMatchObject({
      parent: "",
      name: null,
    });
    const field = app.get(".row__input");
    await field.setValue("Paiements");
    await field.trigger("keydown", { key: "Enter" });
    await flushPromises();
    expect(core.calls.find((c) => c.cmd === "tree_rename")?.args).toMatchObject({
      path: "Nouveau dossier",
      name: "Paiements",
    });
    expect(core.workbench.folders.has("Paiements")).toBe(true);
  });
});
