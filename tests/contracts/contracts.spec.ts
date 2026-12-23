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

function operationRows(wrapper: AppWrapper): string[] {
  return wrapper
    .findAll(".op")
    .map((row) =>
      [".op__method", ".op__path", ".op__summary"].map((part) => row.get(part).text()).join(" "),
    );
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
    expect(app?.get(".contract__name").text()).toBe("Petstore");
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
    expect(app?.get(".contract__name").text()).toBe("Paiements");
    expect(app?.get('.contract__tab[aria-selected="true"]').text()).toContain("Source");
    expect((app?.get(".contract__source").element as HTMLTextAreaElement).value).toContain(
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
    expect(app?.get(".contract__name").text()).toBe("Petstore");
  });
});

describe("onglet du contrat (C5, C6, C10)", () => {
  it("présente les opérations groupées par tag, toutes cochées", async () => {
    await setup(true);
    await openContract(app as AppWrapper);

    expect(app?.get(".contract__version").text()).toBe("Contrat v1.0.0");
    expect(app?.get(".contract__kind").text()).toBe("OpenAPI 3.0.3");
    expect(app?.findAll(".group__title").map((t) => t.text())).toEqual(["animaux", "Sans tag"]);
    expect(operationRows(app as AppWrapper)).toEqual([
      "GET /pets Lister les animaux",
      "POST /pets Créer un animal",
      "GET /health Santé",
    ]);
    expect(app?.get(".contract__coverage").text()).toBe("3 opérations · 0 avec requête");
    expect(
      app
        ?.findAll("button")
        .find((b) => b.text().startsWith("Créer les requêtes"))
        ?.text(),
    ).toBe("Créer les requêtes (3)");
  });

  it("crée les requêtes cochées, renseigne baseUrl, puis ne propose plus que les autres", async () => {
    const { core } = await setup(true);
    await openContract(app as AppWrapper);

    await app?.get('[aria-label="Créer la requête de GET /health"]').trigger("change");
    await click(app as AppWrapper, ".contract__actions button", "Créer les requêtes (2)");

    expect(core.calls.find((c) => c.cmd === "contract_generate")?.args).toEqual({
      project: BOUTIQUE_TESTS,
      path: "contracts/petstore.yaml",
      operations: ["GET /pets", "POST /pets"],
      environment: "Local",
    });
    expect(app?.get(".toast").text()).toBe(
      "2 requêtes créées sous le contrat « Petstore ». baseUrl de « Local » : http://127.0.0.1:8080.",
    );
    expect(app?.get(".contract__coverage").text()).toBe("3 opérations · 2 avec requête");
    expect(app?.findAll(".op__open")).toHaveLength(2);
    expect(app?.get(".contract__actions").text()).toContain("Créer les requêtes (0)");
    // Les requêtes créées apparaissent sous le contrat, qui se déplie, pas dans le référentiel
    // de tests (RC7).
    expect(app?.get('[aria-label="Replier le contrat Petstore"]').attributes("aria-expanded")).toBe(
      "true",
    );
    expect(app?.find('[aria-label="GET /pets"], [aria-label^="GET /pets,"]').exists()).toBe(true);
    expect(app?.findAll('[role="treeitem"]').some((i) => i.text().includes("Petstore"))).toBe(
      false,
    );

    // Cocher à nouveau l'opération restante : une seule requête de plus.
    await app?.get('[aria-label="Créer la requête de GET /health"]').trigger("change");
    expect(app?.get(".contract__actions").text()).toContain("Créer les requêtes (1)");
  });

  it("ouvre la requête liée, qui renvoie au contrat (C7)", async () => {
    const { core } = await setup(true);
    await openContract(app as AppWrapper);
    await click(app as AppWrapper, ".contract__actions button", "Créer les requêtes");

    await app?.get('[aria-label="Ouvrir la requête de GET /pets"]').trigger("click");
    await flushPromises();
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
    expect(app?.get(".contract__name").text()).toBe("Petstore");
    expect(core.calls.filter((c) => c.cmd === "layout_open_selection").at(-1)?.args).toEqual({
      content: { kind: "contract", projectId: BOUTIQUE_TESTS, path: "contracts/petstore.yaml" },
    });
  });

  it("délie la requête du contrat (R8)", async () => {
    const { core } = await setup(true);
    await openContract(app as AppWrapper);
    await click(app as AppWrapper, ".contract__actions button", "Créer les requêtes");
    await app?.get('[aria-label="Ouvrir la requête de GET /pets"]').trigger("click");
    await flushPromises();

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
    expect(app?.get(".contract__run").attributes("disabled")).toBeDefined();

    await click(app as AppWrapper, ".contract__actions button", "Créer les requêtes");
    // S3 : tout créé, « Créer les requêtes » disparaît (pas de bouton plein à « (0) ») ; X8 :
    // « ▶ Exécuter » reste à sa place, précédé de la pastille d'environnement.
    expect(app?.findAll("button").some((b) => b.text().startsWith("Créer les requêtes"))).toBe(
      false,
    );
    const title = app?.get(".contract__title");
    expect(title?.find(".env-chip, [aria-label^='Environnement de boutique-tests']").exists()).toBe(
      true,
    );
    expect(title?.get(".contract__run").text()).toBe("▶ Exécuter (3)");
    expect(title?.get(".contract__run").attributes("title")).toBe(
      "Exécuter les requêtes du contrat sur Local",
    );
    await click(app as AppWrapper, ".contract__run");

    expect(core.calls.find((c) => c.cmd === "contract_run")?.args).toEqual({
      project: BOUTIQUE_TESTS,
      path: "contracts/petstore.yaml",
      environment: "Local",
      confirmed: false,
    });
    expect(app?.get(".run__title").text()).toContain("Contrats de service / Petstore /");
    expect(app?.findAll(".run__item")).toHaveLength(3);
  });
});

