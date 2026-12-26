/**
 * Page d'un test (docs/plan-test-une-page.md ; docs/plan-v4.md, lots A et B), sur le faux cœur : la
 * barre (PT1, PT14), les étapes en liste (PT2, 4.3-a), l'étape choisie dans la même page (PT3 à PT5,
 * 4.3-c), « + Étape | ▾ » et « + » entre deux étapes (PT6, PT7, 4.3-e), le schéma et l'insertion sur
 * un lien (PT11, 4.3-b bis), le chemin suivi après exécution (4.3-d).
 */
import { clearMocks } from "@tauri-apps/api/mocks";
import { flushPromises } from "@vue/test-utils";
import { afterEach, describe, expect, it } from "vitest";

import { AUTOSAVE_MS, useWorkbenchStore } from "@/stores/workbench";
import type { Flow } from "@/types/ipc";

import { PETSTORE_OPERATIONS, PETSTORE_SOURCE } from "../fakeContracts";
import { installFakeCore, type FakeCore } from "../fakeCore";
import { tab, zonesIn } from "../fakeWindows";
import { newRequest } from "../fakeWorkbench";
import { BOUTIQUE_TESTS, boutiqueSnapshot } from "../fixtures";
import { type AppWrapper, mountApp } from "../mountApp";
import { click, openEditorTab, openProject } from "../workbench/helpers";

let app: AppWrapper | undefined;

/** Application montée par le test en cours. */
function page(): AppWrapper {
  if (!app) throw new Error("application non montée");
  return app;
}

afterEach(() => {
  app?.unmount();
  app = undefined;
  clearMocks();
  document.body.innerHTML = "";
});

/** « Clients » : créer, puis une condition sur le statut, lister si oui, fin en échec sinon. */
const FLOW: Flow = {
  onFailure: "stop",
  steps: [
    { id: "r:creer.yml", name: "", kind: "request", file: "creer.yml" },
    {
      id: "c",
      name: "Client créé ?",
      kind: "condition",
      check: { target: "status", operator: "equals", value: 201 },
      next: "r:lister.yml",
      otherwise: "fail",
    },
    { id: "r:lister.yml", name: "", kind: "request", file: "lister.yml" },
  ],
};

async function openTest(setup?: (core: FakeCore) => void): Promise<FakeCore> {
  let core: FakeCore;
  ({ app, core } = await openProject((c) => {
    c.workbench.flows.set("Clients", structuredClone(FLOW));
    setup?.(c);
  }));
  await click(app, '[role="treeitem"]', "Clients");
  return core;
}

