import { clearMocks } from "@tauri-apps/api/mocks";
import { flushPromises } from "@vue/test-utils";
import { afterEach, describe, expect, it } from "vitest";

import { EVENTS } from "@/lib/ipc";
import { AUTOSAVE_MS, useWorkbenchStore } from "@/stores/workbench";
import type { AssertionResult } from "@/types/ipc";

import type { FakeCore } from "../fakeCore";
import { PETSTORE_OPERATIONS, PETSTORE_SOURCE } from "../fakeContracts";
import { BOUTIQUE_TESTS } from "../fixtures";
import type { AppWrapper } from "../mountApp";
import { click, openProject, openResponseTab } from "../workbench/helpers";
import {
  barAction,
  createAll,
  detailAction,
  endpointIds,
  openEndpoint,
  shownName,
} from "./helpers";

let app: AppWrapper | undefined;

afterEach(() => {
  app?.unmount();
  app = undefined;
  clearMocks();
  document.body.innerHTML = "";
});

/** Projet ouvert avec, s'il le faut, le contrat Petstore déjà ajouté. */
async function setup(withContract = false): Promise<{ app: AppWrapper; core: FakeCore }> {
  const opened = await openProject((core) => {
    if (withContract) {
      core.contracts.files.set("contracts/petstore.yaml", {
        name: "Petstore",
        version: "1.0.0",
        source: PETSTORE_SOURCE,
        operations: structuredClone(PETSTORE_OPERATIONS),
      });
    }
  });
  app = opened.app;
  return opened;
}

/** « + » de la section : ouvre la fenêtre unique d'ajout (S1, 1.2-a ter). */
async function addDialog(wrapper: AppWrapper): Promise<void> {
  await wrapper.get('[aria-label="Ajouter un contrat à boutique-tests"]').trigger("click");
  await flushPromises();
}

async function openContract(wrapper: AppWrapper, name = "Petstore"): Promise<void> {
  await click(wrapper, ".contract-row__main", name);
}

