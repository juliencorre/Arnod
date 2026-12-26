import { clearMocks } from "@tauri-apps/api/mocks";
import { type DOMWrapper, flushPromises } from "@vue/test-utils";
import { afterEach, describe, expect, it } from "vitest";

import { cssValue } from "../css";
import { installFakeCore } from "../fakeCore";
import {
  AUTH_SSO,
  BOUTIQUE,
  BOUTIQUE_TESTS,
  MES_PROJETS,
  boutiqueSnapshot,
  project,
  workspace,
} from "../fixtures";
import { type AppWrapper, mountApp } from "../mountApp";
import {
  chooseWorkspace,
  chooseWorkspaceCommand,
  currentWorkspace,
  workspaceTitle,
} from "../switcher";

let wrapper: AppWrapper | undefined;

afterEach(() => {
  wrapper?.unmount();
  wrapper = undefined;
  clearMocks();
  document.body.innerHTML = "";
});

/** Élément dans lequel chercher des boutons (application ou partie de page). */
interface Searchable {
  findAll: (selector: string) => DOMWrapper<Element>[];
}

function button(within: Searchable, text: string) {
  const found = within.findAll("button").find((b) => b.text().trim() === text);
  if (!found) throw new Error(`bouton « ${text} » introuvable`);
  return found;
}

function cardNames(app: AppWrapper): string[] {
  return app.findAll("main article h2").map((h) => h.text());
}

/** Appuie sur une touche dans l'élément qui a le focus. */
async function press(key: string): Promise<void> {
  document.activeElement?.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true }));
  await flushPromises();
}

/** Instantané avec un troisième workspace « Recette » vide et un projet hors de Boutique. */
function richSnapshot() {
  const snapshot = boutiqueSnapshot();
  snapshot.projects.push(
    project("p-notifications", "notifications", { workspaceIds: [MES_PROJETS] }),
  );
  snapshot.workspaces[0]?.projectIds.push("p-notifications");
  snapshot.workspaces.push(workspace("ws-recette", "Recette sprint 42", { color: "green" }));
  return snapshot;
}

