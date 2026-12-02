import { clearMocks } from "@tauri-apps/api/mocks";
import { flushPromises } from "@vue/test-utils";
import { afterEach, describe, expect, it } from "vitest";

import { EVENTS } from "@/lib/ipc";
import { AUTOSAVE_MS } from "@/stores/workbench";

import type { FakeCore } from "../fakeCore";
import { PETSTORE_OPERATIONS, PETSTORE_SOURCE } from "../fakeContracts";
import { BOUTIQUE_TESTS } from "../fixtures";
import type { AppWrapper } from "../mountApp";
import { click, openProject } from "../workbench/helpers";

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
    // AM24 (3.1-e) : la version en pastille « v1.0.0 ».
    expect(app?.get(".contract-row__version").text()).toBe("v1.0.0");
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
    await click(app as AppWrapper, ".editor__tab", "Assertions");
    const selects = app?.findAll(".assertion select") ?? [];
    expect(selects.map((s) => (s.element as HTMLSelectElement).value)).toEqual([
      "lessThan",
      "equals",
    ]);
    expect(app?.get(".assertion--contract").text()).toContain("conforme au contrat");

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
    expect(app?.get(".editor__saved").text()).toContain("Modifications en attente");
    expect(document.body.textContent).toContain("n'est plus liée au contrat.");

    await new Promise((resolve) => setTimeout(resolve, AUTOSAVE_MS + 50));
    await flushPromises();
    const saved = core.calls.filter((c) => c.cmd === "request_save").at(-1)?.args as {
      request: Record<string, unknown>;
    };
    expect(saved.request).not.toHaveProperty("contract");

    // « Annuler » la relie de nouveau.
    const undo = [...document.querySelectorAll<HTMLButtonElement>(".toast button")].find(
      (b) => b.textContent.trim() === "Annuler",
    );
    undo?.click();
    await flushPromises();
    expect(app?.get(".editor__contract").text()).toBe("Petstore · GET /pets");
  });

  it("exécute les requêtes du contrat (C10)", async () => {
    const { core } = await setup(true);
    await openContract(app as AppWrapper);
    const run = app
      ?.findAll(".contract__actions button")
      .find((b) => b.text().includes("Exécuter"));
    expect(run?.attributes("disabled")).toBeDefined();

    await click(app as AppWrapper, ".contract__actions button", "Créer les requêtes");
    await click(app as AppWrapper, ".contract__actions button", "▶ Exécuter (3)");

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
    expect(app?.get(".contract-row__version").text()).toBe("v1.1.0");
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