describe("ajouter un contrat (C1 à C4)", () => {
  it("colle un contrat : refusé avec la raison, puis ajouté et ouvert", async () => {
    const { core } = await setup();
    // Projet sans contrat : section repliée (lot D, R6) ; dépliée, une ligne « Ajouter un
    // contrat » à la place d'un texte d'aide (B4), qui ouvre la fenêtre unique (S1).
    expect(app?.find(".contracts__ghost").exists()).toBe(false);
    await click(app as AppWrapper, ".contracts .section-head__toggle");
    expect(app?.get(".contracts__ghost").text()).toBe("+ Ajouter un contrat");

    await click(app as AppWrapper, ".contracts__ghost");
    const dialog = app?.get("dialog[open]");
    expect(dialog?.get("h2").text()).toBe("Ajouter un contrat");
    expect(dialog?.findAll("button").map((b) => b.text())).toEqual([
      "Fichier…",
      "Contrat vide",
      "Annuler",
      "Ajouter",
    ]);
    await dialog?.get("textarea").setValue("titre: pas un contrat");
    await dialog?.get("form").trigger("submit");
    await flushPromises();
    expect(app?.get("dialog[open] [role='alert']").text()).toContain(
      "Ce texte n'est pas un contrat lisible",
    );
    expect(core.contracts.files.size).toBe(0);

    await app?.get("dialog[open] textarea").setValue(PETSTORE_SOURCE);
    await app?.get("dialog[open] form").trigger("submit");
    await flushPromises();

    expect(app?.find("dialog[open]").exists()).toBe(false);
    expect(app?.get(".contract-row").text()).toContain("Petstore");
    // 1.2-h : la version en texte estompé au bord droit, sans pastille ni « v ».
    expect(app?.get(".contract-row__version").text()).toBe("1.0.0");
    expect(app?.get(".contract-bar .page-bar__name").text()).toBe("Petstore");
    expect(app?.get(".zone__tab-button[aria-selected='true']").text()).toContain("Petstore");
    expect(app?.get(".toast").text()).toContain("Contrat « Petstore » ajouté.");
  });

  it("une adresse collée est lue par le cœur ; injoignable, elle est signalée (S1)", async () => {
    const { core } = await setup();
    await addDialog(app as AppWrapper);
    await app?.get("dialog[open] textarea").setValue("https://exemple.invalid/openapi.json");
    await app?.get("dialog[open] form").trigger("submit");
    await flushPromises();
    // Pas de champ propre à l'adresse : le texte part tel quel, le cœur la reconnaît.
    expect(core.calls.filter((c) => c.cmd === "contract_add").at(-1)?.args).toMatchObject({
      source: { kind: "text", text: "https://exemple.invalid/openapi.json" },
    });
    expect(app?.get("dialog[open] [role='alert']").text()).toContain("Impossible de joindre");
  });

  it("un nouveau contrat vide s'ouvre sur sa source", async () => {
    await setup();
    await addDialog(app as AppWrapper);
    await click(app as AppWrapper, "dialog[open] button", "Contrat vide");
    expect(app?.get("dialog[open] h2").text()).toBe("Nouveau contrat de service");
    expect(document.activeElement).toBe(app?.get("dialog[open] input").element);
    await app?.get("dialog[open] input").setValue("Paiements");
    await app?.get("dialog[open] form").trigger("submit");
    await flushPromises();
    expect(app?.get(".contract-bar .page-bar__name").text()).toBe("Paiements");
    expect(app?.get(".source__title").text()).toBe("Source");
    expect((app?.get(".source__editor").element as HTMLTextAreaElement).value).toContain(
      'title: "Paiements"',
    );
  });

  it("« Fichier… » importe un fichier choisi ; rien si le choix est annulé", async () => {
    const { core } = await setup();
    await addDialog(app as AppWrapper);
    await click(app as AppWrapper, "dialog[open] button", "Fichier…");
    expect(core.contracts.files.size).toBe(0);
    // Choix annulé : la fenêtre reste ouverte.
    expect(app?.find("dialog[open]").exists()).toBe(true);

    core.contracts.pickedFile = PETSTORE_SOURCE;
    await click(app as AppWrapper, "dialog[open] button", "Fichier…");
    expect(core.calls.filter((c) => c.cmd === "contract_import_file").at(-1)?.args).toMatchObject({
      replace: null,
    });
    expect(app?.find("dialog[open]").exists()).toBe(false);
    expect(app?.get(".contract-bar .page-bar__name").text()).toBe("Petstore");
  });
});

