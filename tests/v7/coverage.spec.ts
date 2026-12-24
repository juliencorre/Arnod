/**
 * V7 lot B2 : liens, « Couvre », couverture et import des exigences (docs/plan-v7.md, EX1, EX3,
 * EX4 ; écrans 6.2-b quinquies, 6.2-c, 6.2-d et « Importer (CSV) » de 6.2-a), sur le faux cœur.
 * Les règles sont testées côté Rust (`core/src/recette/req_links_tests.rs`).
 */
import { clearMocks } from "@tauri-apps/api/mocks";
import { flushPromises, mount } from "@vue/test-utils";
import { createPinia } from "pinia";
import { afterEach, describe, expect, it } from "vitest";

import CoversField from "@/components/recette/CoversField.vue";
import { useWorkbenchStore } from "@/stores/workbench";

import { installFakeCore, type FakeCore } from "../fakeCore";
import { boutique } from "../fakeRecette";
import { boutiqueRequirements, boutiqueRequirementTests } from "../fakeRequirements";
import { BOUTIQUE_TESTS, boutiqueSnapshot } from "../fixtures";
import { type AppWrapper } from "../mountApp";
import { openProject } from "../workbench/helpers";

let wrapper: AppWrapper | undefined;

afterEach(() => {
  wrapper?.unmount();
  wrapper = undefined;
  clearMocks();
  document.body.innerHTML = "";
});

async function withRequirements(): Promise<{ app: AppWrapper; core: FakeCore }> {
  const opened = await openProject((c) => {
    c.recette.products[BOUTIQUE_TESTS] = [boutique()];
    boutiqueRequirements(c.requirements, BOUTIQUE_TESTS);
    boutiqueRequirementTests(c.workbench);
  });
  wrapper = opened.app;
  await flushPromises();
  return opened;
}

async function click(app: AppWrapper, selector: string, text: string): Promise<void> {
  const found = app.findAll(selector).find((b) => b.text().trim().startsWith(text));
  if (!found) throw new Error(`« ${text} » introuvable dans ${selector}`);
  await found.trigger("click");
  await flushPromises();
}

function dialog(): HTMLElement {
  const d = document.querySelector<HTMLElement>("#requirement-link-dialog");
  if (!d) throw new Error("fenêtre absente");
  return d;
}

async function submit(label: string): Promise<void> {
  const button = [...document.querySelectorAll<HTMLButtonElement>("dialog[open] button")].find(
    (b) => b.textContent.trim().startsWith(label),
  );
  if (!button) throw new Error(`bouton « ${label} » introuvable`);
  button.click();
  await flushPromises();
}

async function openRequirement(app: AppWrapper, id: string): Promise<void> {
  await click(app, ".reqs__row--all", "Toutes les exigences");
  await click(app, ".reqtab__id", id);
}

function links(core: FakeCore, test: string): string[] | undefined {
  return core.requirements.links[BOUTIQUE_TESTS]?.get(test);
}

/** Crée « Paiement 4 fois » depuis C1 d'EX-PAI-012 : le test s'ouvre, déjà lié. */
async function createFromCriterion(app: AppWrapper): Promise<string> {
  await openRequirement(app, "EX-PAI-012");
  await click(app, ".req__add", "+ Test");
  const name = dialog().querySelector<HTMLInputElement>("input[type='text']");
  if (!name) throw new Error("nom absent");
  name.value = "Paiement 4 fois";
  name.dispatchEvent(new Event("input"));
  await flushPromises();
  await submit("Créer et ouvrir");
  return "paiements/plusieurs-fois/Paiement 4 fois";
}