function wait(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** Schéma du dernier enregistrement, une fois son délai passé. */
async function savedFlow(core: FakeCore): Promise<Flow> {
  await wait(AUTOSAVE_MS + 50);
  await flushPromises();
  return core.calls.filter((c) => c.cmd === "flow_save").at(-1)?.args.flow as Flow;
}

/** Texte d'un élément, espaces ramenés à un seul. */
function flat(text: string): string {
  return text.replace(/\s+/g, " ").trim();
}

const TEST_MENU = "Actions du test Clients";

/** Ouvre le « ⋯ » nommé `label` et rend ses entrées. */
async function menuOf(label: string): Promise<string[]> {
  await click(page(), `[aria-label="${label}"][aria-haspopup="menu"]`);
  return page()
    .findAll(`[role="menu"][aria-label="${label}"] > .menu__item .menu__label`)
    .map((item) => item.text());
}

/** Choisit une entrée du « ⋯ » du test. */
async function pickInMenu(entry: string): Promise<void> {
  await menuOf(TEST_MENU);
  await click(page(), '[role="menuitem"]', entry);
}

/** Étape choisie : son numéro et son nom, dans la liste. */
function current(): string {
  const row = page().get('.steps [aria-current="true"]');
  return row.attributes("aria-label") ?? "";
}

/** Choisit une étape de la liste d'après son nom. */
async function choose(name: string): Promise<void> {
  await click(page(), ".step__name", name);
}

/** Insère une nature sur le « + » trouvé par `selector`. */
async function insertOn(selector: string, text: string): Promise<void> {
  await page().get(selector).trigger("click");
  await flushPromises();
  const input = page().get(".picker__input");
  await input.setValue(text);
  await input.trigger("keydown", { key: "Enter" });
  await flushPromises();
}

describe("les étapes d'un test, en liste (PT2, 4.3-a)", () => {
  it("dit de chaque étape son numéro, son nom, ce qu'elle fait et où elle va", async () => {
    await openTest((c) => {
      const created = c.workbench.requests.get("Clients/creer.yml");
      if (created)
        created.extractions = [
          { name: "clientId", source: "body.id", enabled: true, scope: "runtime" },
        ];
    });
    const list = page().get('ol[aria-label="Étapes du test"]');
    expect(list.findAll(".step__number").map((n) => n.text())).toEqual(["1", "2", "3"]);
    expect(list.findAll(".step__name").map((n) => n.text())).toEqual([
      "Créer",
      "Client créé ?",
      "Lister",
    ]);
    expect(list.findAll(".summary").map((s) => flat(s.text()))).toEqual([
      "POST /",
      "Condition status = 201",
      "GET /clients",
    ]);
    // Ce qu'elle donne aux suivantes, et ses suites quand elle en a deux.
    expect(list.findAll(".step__pills").map((p) => flat(p.text()))).toEqual([
      "→ clientId",
      "oui → 3 non → Fin en échec",
    ]);
  });

  it("↑ ↓, Début et Fin passent d'une étape à l'autre ; une seule est dans l'ordre de tabulation", async () => {
    await openTest();
    expect(current()).toBe("Étape 1 : Créer");
    const row = (): Element | null => document.activeElement;
    page().get<HTMLElement>('[data-step="r:creer.yml"]').element.focus();
    const press = async (key: string): Promise<void> => {
      row()?.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }));
      await flushPromises();
    };
    await press("ArrowDown");
    expect(current()).toBe("Étape 2 : Client créé ?");
    expect(row()?.getAttribute("data-step")).toBe("c");
    await press("End");
    expect(current()).toBe("Étape 3 : Lister");
    await press("Home");
    expect(current()).toBe("Étape 1 : Créer");
    expect(
      page()
        .findAll(".steps .step__row")
        .map((r) => r.attributes("tabindex")),
    ).toEqual(["0", "-1", "-1"]);
  });

  it("Alt+↑ et Alt+↓ la déplacent ; le brouillon s'enregistre seul (R8)", async () => {
    const core = await openTest();
    const row = page().get('[data-step="r:lister.yml"]');
    await row.trigger("keydown", { key: "ArrowUp", altKey: true });
    expect((await savedFlow(core)).steps.map((s) => s.id)).toEqual([
      "r:creer.yml",
      "r:lister.yml",
      "c",
    ]);
    // La même chose sans clavier ni glisser : « Monter » et « Descendre » du « ⋯ » de l'étape.
    await choose("Client créé ?");
    const entries = await menuOf("Actions de l'étape Client créé ?");
    expect(entries).toEqual(["Renommer", "Monter", "Descendre", "Supprimer l'étape"]);
    await click(page(), '[role="menuitem"]', "Monter");
    expect((await savedFlow(core)).steps.map((s) => s.id)).toEqual([
      "r:creer.yml",
      "c",
      "r:lister.yml",
    ]);
  });
});