describe("page du contrat (C5, C6, C10)", () => {
  it("crée les requêtes d'un tag, renseigne baseUrl, puis ne propose plus que les autres", async () => {
    const { core } = await setup(true);
    await openContract(app as AppWrapper);

    await click(app as AppWrapper, ".endpoints__create", "Créer (2)");

    expect(core.calls.find((c) => c.cmd === "contract_generate")?.args).toEqual({
      project: BOUTIQUE_TESTS,
      path: "contracts/petstore.yaml",
      operations: ["GET /pets", "POST /pets"],
      environment: "Local",
    });
    expect(app?.get(".toast").text()).toBe(
      "2 requêtes créées sous le contrat « Petstore ». baseUrl de « Local » : http://127.0.0.1:8080.",
    );
    // Reste une opération : sa ligne porte « Créer », aucun bouton n'en crée plusieurs.
    expect(app?.findAll(".endpoint__create").map((c) => c.text())).toEqual(["Créer sa requête"]);
    expect(app?.find(".endpoints__create, .endpoints__generate").exists()).toBe(false);
    // Les requêtes créées apparaissent sous le contrat, qui se déplie, pas dans le référentiel
    // de tests (RC7).
    expect(app?.get('[aria-label="Replier le contrat Petstore"]').attributes("aria-expanded")).toBe(
      "true",
    );
    expect(app?.find('[aria-label="GET /pets"], [aria-label^="GET /pets,"]').exists()).toBe(true);
    expect(app?.findAll('[role="treeitem"]').some((i) => i.text().includes("Petstore"))).toBe(
      false,
    );

    // L'opération restante, d'un clic sur sa ligne : une seule requête de plus.
    await openEndpoint(app as AppWrapper, "GET /health");
    expect(core.calls.filter((c) => c.cmd === "contract_generate").at(-1)?.args).toMatchObject({
      operations: ["GET /health"],
    });
    expect(app?.find(".endpoint__create").exists()).toBe(false);
  });

  it("ouvre la requête liée, qui renvoie au contrat (C7)", async () => {
    const { core } = await setup(true);
    await openContract(app as AppWrapper);
    await createAll(app as AppWrapper);

    await detailAction(app as AppWrapper, "Ouvrir dans un onglet");
    const chip = app?.get(".editor__contract");
    expect(chip?.text()).toBe("Petstore · GET /pets");

    // La conformité est déduite du lien : aucune vérification écrite pour elle (R8).
    await openResponseTab(app as AppWrapper, "Assertions");
    const selects = app?.findAll(".assertion select") ?? [];
    expect(selects.map((s) => (s.element as HTMLSelectElement).value)).toEqual([
      "lessThan",
      "equals",
    ]);
    expect(app?.get(".assertion--read .assertion__text").text()).toBe(
      "Conformité au contrat vérifiée à chaque envoi",
    );

    await chip?.trigger("click");
    await flushPromises();
    expect(app?.get(".contract-bar .page-bar__name").text()).toBe("Petstore");
    // La page du contrat s'ouvre sur cet endpoint (docs/plan-contrat-une-page.md, CO7).
    expect(core.calls.filter((c) => c.cmd === "layout_open_selection").at(-1)?.args).toEqual({
      content: { kind: "contract", projectId: BOUTIQUE_TESTS, path: "contracts/petstore.yaml" },
      step: { kind: "request", path: "Petstore/animaux/lister-les-animaux.yml" },
    });
  });

  it("délie la requête du contrat (R8)", async () => {
    const { core } = await setup(true);
    await openContract(app as AppWrapper);
    await createAll(app as AppWrapper);
    await detailAction(app as AppWrapper, "Ouvrir dans un onglet");

    // S6 : « Délier » est dans le menu ⋯ de la ligne de titre, avec « Annuler ».
    await app?.get(".editor__menu").trigger("click");
    await flushPromises();
    await click(app as AppWrapper, '[role="menuitem"]', "Délier du contrat");
    expect(app?.find(".editor__contract").exists()).toBe(false);
    expect(app?.get(".editor__state").attributes("data-save")).toBe("pending");
    expect(document.body.textContent).toContain("n'est plus liée au contrat.");

    await new Promise((resolve) => setTimeout(resolve, AUTOSAVE_MS + 50));
    await flushPromises();
    const saved = core.calls.filter((c) => c.cmd === "request_save").at(-1)?.args as {
      request: Record<string, unknown>;
    };
    expect(saved.request).not.toHaveProperty("contract");
    // Sans contrat, elle est une étape du test de son dossier : c'est lui qui la montre
    // (docs/plan-test-une-page.md, R2).
    expect(app?.get('.zone__tab-button[aria-selected="true"] .zone__name').text()).toBe("animaux");
    expect(app?.find(".test .editor__url").exists()).toBe(true);

    // « Annuler » la relie de nouveau : elle retrouve son onglet.
    const undo = [...document.querySelectorAll<HTMLButtonElement>(".toast button")].find(
      (b) => b.textContent.trim() === "Annuler",
    );
    undo?.click();
    await flushPromises();
    // Le lien remis s'enregistre ici, pas dans le faux cœur du test suivant.
    expect(await useWorkbenchStore().saveAll()).toEqual([]);
    await flushPromises();
    expect(app?.get(".editor__contract").text()).toBe("Petstore · GET /pets");
    expect(app?.find(".test").exists()).toBe(false);
  });

  it("exécute les requêtes du contrat (C10)", async () => {
    const { core } = await setup(true);
    await openContract(app as AppWrapper);
    const run = app?.get(".contract-bar__run");
    expect(run?.attributes("disabled")).toBeDefined();
    expect(run?.attributes("title")).toBe("Créez d'abord une requête");

    await createAll(app as AppWrapper);
    // S3 : tout créé, « Créer les requêtes » disparaît (pas de bouton plein à « (0) »).
    expect(app?.findAll("button").some((b) => b.text().includes("Créer les requêtes"))).toBe(false);
    expect(run?.text()).toBe("▶ Exécuter tout");
    expect(run?.attributes("title")).toBe("Exécuter les 3 requêtes du contrat sur Local");
    await click(app as AppWrapper, ".contract-bar__run");

    expect(core.calls.find((c) => c.cmd === "contract_run")?.args).toEqual({
      project: BOUTIQUE_TESTS,
      path: "contracts/petstore.yaml",
      environment: "Local",
      confirmed: false,
    });
    // Le run reste dans la page (docs/plan-contrat-une-page.md, CO5) ; la barre y mène.
    expect(app?.find(".run").exists()).toBe(false);
    await click(app as AppWrapper, ".contract-bar__last");
    expect(app?.get(".run .page-bar__crumbs").text()).toContain("Petstore");
    expect(app?.findAll(".run__item")).toHaveLength(3);
  });
});