describe("exigences : créer et lier un test (6.2-b quinquies, EX3)", () => {
  it("« + Test » d'un critère propose nom, critère coché, dossier des autres tests ; crée et ouvre", async () => {
    const { app, core } = await withRequirements();
    await openRequirement(app, "EX-PAI-012");
    await click(app, ".req__add", "+ Test");
    const d = dialog();
    expect(d.closest("dialog")?.textContent).toContain("Pour EX-PAI-012");
    const checked = [...d.querySelectorAll<HTMLInputElement>("input[type='checkbox']:checked")];
    expect(checked).toHaveLength(1);
    expect(d.textContent).toContain("Version métier");
    expect(d.textContent).toContain("POST /payments");
    const select = d.querySelector<HTMLSelectElement>("select");
    expect(select?.value).toBe("paiements/plusieurs-fois");
    const name = d.querySelector<HTMLInputElement>("input[type='text']");
    if (!name) throw new Error("nom absent");
    name.value = "Paiement 4 fois";
    name.dispatchEvent(new Event("input"));
    await flushPromises();
    await submit("Créer et ouvrir");
    expect(links(core, "paiements/plusieurs-fois/Paiement 4 fois")).toEqual(["exig:EX-PAI-012#C1"]);
    expect(core.recette.testVersions.get("paiements/plusieurs-fois/Paiement 4 fois")).toBe(
      "boutique-v3",
    );
    expect(document.body.textContent).toContain("Test « Paiement 4 fois » créé, lié à EX-PAI-012.");
    expect(app.find(".covers").text()).toContain("EX-PAI-012 · C1");
  });

  it("sans endpoint concerné, la première étape ne se demande pas : le test s'ouvre vide", async () => {
    const { app, core } = await withRequirements();
    await openRequirement(app, "EX-SEC-007");
    await click(app, ".req__add", "+ Créer un test");
    expect(dialog().querySelector('input[type="radio"]')).toBeNull();
    await submit("Créer et ouvrir");
    const created = core.calls.find((c) => c.cmd === "recette_requirement_test_create");
    expect(created?.args).toMatchObject({
      id: "EX-SEC-007",
      test: { criteria: ["C2"], endpoint: null },
    });
  });

  it("« + Lier un test » choisit un test existant et ses critères", async () => {
    const { app, core } = await withRequirements();
    await openRequirement(app, "EX-PAI-012");
    await click(app, ".req__add", "+ Lier un test");
    const option = [...dialog().querySelectorAll<HTMLElement>("[role='option']")].find((o) =>
      o.textContent.includes("Créer une commande"),
    );
    if (!option) throw new Error("test absent de la liste");
    option.click();
    await flushPromises();
    const c4 = [...dialog().querySelectorAll<HTMLLabelElement>("label")].find((l) =>
      l.textContent.includes("C4"),
    );
    c4?.querySelector("input")?.click();
    await flushPromises();
    await submit("Lier");
    expect(links(core, "commandes/Créer une commande")).toContain("exig:EX-PAI-012#C4");
    expect(app.text()).toContain("4 sur 4 couverts");
  });
});

describe("exigences : « Couvre » d'un test (6.2-c, EX3)", () => {
  it("ajoute une exigence ou un critère au clavier, retire un lien par ×", async () => {
    const { app, core } = await withRequirements();
    const test = await createFromCriterion(app);
    await click(app, ".covers__add", "+ Exigence");
    const input = app.find<HTMLInputElement>(".covers input[role='combobox']");
    expect(app.find(".covers__note").text()).toBe("");
    const listed = app.findAll(".covers__option").map((o) => o.text());
    expect(listed.some((t) => t.includes("EX-SEC-011"))).toBe(true);
    expect(listed.some((t) => t.includes("EX-PAI-008"))).toBe(false); // terminée en v2
    // Rien ne correspond : la raison se dit alors seulement.
    await input.setValue("introuvable");
    expect(app.findAll(".covers__option")).toHaveLength(1); // « Créer »
    expect(app.find(".covers__note").text()).toBe(
      "Aucune exigence de Boutique en vigueur en v3 (version métier du test) ne correspond.",
    );
    await input.setValue("non modifiable");
    expect(app.findAll(".covers__option")).toHaveLength(2); // l'exigence, puis « Créer »
    expect(app.find(".covers__note").text()).toBe("");
    await input.trigger("keydown", { key: "Enter" });
    await flushPromises();
    expect(links(core, test)).toContain("exig:EX-SEC-011");
    expect(app.find(".covers").text()).toContain("EX-SEC-011");

    await click(app, ".covers__add", "+ Exigence");
    const again = app.find<HTMLInputElement>(".covers input[role='combobox']");
    await again.setValue("Lecture refusée");
    await again.trigger("keydown", { key: "ArrowDown" });
    await again.trigger("keydown", { key: "ArrowUp" });
    await again.trigger("keydown", { key: "Enter" });
    await flushPromises();
    expect(links(core, test)).toContain("exig:EX-SEC-007#C2");

    await app.find("[aria-label='Ne plus couvrir EX-SEC-011']").trigger("click");
    await flushPromises();
    expect(links(core, test)).not.toContain("exig:EX-SEC-011");
  });

  it("Échap ferme la recherche ; « + Créer une exigence » ouvre la fiche puis lie le test", async () => {
    const { app, core } = await withRequirements();
    const test = await createFromCriterion(app);
    await click(app, ".covers__add", "+ Exigence");
    await app.find(".covers input[role='combobox']").trigger("keydown", { key: "Escape" });
    expect(app.find(".covers input[role='combobox']").exists()).toBe(false);
    await click(app, ".covers__add", "+ Exigence");
    await app.find(".covers__create").trigger("mousedown");
    await flushPromises();
    expect(app.find(".req .state-tag").text()).toBe("Nouvelle");
    const id = (app.find(".req__form input.req__mono").element as HTMLInputElement).value;
    await app.find(".req__entry").setValue("Échéancier envoyé par courriel");
    await app.find(".req__form").trigger("submit");
    await flushPromises();
    expect(core.requirements.projects[BOUTIQUE_TESTS]?.entries.has(id)).toBe(true);
    expect(links(core, test)).toContain(`exig:${id}`);
  });
});