describe("la barre du test (PT1, PT14 ; T5, T9, T10)", () => {
  it("son dossier, son nom, « ⋯ » puis un seul bouton plein : « ▶ Exécuter » (R3)", async () => {
    const core = await openTest();
    const bar = page().get(".test__bar");
    expect(bar.get(".test__crumb").text()).toBe("Référentiel de tests ›");
    const buttons = bar.findAll("button");
    expect(buttons.at(-1)?.text()).toBe("▶ Exécuter le test");
    expect(buttons.at(-2)?.attributes("aria-label")).toBe(TEST_MENU);
    expect(page().findAll(".test .button--primary")).toHaveLength(1);
    expect(buttons.at(-1)?.classes()).toContain("button--primary");
    // « Envoyer » de l'étape montrée est en contour.
    expect(page().get(".test .editor__send").classes()).not.toContain("button--primary");

    // Le titre se valide par Entrée, par la même commande que « Renommer » (T5) ; l'onglet et ses
    // étapes suivent, sans relire la page.
    const title = bar.get<HTMLInputElement>(".test__title input");
    expect(title.attributes("aria-label")).toBe("Nom du test");
    expect(title.element.value).toBe("Clients");
    await title.setValue("Clients VIP");
    await title.trigger("keydown", { key: "Enter" });
    await title.trigger("blur");
    await flushPromises();
    expect(core.calls.find((c) => c.cmd === "tree_rename")?.args).toMatchObject({
      path: "Clients",
      name: "Clients VIP",
    });
    expect(page().get(".zone__tab--active").text()).toContain("Clients VIP");
    expect(
      page()
        .findAll(".step__name")
        .map((n) => n.text()),
    ).toEqual(["Créer", "Client créé ?", "Lister"]);
  });

  it("« ⋯ » range le reste, chaque commande sous son nom", async () => {
    const core = await openTest();
    expect(await menuOf(TEST_MENU)).toEqual([
      "Voir en schéma",
      "Propriétés",
      "Qualité",
      "Étiquettes…",
      "Si une étape échoue",
      "Copier la commande",
    ]);
    await click(page(), '[role="menuitem"]', "Copier la commande");
    expect(core.calls.some((c) => c.cmd === "cli_command")).toBe(true);
  });

  it("les étiquettes s'y ajoutent sur place et s'écrivent dans son dossier (T9)", async () => {
    const core = await openTest();
    expect(page().find(".test__tags input").exists()).toBe(false);
    await pickInMenu("Étiquettes…");
    const input = page().get<HTMLInputElement>(".test__tags input");
    expect(document.activeElement).toBe(input.element);
    await input.setValue("parcours");
    await input.trigger("keydown", { key: "Enter" });
    await flushPromises();
    expect(core.calls.find((c) => c.cmd === "tree_set_folder_tags")?.args).toMatchObject({
      path: "Clients",
      tags: ["parcours"],
    });
  });

  it("« Propriétés » et « Qualité » prennent la place des étapes, « ‹ Étapes » y ramène", async () => {
    await openTest();
    await pickInMenu("Propriétés");
    expect(page().get(".test__page-title").text()).toBe("Propriétés");
    expect(page().find(".test .props").exists()).toBe(true);
    expect(page().find(".test .steps").exists()).toBe(false);
    // La barre reste : le test s'exécute de là.
    expect(page().get(".test__bar").text()).toContain("Exécuter");
    await click(page(), ".test button", "‹ Étapes");
    expect(document.activeElement?.getAttribute("data-step")).toBe("r:creer.yml");
    await pickInMenu("Qualité");
    expect(page().get(".test__page-title").text()).toBe("Qualité");
  });

  it("« Si une étape échoue » se choisit dans « ⋯ »", async () => {
    const core = await openTest();
    await pickInMenu("Si une étape échoue");
    const choices = page().findAll('.menu__list--sub [role="menuitemradio"]');
    expect(choices.map((c) => c.get(".menu__label").text())).toEqual([
      "Arrêter le test",
      "Continuer",
    ]);
    expect(choices.map((c) => c.attributes("aria-checked"))).toEqual(["true", "false"]);
    await choices[1]?.trigger("click");
    expect((await savedFlow(core)).onFailure).toBe("continue");
  });

  it("« ▶ Exécuter » reste dans la page : code sur les étapes, verdict en lien vers le run (E9)", async () => {
    const core = await openTest((c) => {
      c.workbench.now = Date.now();
    });
    const tabsBefore = page().findAll(".zone__tab-button").length;
    await click(page(), ".test button", "Exécuter le test");
    expect(core.calls.find((c) => c.cmd === "run_start")?.args).toMatchObject({
      folder: "Clients",
    });
    // Le run ne remplace pas la page du test et n'ouvre pas d'onglet.
    expect(page().findAll(".zone__tab-button")).toHaveLength(tabsBefore);
    expect(page().find(".test").exists()).toBe(true);
    expect(page().findAll(".step__mark")[0]?.text()).toMatch(/^✓ 200/);
    const last = page().get("button.test__last");
    expect(flat(last.text())).toBe("✓ Réussi à l'instant, voir le run");
    // « ⋯ » propose aussi « Dernier run ».
    expect(await menuOf(TEST_MENU)).toContain("Dernier run");
    await page().trigger("keydown", { key: "Escape" });
    await last.trigger("click");
    await flushPromises();
    expect(page().find(".run").exists()).toBe(true);
  });

  it("sans run, la marque d'une étape porte le code de sa dernière exécution", async () => {
    await openTest((c) => {
      c.workbench.statuses["Clients/creer.yml"] = { passed: true, at: 1, httpStatus: 201 };
      c.workbench.statuses["Clients/lister.yml"] = { passed: false, at: 1 };
    });
    expect(
      page()
        .findAll(".step__mark")
        .map((m) => flat(m.text())),
    ).toEqual(["✓ 201, réussie", "✕, en échec"]);
  });

  it("sans run, une étape d'une autre nature qui a arrêté le test porte ✕ et se montre d'abord", async () => {
    await openTest((c) => {
      c.workbench.statuses["Clients/creer.yml"] = { passed: true, at: 1, httpStatus: 201 };
      c.workbench.testEnds.Clients = {
        passed: false,
        at: 2,
        failure: { step: "c", reason: "attendu 201, reçu 200" },
      };
    });
    expect(
      page()
        .findAll(".step__mark")
        .map((m) => flat(m.text())),
    ).toEqual(["✓ 201, réussie", "✕, en échec"]);
    expect(current()).toBe("Étape 2 : Client créé ?");
    expect(flat(page().get(".test__last").text())).toMatch(/^✕ En échec/);
  });
});