describe("contrat selon 3.1-e et 3.1-g", () => {
  it("3.1-e : le chemin du fichier est hors de l'en-tête, en infobulle du nom", async () => {
    await setup(true);
    await openContract(app as AppWrapper);
    const name = app?.get(".contract-bar .page-bar__name");
    expect(name?.text()).toBe("Petstore");
    expect(name?.attributes("title")).toBe("contracts/petstore.yaml · OpenAPI 3.0.3");
    expect(app?.get(".contract-bar").text()).not.toContain("contracts/petstore.yaml");
  });

  it("3.1-e : au-delà de 15 opérations, un filtre par chemin, résumé, méthode ou #tag", async () => {
    await openProject((core) => {
      core.contracts.files.set("contracts/grand.yaml", {
        name: "Grand",
        version: "1.0.0",
        source: PETSTORE_SOURCE,
        operations: Array.from({ length: 16 }, (_, n) => ({
          key: `${n % 2 ? "POST" : "GET"} /res${String(n)}`,
          method: n % 2 ? "POST" : "GET",
          path: `/res${String(n)}`,
          summary: n === 3 ? "Créer un panier" : `Ressource ${String(n)}`,
          tag: n < 4 ? "paniers" : null,
        })),
      });
    }).then((opened) => (app = opened.app));
    await openContract(app as AppWrapper, "Grand");
    const filter = app?.get('.contract input[aria-label="Filtrer les opérations"]');
    expect(endpointIds(app as AppWrapper)).toHaveLength(16);
    await filter?.setValue("créer");
    expect(endpointIds(app as AppWrapper)).toEqual(["POST /res3"]);
    await filter?.setValue("GET #paniers");
    expect(endpointIds(app as AppWrapper)).toEqual(["GET /res0", "GET /res2"]);
    // Ce que le filtre montre se crée d'un coup (CO4).
    expect(app?.get(".endpoints__create").text()).toBe("Créer (2)");
    await filter?.setValue("introuvable");
    expect(app?.get(".endpoints__empty").text()).toBe("Aucune opération ne correspond au filtre.");
    // Au clavier : Échap vide le filtre.
    await filter?.trigger("keydown", { key: "Escape" });
    await flushPromises();
    expect(endpointIds(app as AppWrapper)).toHaveLength(16);
  });

  it("3.1-e : un contrat de 15 opérations au plus n'a pas de filtre", async () => {
    await setup(true);
    await openContract(app as AppWrapper);
    expect(app?.find('.contract input[aria-label="Filtrer les opérations"]').exists()).toBe(false);
  });

  it("X7 : ▶ sur la ligne du contrat l'exécute sur l'environnement actif", async () => {
    const { core } = await setup(true);
    // Sans requête liée, pas de ▶.
    expect(app?.find(".contract-row__run").exists()).toBe(false);
    await openContract(app as AppWrapper);
    await createAll(app as AppWrapper);
    const run = app?.get(".contract-row__run");
    expect(run?.attributes("aria-label")).toBe("Exécuter le contrat Petstore sur Local");
    expect(run?.element.tagName).toBe("BUTTON");
    await run?.trigger("click");
    await flushPromises();
    expect(core.calls.find((c) => c.cmd === "contract_run")?.args).toMatchObject({
      project: BOUTIQUE_TESTS,
      path: "contracts/petstore.yaml",
      environment: "Local",
    });
    // Depuis la barre latérale, le run s'ouvre dans son onglet, comme avant.
    expect(app?.get(".run .page-bar__crumbs").text()).toContain("Petstore");
  });

  it("3.1-g : sans environnement actif, l'exécution le dit au lieu de ne rien faire", async () => {
    let core: FakeCore;
    ({ app, core } = await openProject((c) => {
      c.contracts.files.set("contracts/petstore.yaml", {
        name: "Petstore",
        version: "1.0.0",
        source: PETSTORE_SOURCE,
        operations: structuredClone(PETSTORE_OPERATIONS),
      });
      c.workbench.envs = [];
      c.workbench.active = "";
    }));
    await openContract(app);
    await createAll(app);
    await click(app, ".contract-bar__run");
    expect(core.commands()).not.toContain("contract_run");
    const toast = app.get(".toast");
    expect(toast.text()).toContain("Aucun environnement actif");
    expect(toast.findAll("button").some((b) => b.text() === "Environnements")).toBe(true);
  });

  it("3.1-g : la conformité est écrite une fois, à droite, avec « Voir l'opération »", async () => {
    const { core } = await setup(true);
    await openContract(app as AppWrapper);
    await createAll(app as AppWrapper);
    const failed: AssertionResult = {
      id: "contrat",
      target: "contrat",
      passed: false,
      message: "headers.Location : absent, présent dans la réponse attendue 201",
      actual: null,
      ignored: false,
    };
    core.workbench.runStatus.set("Petstore/animaux/creer-un-animal.yml", "failed");
    core.workbench.runChecks.set("Petstore/animaux/creer-un-animal.yml", [failed]);
    await click(app as AppWrapper, ".contract-row__run");

    // S4 : la ligne en échec ne répète pas « conformité au contrat ».
    const line = app?.get(".run__item--failed");
    expect(line?.text()).toContain("headers.Location : absent");
    expect(line?.text()).not.toContain("conformité au contrat");
    const side = app?.get(".run__side");
    expect(side?.get(".run__conformity").text()).toContain("Conformité au contrat");
    expect(side?.get(".run__conformity").text()).toContain("✕ headers.Location : absent");

    // « Voir l'opération » : la page du contrat, sur cet endpoint et sa réponse
    // (docs/plan-contrat-une-page.md, CO7).
    await click(app as AppWrapper, ".run__side button", "Voir l'opération");
    const row = app?.get('.endpoint__row[aria-current="true"]');
    expect(row?.attributes("data-endpoint")).toBe("POST /pets");
    expect(shownName(app as AppWrapper)).toBe("Créer un animal");
  });

  it("3.1-g : une ligne conforme le dit à droite", async () => {
    const { core } = await setup(true);
    await openContract(app as AppWrapper);
    await createAll(app as AppWrapper);
    core.workbench.runChecks.set("Petstore/sante.yml", [
      {
        id: "contrat",
        target: "contrat",
        passed: true,
        message: null,
        actual: null,
        ignored: false,
      },
    ]);
    await click(app as AppWrapper, ".contract-row__run");
    await click(app as AppWrapper, ".run__name", "Santé");
    expect(app?.get(".run__conformity").text()).toContain("✓ Conforme");
  });
});