describe("vue d'un workspace (2a, W3, W7)", () => {
  it("affiche ses projets en cartes, un seul bouton plein et le reste sous « ⋯ » (PA9)", async () => {
    installFakeCore(boutiqueSnapshot());
    wrapper = await mountApp();

    expect(cardNames(wrapper)).toEqual(["boutique-tests", "auth-sso"]);
    expect(workspaceTitle(wrapper)).toBe("Boutique");
    expect(wrapper.get("main .workspace-home__summary").text()).toBe("2 projets");
    const filled = wrapper.findAll("main .button--primary").map((b) => b.text());
    expect(filled).toEqual(["+ Nouveau projet"]);
    await wrapper.get(".workspace-home__more").trigger("click");
    await flushPromises();
    const labels = wrapper.findAll('main [role="menuitem"] > .menu__text');
    expect(labels.map((item) => item.text())).toEqual([
      "Renommer",
      "Changer la couleur",
      "Ajouter un projet existant…",
      "Ouvrir un dossier…",
      "Importer…",
    ]);
    const sidebarProjects = wrapper.findAll("aside .project__main").map((b) => b.text());
    // 1.2-h : le nom seul, sans pastille-lettre devant.
    expect(sidebarProjects).toEqual(["boutique-tests", "auth-sso"]);
  });

  /** Nom du workspace dans le titre de sa page, modifiable sur place. */
  const nameField = () => {
    const field = wrapper?.get<HTMLInputElement>('main h1 [aria-label="Nom du workspace"]');
    if (!field) throw new Error("nom du workspace introuvable");
    return field;
  };

  it("« Renommer » met le curseur dans le nom ; un nom refusé par le cœur revient, avec sa raison", async () => {
    const core = installFakeCore(boutiqueSnapshot());
    wrapper = await mountApp();

    await chooseWorkspaceCommand(wrapper, "Renommer");
    expect(document.activeElement).toBe(nameField().element);
    expect(nameField().element.value).toBe("Boutique");

    await nameField().setValue("mes projets");
    await nameField().trigger("keydown", { key: "Enter" });
    await flushPromises();
    expect(wrapper.get(".toast").text()).toContain("Un workspace « Mes projets » existe déjà.");
    expect(nameField().element.value).toBe("Boutique");

    await chooseWorkspaceCommand(wrapper, "Renommer");
    await nameField().setValue("Boutique v2");
    await nameField().trigger("keydown", { key: "Enter" });
    await flushPromises();
    expect(core.calls.filter((c) => c.cmd === "workspace_rename").at(-1)?.args).toEqual({
      workspaceId: BOUTIQUE,
      name: "Boutique v2",
    });
    expect(currentWorkspace(wrapper)).toContain("Boutique v2");
  });

  it("Échap rend le nom d'origine", async () => {
    const core = installFakeCore(boutiqueSnapshot());
    wrapper = await mountApp();
    await chooseWorkspaceCommand(wrapper, "Renommer");
    await nameField().setValue("Boutique en ligne");

    await nameField().trigger("keydown", { key: "Escape" });

    expect(nameField().element.value).toBe("Boutique");
    expect(core.commands()).not.toContain("workspace_rename");
  });

  it("F2 renomme depuis la page, sans bouton de plus (PA9)", async () => {
    installFakeCore(boutiqueSnapshot());
    wrapper = await mountApp();

    (wrapper.get(".workspace-home__more").element as HTMLElement).focus();
    await press("F2");

    expect(document.activeElement).toBe(nameField().element);
    expect(wrapper.findAll("main .button--primary").map((b) => b.text())).toEqual([
      "+ Nouveau projet",
    ]);
    // F2 dans le champ ne recommence pas : la saisie reste.
    await nameField().setValue("Boutique en ligne");
    await press("F2");
    expect(nameField().element.value).toBe("Boutique en ligne");
  });

  it("changer de workspace pendant un renommage ne donne pas le nom saisi à l'autre", async () => {
    const core = installFakeCore(richSnapshot());
    wrapper = await mountApp();
    await chooseWorkspaceCommand(wrapper, "Renommer");
    await nameField().setValue("Boutique en ligne");

    await chooseWorkspace(wrapper, "Recette sprint 42");

    expect(nameField().element.value).toBe("Recette sprint 42");
    const renamed = core.calls.filter((c) => c.cmd === "workspace_rename").map((c) => c.args);
    expect(renamed.every((args) => args.workspaceId === BOUTIQUE)).toBe(true);
  });

  it("« Changer la couleur ▸ » applique une couleur et coche celle du workspace (PA9)", async () => {
    const core = installFakeCore(boutiqueSnapshot());
    wrapper = await mountApp();

    await chooseWorkspaceCommand(wrapper, "Changer la couleur");
    const colors = wrapper.findAll('main .menu__list--sub [role="menuitemradio"]');
    const checked = colors.filter((item) => item.attributes("aria-checked") === "true");
    expect(checked.map((item) => item.get(".menu__label").text())).toEqual(["Orange"]);
    await colors.find((item) => item.get(".menu__label").text() === "Vert")?.trigger("click");
    await flushPromises();

    expect(core.calls.find((c) => c.cmd === "workspace_set_color")?.args).toEqual({
      workspaceId: BOUTIQUE,
      color: "green",
    });
    expect(wrapper.get("main h1 .dot").attributes("style")).toContain("--color-ws-green");
  });

  it("« Ouvrir un dossier… » et « Importer… » rangent dans ce workspace (PA9)", async () => {
    const core = installFakeCore(boutiqueSnapshot());
    core.pickedFolder = "/home/dev/catalogue";
    wrapper = await mountApp();

    await chooseWorkspaceCommand(wrapper, "Ouvrir un dossier…");
    expect(core.calls.find((c) => c.cmd === "project_add_existing")?.args).toEqual({
      path: "/home/dev/catalogue",
      workspaceId: BOUTIQUE,
    });
    expect(cardNames(wrapper)).toEqual(["boutique-tests", "auth-sso", "catalogue"]);

    await chooseWorkspaceCommand(wrapper, "Importer…");
    expect(wrapper.get("dialog[open] h2").text()).toBe("Importer");
  });

  it("vide, dit comment ajouter un projet (PA9)", async () => {
    installFakeCore(richSnapshot());
    wrapper = await mountApp();
    await chooseWorkspace(wrapper, "Recette sprint 42");

    expect(wrapper.get("main").text()).toContain(
      "Aucun projet pour l'instant : ajoutez-en un, ou glissez-en depuis « Tous les projets ».",
    );
    await button(wrapper.get("main"), "Ajouter un projet existant…").trigger("click");
    await flushPromises();
    expect(wrapper.get("dialog[open] h2").text()).toBe("Ajouter un projet à « Recette sprint 42 »");
  });

  it("« + Nouveau projet » ouvre la fenêtre avec ce workspace", async () => {
    installFakeCore(boutiqueSnapshot());
    wrapper = await mountApp();

    await button(wrapper.get("main"), "+ Nouveau projet").trigger("click");
    await flushPromises();

    const dialog = wrapper.get("dialog[open]");
    expect(dialog.get("h2").text()).toBe("Nouveau projet");
    expect(dialog.text()).toContain("Il sera rangé dans le workspace ouvert");
    expect(dialog.findAll(".storage__chip").map((c) => c.text().replace(/\s+/g, " "))).toEqual([
      "Tous les projets par défaut",
      "Boutique workspace ouvert×",
    ]);
  });
});