describe("l'étape choisie, dans la même page (PT3 à PT5, R1, R2, R5)", () => {
  it("une requête y a son éditeur et sa réponse, sans autre onglet", async () => {
    const core = await openTest();
    expect(current()).toBe("Étape 1 : Créer");
    const detail = page().get(".test__detail");
    expect(detail.get<HTMLInputElement>('[aria-label="Nom de l\'étape"]').element.value).toBe(
      "Créer",
    );
    expect(detail.get(".editor__number").text()).toBe("1");
    expect(detail.find('[role="tablist"][aria-label="Réponse"]').exists()).toBe(true);
    // Corrigée sur place, envoyée, puis le test entier : la page n'a pas changé.
    await detail.get(".editor__url").setValue("{{baseUrl}}/clients");
    await click(page(), ".test__detail button", "Envoyer");
    expect(core.calls.find((c) => c.cmd === "request_send")?.args).toMatchObject({
      path: "Clients/creer.yml",
    });
    await click(page(), ".test button", "Exécuter le test");
    expect(page().findAll(".zone__tab-button")).toHaveLength(1);
    expect(core.workbench.requests.get("Clients/creer.yml")?.url).toBe("{{baseUrl}}/clients");
  });

  it("ouverte depuis la barre latérale, une étape ouvre son test, elle choisie", async () => {
    const core = await openTest();
    const rows = (): string[] =>
      page()
        .findAll('.sidebar [role="treeitem"][aria-selected="true"]')
        .map((r) => flat(r.text()));
    // Aucune étape choisie : le test est la ligne mise en avant.
    expect(rows()).toHaveLength(1);
    expect(rows()[0]).toContain("Clients");
    await click(page(), '[role="treeitem"]', "Lister");
    expect(page().findAll(".zone__tab-button")).toHaveLength(1);
    expect(current()).toBe("Étape 3 : Lister");
    expect(rows()).toEqual(["3Lister"]);
    const call = core.calls.filter((c) => c.cmd === "layout_open_selection").at(-1);
    expect(call?.args).toMatchObject({
      content: { kind: "test", path: "Clients" },
      step: { kind: "request", path: "Clients/lister.yml" },
    });
    // Une étape d'une autre nature aussi, depuis sa ligne.
    await click(page(), '[role="treeitem"]', "Client créé ?");
    expect(current()).toBe("Étape 2 : Client créé ?");
    expect(rows()).toEqual(["2Client créé ?"]);
  });

  it("choisie, elle le reste pendant une exécution ; sinon la première en échec est montrée", async () => {
    await openTest((c) => {
      c.workbench.runStatus.set("Clients/lister.yml", "failed");
      c.workbench.runCodes.set("Clients/lister.yml", 500);
    });
    await click(page(), ".test button", "Exécuter le test");
    expect(current()).toBe("Étape 3 : Lister");
    await choose("Créer");
    await click(page(), ".test button", "Exécuter le test");
    expect(current()).toBe("Étape 1 : Créer");
  });

  it("l'onglet d'une requête qui est une étape devient celui de son test (R2)", async () => {
    // L'onglet gardé par une version d'avant : la requête y est encore seule.
    const core = installFakeCore(boutiqueSnapshot());
    core.workbench.folders.add("Clients");
    core.workbench.requests.set("Clients/creer.yml", newRequest("Créer", { method: "POST" }));
    core.workbench.requests.set("Clients/lister.yml", newRequest("Lister"));
    core.workbench.flows.set("Clients", structuredClone(FLOW));
    const main = core.windows.windows[0]?.layout;
    const zone = main ? zonesIn(main.root)[0] : undefined;
    const path = "Clients/lister.yml";
    const restored = tab({ kind: "request", projectId: BOUTIQUE_TESTS, path });
    zone?.tabs.push(restored);
    if (zone) zone.activeTab = restored.id;
    app = await mountApp();
    expect(
      page()
        .findAll(".zone__tab-button")
        .map((t) => flat(t.text())),
    ).toEqual(["TESTClients"]);
    expect(current()).toBe("Étape 3 : Lister");
  });

  it("la barre latérale montre toutes les étapes du test, numérotées comme la page", async () => {
    await openTest();
    const test = page()
      .findAll('[role="treeitem"]')
      .find((r) => r.attributes("data-path") === "Clients");
    const group = test?.element.closest("li")?.querySelector('[role="group"]');
    const steps = Array.from(group?.querySelectorAll('[role="treeitem"]') ?? []);
    // La condition a sa ligne, à son numéro, entre les deux requêtes.
    expect(steps.map((s) => s.querySelector(".row__step")?.textContent)).toEqual(["1", "2", "3"]);
    expect(steps[1]?.textContent).toContain("Client créé ?");
    expect(steps[2]?.querySelector(".row__step")?.getAttribute("aria-label")).toBe("Étape 3");
  });

  it("au clavier, une étape du test porte l'arrêt de tabulation et Gauche revient au test", async () => {
    await openTest();
    const row = (name: string) =>
      page()
        .findAll('[role="treeitem"]')
        .find((r) => r.text().includes(name));
    // Bas depuis l'étape 1 atteint la condition.
    (row("Créer")?.element as HTMLElement).focus();
    await row("Créer")?.trigger("keydown", { key: "ArrowDown" });
    expect(document.activeElement).toBe(row("Client créé ?")?.element);
    await flushPromises();
    // Elle garde l'arrêt de tabulation (Maj+Tab puis Tab y revient).
    expect(row("Client créé ?")?.attributes("tabindex")).toBe("0");
    await row("Client créé ?")?.trigger("keydown", { key: "ArrowLeft" });
    expect(document.activeElement?.getAttribute("data-path")).toBe("Clients");
  });

  it("supprimer une étape se défait par « Annuler » ; la barre latérale garde un arrêt (ER1)", async () => {
    const core = await openTest();
    const condition = (): HTMLElement | undefined =>
      page()
        .findAll('[role="treeitem"]')
        .find((r) => r.text().includes("Client créé ?"))?.element as HTMLElement | undefined;
    condition()?.focus();
    condition()?.click();
    await flushPromises();
    await menuOf("Actions de l'étape Client créé ?");
    await click(page(), '[role="menuitem"]', "Supprimer l'étape");
    expect(core.calls.find((c) => c.cmd === "flow_remove_step")?.args).toMatchObject({
      path: "Clients",
      step: "c",
    });
    expect(page().findAll(".step")).toHaveLength(2);
    expect(condition()).toBeUndefined();
    expect(page().findAll('[role="treeitem"][tabindex="0"]')).toHaveLength(1);
    // Sa voisine est montrée, et « Annuler » la rend à sa place.
    expect(current()).toBe("Étape 2 : Lister");
    expect(page().get(".toast").text()).toContain("« Client créé ? » supprimée.");
    await click(page(), ".toast button", "Annuler");
    expect(
      page()
        .findAll(".step__name")
        .map((n) => n.text()),
    ).toEqual(["Créer", "Client créé ?", "Lister"]);
    expect(current()).toBe("Étape 2 : Client créé ?");
  });
});