describe("source et suppression (C9, C11)", () => {
  it("enregistre une source lisible, refuse une source illisible", async () => {
    const { core } = await setup(true);
    await openContract(app as AppWrapper);
    await barAction(app as AppWrapper, "Source");
    const source = app?.get(".source__editor");

    await source?.setValue("pas un contrat");
    expect(app?.get(".source__state").text()).toBe("● Modifiée");
    await click(app as AppWrapper, ".source__head button", "Enregistrer");
    expect(app?.get(".source__error").text()).toContain("pas un contrat lisible");

    await source?.setValue(PETSTORE_SOURCE.replace("1.0.0", "1.1.0"));
    await source?.trigger("keydown", { key: "s", ctrlKey: true });
    await flushPromises();
    expect(core.calls.filter((c) => c.cmd === "contract_save")).toHaveLength(2);
    expect(app?.find(".source__error").exists()).toBe(false);
    expect(app?.find(".source__state").exists()).toBe(false);
    expect(app?.get(".contract-bar__version").text()).toBe("v1.1.0");
    expect(app?.get(".contract-row__version").text()).toBe("1.1.0");
  });

  it("une source illisible n'est pas perdue à la fermeture de l'onglet", async () => {
    await setup(true);
    await openContract(app as AppWrapper);
    await barAction(app as AppWrapper, "Source");
    await app?.get(".source__editor").setValue("pas un contrat");

    await app?.get('[aria-label="Fermer Petstore"]').trigger("click");
    await flushPromises();
    expect(app?.get(".toast").text()).toContain("Source du contrat « petstore » non enregistrée");
    expect(app?.find(".contract").exists()).toBe(true);
  });

  it("met un contrat à la corbeille et ferme son onglet", async () => {
    const { core } = await setup(true);
    await openContract(app as AppWrapper);

    await app?.get('[aria-label="Actions pour le contrat Petstore"]').trigger("click");
    await flushPromises();
    await click(app as AppWrapper, '[role="menuitem"]', "Supprimer");

    expect(core.calls.find((c) => c.cmd === "contract_delete")?.args).toMatchObject({
      permanent: false,
    });
    expect(app?.find(".contract").exists()).toBe(false);
    expect(app?.find(".contract-row").exists()).toBe(false);
    expect(app?.get(".toast").text()).toContain("Contrat « Petstore » mis à la corbeille.");
  });
});