describe("« Couvre » dans un projet sans exigence (docs/plan-creer-en-glissant.md, CG10)", () => {
  async function openClients(setup?: (core: FakeCore) => void): Promise<AppWrapper> {
    const { app } = await openProject(setup);
    wrapper = app;
    await flushPromises();
    await click(app, '[role="treeitem"]', "Clients");
    expect(app.find("main .test").exists()).toBe(true);
    return app;
  }

  it("ni « Couvre » ni « + Exigence » dans le test, ni dans son étape", async () => {
    const app = await openClients();
    expect(app.find(".covers").exists()).toBe(false);
    await app
      .findAll('[role="treeitem"]')
      .find((r) => r.text().includes("Créer"))
      ?.trigger("click");
    await flushPromises();
    expect(app.find(".editor").exists()).toBe(true);
    expect(app.find(".covers").exists()).toBe(false);
    expect(app.text()).not.toContain("+ Exigence");
  });

  it("« Afficher » de « Plus » les fait paraître", async () => {
    const app = await openClients();
    await click(app, ".more__toggle", "Plus");
    await app.get('[aria-label="Afficher Exigences"]').trigger("click");
    await flushPromises();
    expect(app.get(".covers").text()).toContain("Couvre");
    expect(app.get(".covers__add").text()).toBe("+ Exigence");
  });

  it("un lien déjà écrit reste montré, pour l'ouvrir ou le retirer", async () => {
    const app = await openClients((core) => {
      (core.requirements.links[BOUTIQUE_TESTS] ??= new Map()).set("Clients", ["exig:EX-CMD-001"]);
    });
    expect(app.get(".covers").text()).toContain("EX-CMD-001");
  });

  it("sans la barre latérale (fenêtre détachée), les exigences sont lues", async () => {
    const core = installFakeCore(boutiqueSnapshot());
    core.recette.products[BOUTIQUE_TESTS] = [boutique()];
    boutiqueRequirements(core.requirements, BOUTIQUE_TESTS);
    boutiqueRequirementTests(core.workbench);
    const pinia = createPinia();
    const field = mount(CoversField, {
      props: { projectId: BOUTIQUE_TESTS, test: "commandes/Créer une commande" },
      global: { plugins: [pinia] },
    });
    await useWorkbenchStore(pinia).loadProject(BOUTIQUE_TESTS);
    await flushPromises();
    expect(field.text()).toContain("+ Exigence");
    field.unmount();
  });
});

describe("exigences : couverture d'une version (6.2-d, EX4)", () => {
  it("chiffres, par type, priorités ; « Exporter la couverture »", async () => {
    const { app, core } = await withRequirements();
    await click(app, ".reqs__row--all", "Toutes les exigences");
    await click(app, ".reqtab__mode", "Couverture");
    const cov = app.find(".cov");
    expect(cov.text()).toContain("sans test");
    expect(cov.findAll(".cov__type-name").map((t) => t.text())).toContain("Sécurité");
    const priorities = cov.findAll(".cov__item").map((i) => i.text());
    expect(priorities[0]).toContain("EX-SEC-011");
    await click(app, ".reqtab .page-bar button", "⋯");
    await click(app, "[role='menuitem']", "Exporter la couverture");
    expect(core.requirements.exported).toBe("couverture-boutique-boutique-v3.csv");
  });

  it("les modes Liste et Couverture se suivent au clavier", async () => {
    const { app } = await withRequirements();
    await click(app, ".reqs__row--all", "Toutes les exigences");
    const modes = app.findAll(".reqtab__mode");
    await modes[0]?.trigger("keydown", { key: "ArrowRight" });
    await flushPromises();
    expect(app.find(".reqtab__mode[aria-selected='true']").text()).toBe("Couverture");
    expect(app.find(".cov").exists()).toBe(true);
  });
});

describe("exigences : « Importer (CSV) » (6.2-a, EX1)", () => {
  it("aperçu, lignes refusées, import puis « Annuler »", async () => {
    const { app, core } = await withRequirements();
    core.requirements.csv = {
      file: "exigences.csv",
      rows: [
        { id: "EX-PAI-020", title: "Payer par virement", folder: "Paiement" },
        { title: "Reçu envoyé par courriel", folder: "Paiement" },
        { id: "EX-PAI-010", title: "Déjà là" },
      ],
    };
    await click(app, ".reqs__row--all", "Toutes les exigences");
    await click(app, ".reqtab .page-bar button", "⋯");
    await click(app, "[role='menuitem']", "Importer (CSV)");
    const d = dialog();
    expect(d.querySelectorAll(".lnk__table tbody tr")).toHaveLength(3);
    expect(d.querySelectorAll(".lnk__refused")).toHaveLength(1);
    await submit("Importer 2 exigences");
    const has = (id: string) => core.requirements.projects[BOUTIQUE_TESTS]?.entries.has(id);
    expect(has("EX-PAI-020")).toBe(true);
    expect(document.body.textContent).toContain("2 exigences importées.");
    await click(app, ".toast button", "Annuler");
    expect(has("EX-PAI-020")).toBe(false);
  });
});