describe("ajouter une étape (PT6, PT7, 4.3-e) et la régler (4.3-c)", () => {
  it("« + Étape » ajoute une requête, le curseur dans son adresse", async () => {
    const core = await openTest();
    await click(page(), ".test button", "+ Étape");
    await flushPromises();
    expect(core.calls.find((c) => c.cmd === "tree_add_step")?.args).toMatchObject({
      test: "Clients",
    });
    expect(page().findAll(".step")).toHaveLength(4);
    expect(current()).toContain("Étape 4");
    expect(document.activeElement).toBe(page().get(".test__detail .editor__url").element);
  });

  it("Ctrl+N sur une étape de la barre latérale en ajoute une", async () => {
    const core = await openTest();
    const condition = page()
      .findAll('[role="treeitem"]')
      .find((r) => r.text().includes("Client créé ?"))?.element as HTMLElement;
    condition.focus();
    await flushPromises();
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "n", code: "KeyN", ctrlKey: true }));
    await flushPromises();
    expect(core.calls.find((c) => c.cmd === "tree_add_step")?.args).toMatchObject({
      test: "Clients",
    });
  });

  it("« ▾ » cherche une autre nature au clavier et ouvre sa définition", async () => {
    const core = await openTest();
    await click(page(), '.test [aria-label="Choisir une autre nature d\'étape"]');
    const input = page().get(".picker__input");
    expect(document.activeElement).toBe(input.element);
    await input.setValue("scri");
    await input.trigger("keydown", { key: "Enter" });
    await flushPromises();
    expect(core.calls.find((c) => c.cmd === "flow_add_step")?.args).toMatchObject({
      path: "Clients",
      kind: "script",
      placement: { kind: "end" },
    });
    const panel = page().get(".panel");
    expect(panel.get(".panel__number").text()).toBe("4");
    expect(panel.get(".panel__kind").text()).toBe("Script");
    expect(panel.get("dl").text()).toContain("variables du test");
    // Le code s'écrit dans la page et part à l'enregistrement.
    await panel.get(".def__code").setValue("assert(response.status === 201);");
    const script = (await savedFlow(core)).steps.at(-1);
    expect(script?.kind === "script" && script.code).toBe("assert(response.status === 201);");
  });

  it("« + » entre deux étapes qui se suivent insère à cet endroit ; Échap y ramène", async () => {
    const core = await openTest();
    // Créer → condition → Lister : deux liens qui vont à la ligne suivante.
    const plus = () => page().findAll(".steps__insert");
    expect(plus().map((b) => b.attributes("aria-label"))).toEqual([
      "Insérer une étape entre l'étape 1 et l'étape 2",
      "Insérer une étape entre l'étape 2 et l'étape 3",
    ]);
    await plus()[0]?.trigger("click");
    await flushPromises();
    const input = page().get(".picker__input");
    expect(document.activeElement).toBe(input.element);
    await input.trigger("keydown", { key: "Escape" });
    await flushPromises();
    expect(page().find(".picker").exists()).toBe(false);
    expect(document.activeElement).toBe(plus()[0]?.element);
    await insertOn('[data-insert-after="r:creer.yml"]', "vari");
    expect(core.calls.find((c) => c.cmd === "flow_add_step")?.args).toMatchObject({
      path: "Clients",
      kind: "variable",
      placement: { kind: "link", after: "r:creer.yml", otherwise: false },
    });
    // L'étape insérée est choisie, et son insertion s'annule.
    expect(page().findAll(".step")).toHaveLength(4);
    expect(page().get(".panel__kind").text()).toBe("Variable");
    const name = page().get<HTMLInputElement>('[aria-label="Nom de l\'étape"]').element.value;
    expect(await menuOf(`Actions de l'étape ${name}`)).toContain("Annuler l'insertion");
    // La barre latérale suit la numérotation.
    expect(
      page()
        .findAll('[role="treeitem"] .row__step')
        .map((n) => n.text()),
    ).toEqual(["1", "2", "3", "4"]);
  });

  it("une frappe pendant la relecture de l'arborescence est gardée et enregistrée (4.2-a)", async () => {
    const core = await openTest();
    await insertOn('.test [aria-label="Choisir une autre nature d\'étape"]', "scri");
    // L'arborescence est relue (enregistrement du schéma, autre fenêtre) : la page relit le test
    // pendant que le code se tape.
    const release = core.holdNext("test_read");
    const workbench = useWorkbenchStore();
    await workbench.refreshTree(Object.keys(workbench.trees)[0] ?? "");
    await flushPromises();
    await page().get(".def__code").setValue("vars.set('a', 1);");
    release();
    await flushPromises();
    expect(page().get<HTMLTextAreaElement>(".def__code").element.value).toBe("vars.set('a', 1);");
    const script = (await savedFlow(core)).steps.at(-1);
    expect(script?.kind === "script" && script.code).toBe("vars.set('a', 1);");
  });

  it("un enregistrement refusé garde le brouillon et le dit ; l'onglet ne se ferme pas (PT16)", async () => {
    const core = await openTest();
    await choose("Client créé ?");
    const value = () => page().get<HTMLInputElement>('.panel [aria-label="Valeur"]');
    core.failNext("flow_save", { kind: "invalidRequest", message: "Refusé." });
    await value().setValue("999");
    await wait(AUTOSAVE_MS + 50);
    await flushPromises();
    expect(page().get(".test__bar .save-state").text()).toContain("Non enregistré");
    const reads = core.calls.filter((c) => c.cmd === "test_read").length;
    // L'enregistrement est retenté avant la relecture, et refusé encore.
    core.failNext("flow_save", { kind: "invalidRequest", message: "Refusé." });
    const workbench = useWorkbenchStore();
    await workbench.refreshTree(Object.keys(workbench.trees)[0] ?? "");
    await flushPromises();
    // Le brouillon refusé n'est pas remplacé par la version enregistrée.
    expect(core.calls.filter((c) => c.cmd === "test_read").length).toBe(reads);
    expect(value().element.value).toBe("999");
    // Fermer l'enregistre d'abord : refusé, l'onglet reste et la raison se lit.
    core.failNext("flow_save", { kind: "invalidRequest", message: "Refusé." });
    await click(page(), '[aria-label="Fermer Clients"]');
    expect(page().find(".test").exists()).toBe(true);
    expect(page().get(".toast--error").text()).toContain(
      "Le schéma de « Clients » n'est pas enregistré",
    );
    await click(page(), '[aria-label="Fermer Clients"]');
    expect(page().find(".test").exists()).toBe(false);
    const saved = core.workbench.flows.get("Clients")?.steps[1];
    expect(saved?.kind === "condition" && saved.check.value).toBe(999);
  });

  it("fermer l'onglet enregistre l'étape en cours de modification (PT16)", async () => {
    const core = await openTest();
    await page().get(".test__detail .editor__url").setValue("{{baseUrl}}/nouveaux");
    // Une modification rend l'aperçu permanent, et l'onglet la signale.
    await flushPromises();
    await click(page(), '[aria-label="Fermer Clients"]');
    expect(core.workbench.requests.get("Clients/creer.yml")?.url).toBe("{{baseUrl}}/nouveaux");
    expect(page().find(".test").exists()).toBe(false);
  });

  it("une condition se règle : cible, valeur, si oui et sinon", async () => {
    const core = await openTest();
    await choose("Client créé ?");
    const panel = page().get(".panel");
    await panel.get('[aria-label="Valeur"]').setValue("200");
    const label = panel.findAll("label").find((l) => l.text() === "Sinon, aller à");
    await panel.get(`#${label?.attributes("for") ?? ""}`).setValue("end");
    const condition = (await savedFlow(core)).steps[1];
    expect(condition?.kind === "condition" && condition.check.value).toBe(200);
    expect(condition?.kind === "condition" && condition.otherwise).toBe("end");
  });
});