describe("au clavier et entre fenêtres", () => {
  it("la fenêtre d'ajout s'utilise au clavier : Ctrl+Entrée ajoute, Échap garde le texte", async () => {
    const { core } = await setup();
    const trigger = app?.get('[aria-label="Ajouter un contrat à boutique-tests"]');
    expect(trigger?.attributes("aria-haspopup")).toBe("dialog");
    (trigger?.element as HTMLElement).focus();
    await trigger?.trigger("click");
    await flushPromises();
    const textarea = app?.get("dialog[open] textarea");
    expect(textarea?.attributes("aria-keyshortcuts")).toBe("Control+Enter");

    // Échap ferme sans perdre le texte collé et rend le focus au « + ».
    await textarea?.setValue(PETSTORE_SOURCE);
    await app?.get("dialog[open]").trigger("cancel");
    await flushPromises();
    expect(app?.find("dialog[open]").exists()).toBe(false);
    expect(document.activeElement).toBe(trigger?.element);
    expect(core.contracts.files.size).toBe(0);

    await trigger?.trigger("click");
    await flushPromises();
    const reopened = app?.get("dialog[open] textarea");
    expect((reopened?.element as HTMLTextAreaElement).value).toBe(PETSTORE_SOURCE);
    // Entrée seule passe à la ligne ; Ctrl+Entrée ajoute.
    await reopened?.trigger("keydown", { key: "Enter" });
    await flushPromises();
    expect(core.contracts.files.size).toBe(0);
    await reopened?.trigger("keydown", { key: "Enter", ctrlKey: true });
    await flushPromises();
    expect(core.contracts.files.size).toBe(1);
    expect(app?.find("dialog[open]").exists()).toBe(false);

    // Le contrat ajouté vide le texte : la prochaine ouverture repart d'un champ vide.
    await trigger?.trigger("click");
    await flushPromises();
    expect((app?.get("dialog[open] textarea").element as HTMLTextAreaElement).value).toBe("");
  });

  it("suit les contrats ajoutés dans une autre fenêtre (F11)", async () => {
    const { core } = await setup();
    core.contracts.files.set("contracts/petstore.yaml", {
      name: "Petstore",
      version: "1.0.0",
      source: PETSTORE_SOURCE,
      operations: structuredClone(PETSTORE_OPERATIONS),
    });
    await core.emit(EVENTS.project, {
      projectId: BOUTIQUE_TESTS,
      scope: "contracts",
      path: "contracts/petstore.yaml",
      origin: "fenetre-autre",
    });
    await flushPromises();
    expect(app?.get(".contract-row").text()).toContain("Petstore");
  });
});