describe("contrat selon 3.1-e et 3.1-g", () => {
  it("3.1-e : le chemin du fichier est hors de l'en-tête, en infobulle du nom", async () => {
    await setup(true);
    await openContract(app as AppWrapper);
    const name = app?.get(".contract__name");
    expect(name?.text()).toBe("Petstore");
    expect(name?.attributes("title")).toBe("contracts/petstore.yaml");
    expect(app?.get(".contract__title").text()).not.toContain("contracts/petstore.yaml");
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
    expect(app?.findAll(".op")).toHaveLength(16);
    await filter?.setValue("créer");
    expect(operationRows(app as AppWrapper)).toEqual(["POST /res3 Créer un panier"]);
    await filter?.setValue("GET #paniers");
    expect(operationRows(app as AppWrapper)).toEqual([
      "GET /res0 Ressource 0",
      "GET /res2 Ressource 2",
    ]);
    await filter?.setValue("introuvable");
    expect(app?.get(".contract__hint").text()).toBe("Aucune opération ne correspond au filtre.");
    // Au clavier : Échap vide le filtre.
    await filter?.trigger("keydown", { key: "Escape" });
    await flushPromises();
    expect(app?.findAll(".op")).toHaveLength(16);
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
    await click(app as AppWrapper, ".contract__actions button", "Créer les requêtes");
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
    await click(app, ".contract__actions button", "Créer les requêtes");
    await click(app, ".contract__run");
    expect(core.commands()).not.toContain("contract_run");
    const toast = app.get(".toast");
    expect(toast.text()).toContain("Aucun environnement actif");
    expect(toast.findAll("button").some((b) => b.text() === "Environnements")).toBe(true);
  });

  it("3.1-g : la conformité est écrite une fois, à droite, avec « Voir l'opération »", async () => {
    const { core } = await setup(true);
    await openContract(app as AppWrapper);
    await click(app as AppWrapper, ".contract__actions button", "Créer les requêtes");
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
    await click(app as AppWrapper, ".contract__run");

    // S4 : la ligne en échec ne répète pas « conformité au contrat ».
    const line = app?.get(".run__item--failed");
    expect(line?.text()).toContain("headers.Location : absent");
    expect(line?.text()).not.toContain("conformité au contrat");
    const side = app?.get(".run__side");
    expect(side?.get(".run__conformity").text()).toContain("Conformité au contrat");
    expect(side?.get(".run__conformity").text()).toContain("✕ headers.Location : absent");

    // « Voir l'opération » : l'onglet du contrat, l'opération marquée et focalisée.
    await click(app as AppWrapper, ".run__side button", "Voir l'opération");
    const row = app?.get('.op[aria-current="true"]');
    expect(row?.attributes("data-operation")).toBe("POST /pets");
    expect(document.activeElement).toBe(row?.element);
  });

  it("3.1-g : une ligne conforme le dit à droite", async () => {
    const { core } = await setup(true);
    await openContract(app as AppWrapper);
    await click(app as AppWrapper, ".contract__actions button", "Créer les requêtes");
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
    await click(app as AppWrapper, ".contract__run");
    await click(app as AppWrapper, ".run__name", "Santé");
    expect(app?.get(".run__conformity").text()).toContain("✓ Conforme");
  });
});

describe("source et suppression (C9, C11)", () => {
  it("enregistre une source lisible, refuse une source illisible", async () => {
    const { core } = await setup(true);
    await openContract(app as AppWrapper);
    await click(app as AppWrapper, ".contract__tab", "Source");
    const source = app?.get(".contract__source");

    await source?.setValue("pas un contrat");
    expect(app?.get('.contract__tab[aria-selected="true"]').text()).toContain("●");
    await click(app as AppWrapper, ".contract__actions button", "Enregistrer");
    expect(app?.get(".contract__panel [role='alert']").text()).toContain("pas un contrat lisible");

    await source?.setValue(PETSTORE_SOURCE.replace("1.0.0", "1.1.0"));
    await source?.trigger("keydown", { key: "s", ctrlKey: true });
    await flushPromises();
    expect(core.calls.filter((c) => c.cmd === "contract_save")).toHaveLength(2);
    expect(app?.find(".contract__panel [role='alert']").exists()).toBe(false);
    expect(app?.get(".contract__version").text()).toBe("Contrat v1.1.0");
    expect(app?.get(".contract-row__version").text()).toBe("1.1.0");
  });

  it("une source illisible n'est pas perdue à la fermeture de l'onglet", async () => {
    await setup(true);
    await openContract(app as AppWrapper);
    await click(app as AppWrapper, ".contract__tab", "Source");
    await app?.get(".contract__source").setValue("pas un contrat");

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
    await click(app as AppWrapper, '[role="menuitem"]', "Mettre à la corbeille");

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
