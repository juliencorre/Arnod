import { clearMocks } from "@tauri-apps/api/mocks";
import { flushPromises } from "@vue/test-utils";
import { afterEach, describe, expect, it } from "vitest";

import type { AppWrapper } from "../mountApp";
import { click, openProject } from "./helpers";

let app: AppWrapper | undefined;

afterEach(() => {
  app?.unmount();
  app = undefined;
  clearMocks();
  document.body.innerHTML = "";
});

describe("arborescence du projet", () => {
  it("affiche les dossiers puis les requêtes, sans méthode (1.2-h)", async () => {
    ({ app } = await openProject());
    const items = app.findAll('[role="treeitem"]').map((i) => i.text());
    // « Clients » est un test : ses étapes sont numérotées (lot E). Le référentiel parle métier :
    // ni GET ni POST ; le numéro de l'étape tient la colonne de tête, à la place du chevron. Un
    // test se lit comme une requête (1.2-h) : sa marque seule, vide tant qu'il n'est pas joué.
    expect(items).toEqual(["Clients", "1Créer", "2Lister", "Santé"]);
    expect(app.find(".row__method").exists()).toBe(false);
    // 1.2-h : un chevron dessiné en tête, ni dossier ni fiole.
    const clients = app.findAll('[role="treeitem"]')[0];
    expect(clients?.find(".row__lead svg.row__chevron").exists()).toBe(true);
    expect(app.find(".row__folder, .row__flask").exists()).toBe(false);
  });

  it("liste un fichier de requête illisible sans méthode (MA1)", async () => {
    // Le cœur envoie `method: null` pour un fichier illisible ; la ligne ne doit pas casser le rendu.
    ({ app } = await openProject((core) => {
      core.workbench.unreadable.add("casse.yml");
    }));
    const row = app.findAll('[role="treeitem"]').find((i) => i.text().includes("casse"));
    expect(row?.text().startsWith("casse")).toBe(true);
    expect(row?.find(".row__invalid").exists()).toBe(true);
  });

  it("replie un dossier et mémorise l'état", async () => {
    let core;
    ({ app, core } = await openProject());
    // Un test se replie par son chevron (lot E) ; un clic sur son nom ouvre son onglet.
    await click(app, '[role="treeitem"] .row__chevron');
    expect(app.findAll('[role="treeitem"]')).toHaveLength(2);
    expect(core.calls.filter((c) => c.cmd === "tree_set_collapsed").at(-1)?.args).toMatchObject({
      collapsed: ["Clients"],
    });
  });

  it("ouvre une requête dans l'éditeur", async () => {
    ({ app } = await openProject());
    await click(app, '[role="treeitem"]', "Lister");
    expect((app.get(".editor__url").element as HTMLInputElement).value).toBe("{{baseUrl}}/clients");
    expect(app.get('[role="treeitem"][aria-selected="true"]').text()).toContain("Lister");
  });

  it("crée une requête nommée sur place, puis l'ouvre (X6)", async () => {
    let core;
    ({ app, core } = await openProject());
    // « + » de la ligne du projet, puis « Requête libre » (B3, 1.2-a ter).
    await click(app, '[aria-label="Ajouter au projet boutique-tests"]');
    await click(app, '[role="menuitem"]', "Requête libre");
    expect(core.calls.find((c) => c.cmd === "tree_create_request")?.args).toMatchObject({
      folder: "",
      name: null,
    });
    const input = app.get(".row__input");
    // Nom proposé, sélectionné : la frappe le remplace.
    expect((input.element as HTMLInputElement).value).toBe("Nouvelle requête");
    expect((input.element as HTMLInputElement).selectionEnd).toBe("Nouvelle requête".length);
    await input.setValue("Supprimer");
    await input.trigger("keydown", { key: "Enter" });
    await flushPromises();
    expect(app.findAll('[role="treeitem"]').map((i) => i.text())).toContain("Supprimer");
    expect(document.activeElement).toBe(app.get(".editor__url").element);
  });

  it("affiche sous le champ l'erreur du cœur quand le nom est déjà pris", async () => {
    let core;
    ({ app, core } = await openProject());
    await click(app, '[aria-label="Ajouter au projet boutique-tests"]');
    await click(app, '[role="menuitem"]', "Nouveau dossier");
    await app.get(".row__input").setValue("Clients");
    await app.get(".row__input").trigger("keydown", { key: "Enter" });
    await flushPromises();
    expect(app.get(".row__naming[role='alert']").text()).toContain("existe déjà");
    // La saisie reste ouverte ; Échap garde le nom proposé.
    await app.get(".row__input").trigger("keydown", { key: "Escape" });
    await flushPromises();
    expect(app.find(".row__input").exists()).toBe(false);
    expect(core.workbench.folders.has("Nouveau dossier")).toBe(true);
  });

  it("met un élément à la corbeille avec une notification", async () => {
    let core;
    ({ app, core } = await openProject());
    const row = app
      .findAll('li[role="presentation"]')
      .find((li) => li.get('[role="treeitem"]').text().includes("Santé"));
    await row?.get(".row__more").trigger("click");
    await flushPromises();
    await click(app, '[role="menuitem"]', "Mettre à la corbeille");
    expect(core.calls.find((c) => c.cmd === "tree_batch")?.args).toMatchObject({
      paths: ["sante.yml"],
      action: { kind: "delete", permanent: false },
    });
    expect(app.get(".toast").text()).toContain("« Santé » mis à la corbeille.");
  });

  it("le menu d'une ligne s'ouvre au clavier", async () => {
    ({ app } = await openProject());
    const more = app.get(".row__more");
    await more.trigger("keydown", { key: "ArrowDown" });
    await flushPromises();
    expect(more.attributes("aria-expanded")).toBe("true");
    expect(app.findAll('[role="menuitem"]').length).toBeGreaterThan(0);
  });
});