describe("menu ⋯ d'un projet (P5, P6, P7)", () => {
  async function openMenu(app: AppWrapper, name: string): Promise<void> {
    const trigger = app.get(`button[aria-label="Actions du projet ${name}"]`);
    (trigger.element as HTMLElement).focus();
    await trigger.trigger("click");
    await flushPromises();
  }

  it("ouvre le projet", async () => {
    const core = installFakeCore(boutiqueSnapshot());
    wrapper = await mountApp();

    await openMenu(wrapper, "auth-sso");
    await press("Enter");

    expect(core.calls.find((c) => c.cmd === "project_open")?.args).toEqual({ projectId: AUTH_SSO });
    expect(wrapper.get("main h1").text()).toBe("auth-sso");
  });

  it("ajoute à un autre workspace par le sous-menu", async () => {
    const core = installFakeCore(richSnapshot());
    wrapper = await mountApp();

    await openMenu(wrapper, "boutique-tests");
    await press("ArrowDown");
    await press("ArrowRight");
    const items = wrapper
      .findAll('[data-level="1"]')
      .map((li) => [li.text(), li.attributes("aria-checked"), li.attributes("aria-disabled")]);
    expect(items).toEqual([
      ["✓Mes projets", "true", "true"],
      ["Recette sprint 42", "false", undefined],
    ]);
    await press("Enter");

    expect(core.calls.find((c) => c.cmd === "workspace_add_projects")?.args).toEqual({
      workspaceId: "ws-recette",
      projectIds: [BOUTIQUE_TESTS],
    });
    expect(wrapper.get(".toast").text()).toBe("« boutique-tests » ajouté à « Recette sprint 42 ».");
  });

  it("retire du workspace, puis « Annuler » le remet (R5, R6)", async () => {
    const core = installFakeCore(boutiqueSnapshot());
    wrapper = await mountApp();

    await openMenu(wrapper, "boutique-tests");
    await press("End");
    expect(document.activeElement?.textContent).toContain("Retirer de « Boutique »");
    await press("Enter");

    expect(cardNames(wrapper)).toEqual(["auth-sso"]);
    const toast = wrapper.get(".toast");
    expect(toast.text()).toContain(
      "« boutique-tests » retiré de « Boutique ». Le projet reste dans « Tous les projets ».",
    );
    expect(core.snapshot().projects.map((p) => p.name)).toContain("boutique-tests");

    await button(toast, "Annuler").trigger("click");
    await flushPromises();
    expect(cardNames(wrapper)).toEqual(["boutique-tests", "auth-sso"]);
    expect(core.commands()).toContain("undo");
  });
});

describe("projet introuvable (P10)", () => {
  it("le signale sur la carte et dans la barre latérale, sans l'ouvrir", async () => {
    const snapshot = boutiqueSnapshot();
    const missing = snapshot.projects[1];
    if (missing) missing.status = "missing";
    installFakeCore(snapshot).missing.add(AUTH_SSO);
    wrapper = await mountApp();

    const card = wrapper.findAll("main article")[1];
    expect(card?.text()).toContain("Dossier introuvable : déplacé ou supprimé hors d'Arnod.");
    expect(card?.get(".card__actions button").attributes("disabled")).toBeDefined();
    expect(wrapper.get("aside").text()).toContain("(dossier introuvable)");

    const sidebarButton = wrapper.findAll("aside .project__main")[1];
    await sidebarButton?.trigger("click");
    await flushPromises();
    expect(wrapper.get(".toast").text()).toContain(
      "Le dossier du projet « auth-sso » est introuvable",
    );
    expect(workspaceTitle(wrapper)).toBe("Boutique");
  });

  it("AM13 (1.1-a) : la carte garde un bord plein ; « Ouvrir » est grisé dans son menu", async () => {
    const snapshot = boutiqueSnapshot();
    const missing = snapshot.projects[1];
    if (missing) missing.status = "missing";
    installFakeCore(snapshot).missing.add(AUTH_SSO);
    wrapper = await mountApp();
    await wrapper.get('main button[aria-label="Actions du projet auth-sso"]').trigger("click");
    await flushPromises();
    const open = wrapper.findAll('[role="menuitem"]').find((i) => i.text() === "Ouvrir");
    expect(open?.attributes("aria-disabled")).toBe("true");
    expect(
      cssValue("src/components/projects/ProjectCard.vue", ".card--missing", "border-style"),
    ).toBeUndefined();
  });
});