describe("test en schéma (PT11, 4.3-b, 4.3-b bis, 4.3-d)", () => {
  it("montre Départ, les étapes et les fins, et insère sur un lien au clavier", async () => {
    const core = await openTest();
    await pickInMenu("Voir en schéma");
    expect(page().find(".steps").exists()).toBe(false);
    const nodes = page()
      .findAll(".node")
      .map((n) => n.attributes("aria-label"));
    expect(nodes).toEqual(["Étape 1 : Créer", "Étape 2 : Client créé ?", "Étape 3 : Lister"]);
    expect(
      page()
        .findAll(".cap")
        .map((c) => c.text()),
    ).toEqual(["▶ Départ", "✓ Fin", "✕ Fin en échec"]);
    // L'étape choisie reste à droite, comme dans la liste.
    await click(page(), ".node", "Client créé ?");
    expect(page().get(".panel__kind").text()).toBe("Condition");
    await insertOn('[aria-label="Insérer une étape entre « Créer » et « Client créé ? »"]', "vari");
    expect(core.calls.find((c) => c.cmd === "flow_add_step")?.args).toMatchObject({
      kind: "variable",
      placement: { kind: "link", after: "r:creer.yml", otherwise: false },
    });
    expect(page().findAll(".node")).toHaveLength(4);
    // L'étape insérée reste choisie, et son insertion s'annule (4.3-b quater).
    const name = page().get<HTMLInputElement>('[aria-label="Nom de l\'étape"]').element.value;
    await menuOf(`Actions de l'étape ${name}`);
    await click(page(), '[role="menuitem"]', "Annuler l'insertion");
    expect(core.calls.some((c) => c.cmd === "flow_remove_step")).toBe(true);
    expect(page().findAll(".node")).toHaveLength(3);
    await pickInMenu("Voir en liste");
    expect(page().findAll(".step")).toHaveLength(3);
  });

  it("une requête insérée propose le service, l'opération et les données disponibles (4.3-b quater)", async () => {
    const core = await openTest((c) => {
      c.contracts.files.set("contracts/petstore.yaml", {
        name: "Petstore",
        version: "1.0.0",
        source: PETSTORE_SOURCE,
        operations: structuredClone(PETSTORE_OPERATIONS),
      });
      const created = c.workbench.requests.get("Clients/creer.yml");
      if (created)
        created.extractions = [
          { name: "client.id", source: "body.id", enabled: true, scope: "runtime" },
        ];
    });
    await pickInMenu("Voir en schéma");
    await insertOn('[aria-label="Insérer une étape entre « Créer » et « Client créé ? »"]', "rest");
    const detail = page().get(".test__detail");
    expect(detail.get(".response__info").text()).toBe(
      "Choisissez une opération ou écrivez l'adresse, puis envoyez.",
    );
    const [service, operation] = detail.findAll("select.operation__select");
    expect(operation?.attributes("disabled")).toBeDefined();
    await service?.setValue("contracts/petstore.yaml");
    expect(
      operation
        ?.findAll("option")
        .map((o) => o.text())
        .slice(1),
    ).toEqual([
      "GET /pets · Lister les animaux",
      "POST /pets · Créer un animal",
      "GET /health · Santé",
    ]);
    await operation?.setValue("GET /pets");
    await flushPromises();
    const call = core.calls.find((c) => c.cmd === "flow_step_operation");
    expect(call?.args).toMatchObject({
      path: "Clients",
      contract: "contracts/petstore.yaml",
      operation: "GET /pets",
    });
    expect(page().get<HTMLInputElement>(".test__detail .editor__url").element.value).toBe(
      "{{baseUrl}}/pets",
    );
    // L'adresse écrite, le choix ne se propose plus (R9).
    expect(page().find("select.operation__select").exists()).toBe(false);
    // « Enchaînement » : ce que « Créer » donne, et l'étape suivante.
    await openEditorTab(page(), "Enchaînement");
    const links = page().get(".test__detail .links").text();
    expect(links).toContain("client.id");
    expect(links).toContain("Ensuite, aller à");
  });

  it("« Catalogue… » de la palette ouvre le catalogue des étapes", async () => {
    await openTest();
    await pickInMenu("Voir en schéma");
    await click(page(), ".palette button", "Catalogue…");
    expect(page().get("h1").text()).toBe("Catalogue des étapes");
  });

  it("un test arrêté dit où, et montre l'étape en cause (4.3-d)", async () => {
    await openTest();
    await click(page(), ".test button", "Exécuter le test");
    // Fin du test telle que le cœur la donne : arrêté par « Lister ».
    const run = Object.values(useWorkbenchStore().runs)[0];
    if (!run) throw new Error("run attendu");
    run.ends = [{ test: "Clients", passed: false, reason: null, failedStep: "r:lister.yml" }];
    await pickInMenu("Voir en schéma");
    const stopped = page().get(".diagram__stopped");
    expect(stopped.text()).toContain("✕ Arrêtée à « Lister »");
    expect(page().get(".node--selected").attributes("aria-label")).toBe("Étape 1 : Créer");
    await click(page(), ".diagram__stopped button", "Voir l'étape");
    expect(page().get(".node--selected").attributes("aria-label")).toBe("Étape 3 : Lister");
    // Montrée, elle n'est plus proposée.
    expect(page().find(".diagram__stopped button").exists()).toBe(false);
  });

  it("après exécution, marque chaque étape et suit le chemin", async () => {
    await openTest();
    await click(page(), ".test button", "Exécuter le test");
    await pickInMenu("Voir en schéma");
    const marks = page()
      .findAll(".node__mark")
      .map((m) => m.text());
    expect(marks[0]).toMatch(/^✓/);
    expect(page().findAll(".links__path--taken").length).toBeGreaterThan(0);
  });
});