describe("ajouter un projet à un workspace (2c, W6)", () => {
  async function openAddProjects(app: AppWrapper) {
    await chooseWorkspaceCommand(app, "Ajouter un projet existant…");
    return app.get("dialog[open]");
  }

  function choiceTitles(dialog: Searchable): string[] {
    return dialog.findAll(".choice__title").map((title) => title.text());
  }

  function choice(dialog: Searchable, title: string) {
    const found = dialog.findAll(".choice").find((c) => c.find(".choice__title").text() === title);
    if (!found) throw new Error(`choix « ${title} » introuvable`);
    return found;
  }

  /** Instantané où Boutique laisse de côté `count` projets sans workspace. */
  function longRegistrySnapshot(count: number) {
    const snapshot = boutiqueSnapshot();
    for (let i = 1; i <= count; i++) {
      snapshot.projects.push(project(`p-api-${String(i)}`, `api-${String(i)}`));
    }
    return snapshot;
  }

  it("propose d'abord de créer ou d'importer un projet", async () => {
    installFakeCore(boutiqueSnapshot());
    wrapper = await mountApp();
    const dialog = await openAddProjects(wrapper);

    expect(dialog.get("h2").text()).toBe("Ajouter un projet à « Boutique »");
    expect(choiceTitles(dialog)).toEqual(["Créer un nouveau projet", "Importer…"]);
    const create = choice(dialog, "Créer un nouveau projet");
    expect(create.element.tagName).toBe("BUTTON");
    expect(create.attributes("aria-labelledby")).toBe(
      create.get(".choice__title").attributes("id"),
    );
    expect(create.attributes("aria-describedby")).toBe(
      create.get(".choice__text").attributes("id"),
    );
    // Tous les projets sont déjà là : ni liste, ni recherche, ni « Ajouter ».
    expect(dialog.find("section").exists()).toBe(false);
    expect(dialog.find('input[type="search"]').exists()).toBe(false);
    expect(dialog.findAll("footer button").map((b) => b.text())).toEqual(["Annuler"]);
  });

  it("« Créer un nouveau projet » est le premier élément focalisable", async () => {
    installFakeCore(richSnapshot());
    wrapper = await mountApp();
    const dialog = await openAddProjects(wrapper);

    // `showModal()` donne le focus au premier élément focalisable : Entrée crée un projet.
    const first = dialog.element.querySelector("button, input, select, textarea, [tabindex]");
    expect(first).toBe(choice(dialog, "Créer un nouveau projet").element);
  });

  it("liste ensuite les seuls projets absents du workspace et ajoute la sélection", async () => {
    const core = installFakeCore(richSnapshot());
    wrapper = await mountApp();
    const dialog = await openAddProjects(wrapper);

    expect(dialog.get("section h3").text()).toBe("Ou reprendre un projet existant");
    const rows = dialog.findAll("li label");
    expect(rows.map((row) => row.get(".row__name").text())).toEqual(["notifications"]);
    expect(rows.map((row) => row.get(".row__note").text())).toEqual(["Mes projets"]);
    expect(dialog.find('input[type="search"]').exists()).toBe(false);
    expect(button(dialog, "Ajouter").attributes("disabled")).toBeDefined();

    await rows[0]?.get("input").setValue(true);
    await button(dialog, "Ajouter 1 projet").trigger("click");
    await flushPromises();

    expect(core.calls.find((c) => c.cmd === "workspace_add_projects")?.args).toEqual({
      workspaceId: BOUTIQUE,
      projectIds: ["p-notifications"],
    });
    expect(cardNames(wrapper)).toEqual(["boutique-tests", "auth-sso", "notifications"]);
    expect(wrapper.get(".toast").text()).toBe("« notifications » ajouté à « Boutique ».");
  });

  it("n'affiche pas la recherche pour six projets proposés ou moins", async () => {
    installFakeCore(longRegistrySnapshot(6));
    wrapper = await mountApp();
    const dialog = await openAddProjects(wrapper);

    expect(dialog.findAll(".row__name")).toHaveLength(6);
    expect(dialog.find('input[type="search"]').exists()).toBe(false);
  });

  it("filtre par nom ou dossier quand la liste est longue", async () => {
    installFakeCore(longRegistrySnapshot(7));
    wrapper = await mountApp();
    const dialog = await openAddProjects(wrapper);
    expect(dialog.findAll(".row__note").map((n) => n.text())).toContain("Aucun workspace");

    await dialog.get('input[type="search"]').setValue("API-7");
    expect(dialog.findAll(".row__name").map((n) => n.text())).toEqual(["api-7"]);

    await dialog.get('input[type="search"]').setValue("introuvable");
    expect(dialog.text()).toContain("Aucun projet ne correspond.");
  });

  it("« Créer un nouveau projet » ouvre la fenêtre de création pour ce workspace", async () => {
    installFakeCore(richSnapshot());
    wrapper = await mountApp();
    const dialog = await openAddProjects(wrapper);

    await choice(dialog, "Créer un nouveau projet").trigger("click");
    await flushPromises();

    const next = wrapper.get("dialog[open]");
    expect(next.get("h2").text()).toBe("Nouveau projet");
    expect(next.findAll(".storage__chip")[1]?.text()).toContain("Boutique");
  });
});