describe("étape exécutée : son résultat dans la page (PT3, PT4, 4.3-d)", () => {
  it("l'échec d'une requête se lit au-dessus du corps : attendu, puis reçu", async () => {
    await openTest((c) => {
      c.workbench.runStatus.set("Clients/creer.yml", "failed");
      c.workbench.runCodes.set("Clients/creer.yml", 400);
      c.workbench.runBodies.set("Clients/creer.yml", '{"error":"nom manquant"}');
      c.workbench.runChecks.set("Clients/creer.yml", [
        {
          id: "a1",
          target: "status",
          passed: false,
          message: "attendu 201, reçu 400",
          actual: "400",
          ignored: false,
        },
      ]);
    });
    await click(page(), ".test button", "Exécuter le test");
    await flushPromises();
    const detail = page().get(".test__detail").text();
    expect(detail).toContain("attendu 201, reçu 400");
    expect(detail).toContain("nom manquant");
    expect(page().findAll(".step__mark")[0]?.text()).toContain("✕ 400");
  });

  it("une condition jouée donne son résultat au bout de son titre", async () => {
    await openTest((c) => {
      c.workbench.flowRuns.set("Clients", {
        end: { passed: true, reason: null, failedStep: null },
        items: { c: { detail: "oui", branch: true } },
      });
    });
    await choose("Client créé ?");
    expect(page().find(".panel__verdict").exists()).toBe(false);
    await click(page(), ".test button", "Exécuter le test");
    expect(flat(page().get(".panel__verdict").text())).toMatch(/^✓ /);
    // Elle garde sa définition sous les yeux : pas d'onglets pour une condition.
    expect(page().find('.panel [role="tab"]').exists()).toBe(false);
    expect(page().find('.panel [aria-label="Valeur"]').exists()).toBe(true);
  });
});
