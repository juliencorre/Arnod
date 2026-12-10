/**
 * Tests en schéma (docs/plan-v4.md, lots A et B) : un test en liste (4.3-a), « + Étape ▾ » au
 * clavier (4.3-e), l'étape choisie (4.3-c), le schéma et l'insertion sur un lien (4.3-b bis), le
 * chemin suivi après exécution (4.3-d), sur le faux cœur.
 */
import { clearMocks } from "@tauri-apps/api/mocks";
import { flushPromises } from "@vue/test-utils";
import { afterEach, describe, expect, it } from "vitest";

import { AUTOSAVE_MS, useWorkbenchStore } from "@/stores/workbench";
import type { Flow } from "@/types/ipc";

import { PETSTORE_OPERATIONS, PETSTORE_SOURCE } from "../fakeContracts";
import type { FakeCore } from "../fakeCore";
import type { AppWrapper } from "../mountApp";
import { click, openProject } from "../workbench/helpers";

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

describe("test en liste (4.3-a, 4.2-a)", () => {
  it("numérote toutes les étapes ; la suite n'est écrite que si ce n'est pas la ligne suivante", async () => {
    await openTest();
    const tab = page().get(".test");
    // 4.2-a : ni « 3 étapes », ni résumé, ni note sous la liste (T10, X3).
    expect(tab.find(".test__counts").exists()).toBe(false);
    expect(tab.text()).not.toContain("chacune dit où l'on va ensuite");
    expect(tab.text()).not.toContain("Les étapes s'exécutent dans l'ordre");
    const rows = tab.findAll(".step").map((s) => s.text().replace(/\s+/g, " "));
    expect(rows[0]).toContain("1POSTCréer");
    // Une requête montre son chemin, sa méthode est déjà en tête.
    expect(tab.findAll(".step__url").map((u) => u.text())).toEqual([
      "/",
      "status = 201",
      "/clients",
    ]);
    expect(rows[0]).not.toContain("puis");
    expect(rows[1]).toContain("Condition");
    expect(rows[1]).toContain("si oui → 3");
    expect(rows[1]).toContain("sinon → Fin en échec");
    expect(rows[2]).not.toContain("puis");
    expect(tab.findAll(".step__number").map((n) => n.text())).toEqual(["1", "2", "3"]);
  });

  it("⋮⋮ se déplace au clavier ; le brouillon s'enregistre seul (R3)", async () => {
    const core = await openTest();
    const handle = page().get('[data-step-handle="r:lister.yml"]');
    await handle.trigger("keydown", { key: "ArrowUp" });
    await wait(AUTOSAVE_MS + 50);
    await flushPromises();
    const saved = core.calls.filter((c) => c.cmd === "flow_save").at(-1)?.args.flow as Flow;
    expect(saved.steps.map((s) => s.id)).toEqual(["r:creer.yml", "r:lister.yml", "c"]);
  });
});

describe("onglet du test (4.2-a ; T5, T9, T10, X8)", () => {
  it("en-tête commun : TEST, parent, titre modifiable, pastille juste avant « ▶ Exécuter le test », ⋯", async () => {
    const core = await openTest();
    const head = page().get(".test__title-row");
    expect(head.get(".test__badge").text()).toBe("TEST");
    expect(head.get(".test__crumbs").text()).toBe("Référentiel de tests ›");
    const children = head.findAll(":scope > *");
    const chip = children.findIndex((el) => el.find(".chip").exists());
    const run = children.findIndex((el) => el.text().includes("Exécuter le test"));
    expect(chip).toBeGreaterThan(0);
    expect(run).toBe(chip + 1);
    expect(children[run]?.classes()).toContain("button--primary");
    // Un seul bouton plein, et plus de « + Étape ▾ » dans l'en-tête.
    expect(page().findAll(".test .button--primary")).toHaveLength(1);
    expect(head.text()).not.toContain("+ Étape");
    await click(page(), '.test [aria-label="Plus d\'actions sur le test"]');
    expect(
      page()
        .findAll('[role="menu"][aria-label="Plus d\'actions sur le test"] [role="menuitem"]')
        .map((i) => i.text()),
    ).toEqual(["Copier la commande"]);

    // Le titre se valide par Entrée, par la même commande que « Renommer » (T5).
    const title = page().get<HTMLInputElement>(".test__title input");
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
  });

  it("les étiquettes du test s'écrivent dans son dossier (T9)", async () => {
    const core = await openTest();
    await click(page(), '.test__tags [aria-label="Ajouter une étiquette"]');
    const input = page().get<HTMLInputElement>(".test__tags input");
    await input.setValue("parcours");
    await input.trigger("keydown", { key: "Enter" });
    await flushPromises();
    expect(core.calls.find((c) => c.cmd === "tree_set_folder_tags")?.args).toMatchObject({
      path: "Clients",
      tags: ["parcours"],
    });
  });

  it("onglets Étapes et Propriétés au clavier, « Liste · Schéma » au bout", async () => {
    await openTest();
    const tabs = page().findAll('.test__tabs [role="tab"]');
    expect(tabs.map((t) => t.text())).toEqual(["Étapes", "Propriétés", "Qualité"]);
    expect(tabs.map((t) => t.attributes("tabindex"))).toEqual(["0", "-1", "-1"]);
    expect(page().get('.test__bar [aria-label="Affichage des étapes"]').text()).toContain(
      "ListeSchéma",
    );
    (tabs[0]?.element as HTMLElement).focus();
    await tabs[0]?.trigger("keydown", { key: "ArrowRight" });
    await flushPromises();
    expect(document.activeElement?.textContent.trim()).toBe("Propriétés");
    await click(page(), ".test__tab", "Propriétés");
    expect(page().find(".test .props").exists()).toBe(true);
    expect(page().find(".test .steps").exists()).toBe(false);
  });

  it("un seul « + Étape ▾ » sous la liste, et « + » entre deux étapes qui se suivent (T10)", async () => {
    const core = await openTest();
    expect(page().findAll(".test__quick")).toHaveLength(0);
    expect(
      page()
        .findAll(".test button")
        .filter((b) => b.text().includes("+ Étape")),
    ).toHaveLength(1);
    // Créer → condition → Lister : deux liens qui vont à la ligne suivante.
    const plus = page().findAll(".steps__insert");
    expect(plus.map((b) => b.attributes("aria-label"))).toEqual([
      "Insérer une étape entre l'étape 1 et l'étape 2",
      "Insérer une étape entre l'étape 2 et l'étape 3",
    ]);
    await plus[0]?.trigger("click");
    await flushPromises();
    const input = page().get(".steps__picker .picker__input");
    expect(document.activeElement).toBe(input.element);
    // Échap ferme le choix et rend le focus au « + ».
    await input.trigger("keydown", { key: "Escape" });
    await flushPromises();
    expect(page().find(".steps__picker").exists()).toBe(false);
    expect(document.activeElement).toBe(page().findAll(".steps__insert")[0]?.element);
    await page().findAll(".steps__insert")[0]?.trigger("click");
    await flushPromises();
    const again = page().get(".steps__picker .picker__input");
    await again.setValue("vari");
    await again.trigger("keydown", { key: "Enter" });
    await flushPromises();
    expect(core.calls.find((c) => c.cmd === "flow_add_step")?.args).toMatchObject({
      path: "Clients",
      kind: "variable",
      placement: { kind: "link", after: "r:creer.yml", otherwise: false },
    });
    // L'étape insérée est choisie, « à configurer », et son insertion s'annule.
    expect(page().get(".panel").text()).toContain("à configurer");
    expect(page().findAll(".step")).toHaveLength(4);
  });

  it("« ▶ Exécuter le test » reste dans l'onglet : code et durée sur les étapes, lien vers le run (T10, E9)", async () => {
    const core = await openTest((c) => {
      c.workbench.now = Date.now();
    });
    const tabsBefore = page().findAll(".zone__tab-button").length;
    await click(page(), ".test button", "Exécuter le test");
    expect(core.calls.find((c) => c.cmd === "run_start")?.args).toMatchObject({
      folder: "Clients",
    });
    // Le run ne remplace pas l'onglet du test et n'en ouvre pas d'autre.
    expect(page().findAll(".zone__tab-button")).toHaveLength(tabsBefore);
    expect(page().find(".test").exists()).toBe(true);
    const marks = page()
      .findAll(".step__mark")
      .map((m) => m.text());
    expect(marks[0]).toBe("✓ 200 · 12 ms, réussie");
    const last = page().get("button.test__last");
    expect(last.text()).toBe("✓ Réussi à l'instant");
    expect(last.attributes("aria-label")).toBe("✓ Réussi à l'instant, voir le run");
    // ⋯ propose aussi « Dernier run ».
    await click(page(), '.test [aria-label="Plus d\'actions sur le test"]');
    expect(
      page()
        .findAll('[role="menu"][aria-label="Plus d\'actions sur le test"] [role="menuitem"]')
        .map((i) => i.text()),
    ).toEqual(["Dernier run", "Copier la commande"]);
    await page().trigger("keydown", { key: "Escape" });
    // Le lien ouvre l'onglet du run.
    await last.trigger("click");
    await flushPromises();
    expect(page().find(".run").exists()).toBe(true);
  });
});

describe("une seule numérotation, code des étapes, « Si une étape échoue » (4.2-a)", () => {
  it("la barre latérale et la barre des étapes numérotent comme l'onglet du test", async () => {
    await openTest();
    // « Lister » est l'étape 3 : la condition compte, comme dans la liste du test.
    const row = page()
      .findAll('[role="treeitem"]')
      .find((r) => r.text().includes("Lister"));
    expect(row?.get(".row__step").text()).toBe("3");
    expect(row?.get(".row__step").attributes("aria-label")).toBe("Étape 3");
    await row?.trigger("click");
    await flushPromises();
    const count = page().get('.editor .steps [aria-current="step"]');
    expect(count.text()).toContain("3/3");
    expect(count.text()).toContain("Étape 3 sur 3");
  });

  it("la barre latérale montre toutes les étapes du test, pas seulement les requêtes", async () => {
    await openTest();
    const test = page()
      .findAll('[role="treeitem"]')
      .find((r) => r.attributes("data-path") === "Clients");
    const group = test?.element.closest("li")?.querySelector('[role="group"]');
    const steps = Array.from(group?.querySelectorAll('[role="treeitem"]') ?? []).map((r) =>
      r.textContent.replace(/\s+/g, " ").trim(),
    );
    // La condition a sa ligne, à son numéro, entre les deux requêtes.
    expect(steps.map((s) => s.slice(0, 1))).toEqual(["1", "2", "3"]);
    expect(steps[1]).toContain("Client créé ?");
    // Un clic ouvre le test, l'étape choisie.
    const condition = page()
      .findAll('[role="treeitem"]')
      .find((r) => r.text().includes("Client créé ?"));
    await condition?.trigger("click");
    await flushPromises();
    expect(page().get(".test__sr").text()).toBe("Étape choisie : Condition");
  });

  it("au clavier, une étape du test porte l'arrêt de tabulation et Gauche revient au test", async () => {
    await openTest();
    const condition = page()
      .findAll('[role="treeitem"]')
      .find((r) => r.text().includes("Client créé ?"));
    const test = page()
      .findAll('[role="treeitem"]')
      .find((r) => r.attributes("data-path") === "Clients");
    // Bas depuis l'étape 1 atteint la condition.
    const first = page()
      .findAll('[role="treeitem"]')
      .find((r) => r.text().includes("Créer"));
    (first?.element as HTMLElement).focus();
    await first?.trigger("keydown", { key: "ArrowDown" });
    expect(document.activeElement).toBe(condition?.element);
    await flushPromises();
    // Elle garde l'arrêt de tabulation (Maj+Tab puis Tab y revient).
    expect(condition?.attributes("tabindex")).toBe("0");
    await condition?.trigger("keydown", { key: "ArrowLeft" });
    expect(document.activeElement).toBe(test?.element);
  });

  it("Ctrl+N sur une étape du test y ajoute une étape ; supprimée, elle rend l'arrêt", async () => {
    const core = await openTest();
    const condition = (): HTMLElement | undefined =>
      page()
        .findAll('[role="treeitem"]')
        .find((r) => r.text().includes("Client créé ?"))?.element as HTMLElement | undefined;
    condition()?.focus();
    await flushPromises();
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "n", code: "KeyN", ctrlKey: true }));
    await flushPromises();
    expect(core.calls.find((c) => c.cmd === "tree_add_step")?.args).toMatchObject({
      test: "Clients",
    });
    // La condition supprimée, une ligne montrée reprend l'arrêt de tabulation.
    condition()?.focus();
    condition()?.click();
    await flushPromises();
    await click(page(), ".panel button", "Supprimer l'étape");
    await flushPromises();
    expect(condition()).toBeUndefined();
    expect(page().findAll('[role="treeitem"][tabindex="0"]')).toHaveLength(1);
  });

  it("une étape ajoutée dans l'onglet du test renumérote la barre latérale", async () => {
    await openTest();
    // Un template inséré entre « Créer » et la condition : « Lister » passe à l'étape 4.
    await page().findAll(".steps__insert")[0]?.trigger("click");
    await flushPromises();
    const input = page().get(".steps__picker .picker__input");
    await input.setValue("templ");
    await input.trigger("keydown", { key: "Enter" });
    await flushPromises();
    const lister = page()
      .findAll('[role="treeitem"]')
      .find((r) => r.text().includes("Lister"));
    expect(lister?.get(".row__step").text()).toBe("4");
    const names = page()
      .findAll('[role="treeitem"] .row__step')
      .map((n) => n.text());
    expect(names).toEqual(["1", "2", "3", "4"]);
  });

  it("sans run, la marque d'une étape porte le code de sa dernière exécution", async () => {
    await openTest((c) => {
      c.workbench.statuses["Clients/creer.yml"] = { passed: true, at: 1, httpStatus: 201 };
      c.workbench.statuses["Clients/lister.yml"] = { passed: false, at: 1 };
    });
    expect(
      page()
        .findAll(".step__mark")
        .map((m) => m.text()),
    ).toEqual(["✓ 201, réussie", "✕, en échec"]);
  });

  it("« Si une étape échoue » est un choix segmenté, aux flèches comme au clic", async () => {
    const core = await openTest();
    const group = page().get('.test [role="radiogroup"]');
    expect(
      page()
        .get(`#${group.attributes("aria-labelledby") ?? ""}`)
        .text(),
    ).toBe("Si une étape échoue");
    const radios = () => page().findAll('.test [role="radio"]');
    expect(radios().map((r) => r.text())).toEqual(["Arrêter le test", "Continuer"]);
    expect(radios().map((r) => r.attributes("aria-checked"))).toEqual(["true", "false"]);
    expect(radios().map((r) => r.attributes("tabindex"))).toEqual(["0", "-1"]);
    (radios()[0]?.element as HTMLElement).focus();
    await radios()[0]?.trigger("keydown", { key: "ArrowRight" });
    await flushPromises();
    expect(radios().map((r) => r.attributes("aria-checked"))).toEqual(["false", "true"]);
    expect(document.activeElement?.textContent.trim()).toBe("Continuer");
    await wait(AUTOSAVE_MS + 50);
    await flushPromises();
    const saved = core.calls.filter((c) => c.cmd === "flow_save").at(-1)?.args.flow as Flow;
    expect(saved.onFailure).toBe("continue");
    await radios()[1]?.trigger("keydown", { key: "Home" });
    await flushPromises();
    expect(radios().map((r) => r.attributes("aria-checked"))).toEqual(["true", "false"]);
    await click(page(), '.test [role="radio"]', "Continuer");
    expect(radios()[1]?.attributes("aria-checked")).toBe("true");
  });
});

describe("ajouter une étape (4.3-e) et la configurer (4.3-c)", () => {
  it("« + Étape ▾ » cherche une nature au clavier, l'ajoute et ouvre son panneau", async () => {
    const core = await openTest();
    await click(page(), ".test button", "+ Étape ▾");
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
    expect(panel.text()).toContain("Étape · Script");
    expect(panel.text()).toContain("à configurer");
    expect(panel.text()).toContain("vars — variables du test");
    // Le code s'écrit dans le panneau et part à l'enregistrement.
    await panel.get(".panel__code").setValue("assert(response.status === 201);");
    await wait(AUTOSAVE_MS + 50);
    await flushPromises();
    const saved = core.calls.filter((c) => c.cmd === "flow_save").at(-1)?.args.flow as Flow;
    const script = saved.steps.at(-1);
    expect(script?.kind === "script" && script.code).toBe("assert(response.status === 201);");
  });

  it("une frappe pendant la relecture de l'arborescence est gardée et enregistrée (4.2-a)", async () => {
    const core = await openTest();
    await click(page(), ".test button", "+ Étape ▾");
    const input = page().get(".picker__input");
    await input.setValue("scri");
    await input.trigger("keydown", { key: "Enter" });
    await flushPromises();
    // L'arborescence est relue (enregistrement du schéma, autre fenêtre) : l'onglet relit le test
    // pendant que le code se tape.
    const release = core.holdNext("test_read");
    const workbench = useWorkbenchStore();
    const projectId = Object.keys(workbench.trees)[0] ?? "";
    await workbench.refreshTree(projectId);
    await flushPromises();
    await page().get(".panel__code").setValue("vars.set('a', 1);");
    release();
    await flushPromises();
    expect((page().get(".panel__code").element as HTMLTextAreaElement).value).toBe(
      "vars.set('a', 1);",
    );
    await wait(AUTOSAVE_MS + 50);
    await flushPromises();
    const saved = core.calls.filter((c) => c.cmd === "flow_save").at(-1)?.args.flow as Flow;
    const script = saved.steps.at(-1);
    expect(script?.kind === "script" && script.code).toBe("vars.set('a', 1);");
  });

  it("un enregistrement refusé garde le brouillon quand l'arborescence est relue", async () => {
    const core = await openTest();
    await click(page(), ".step__name", "Client créé ?");
    core.failNext("flow_save", { kind: "invalidRequest", message: "Refusé." });
    await page().get('.panel [aria-label="Valeur"]').setValue("999");
    await wait(AUTOSAVE_MS + 50);
    await flushPromises();
    const reads = core.calls.filter((c) => c.cmd === "test_read").length;
    // L'enregistrement est retenté avant la relecture, et refusé encore.
    core.failNext("flow_save", { kind: "invalidRequest", message: "Refusé." });
    const workbench = useWorkbenchStore();
    await workbench.refreshTree(Object.keys(workbench.trees)[0] ?? "");
    await flushPromises();
    // Le brouillon refusé n'est pas remplacé par la version enregistrée.
    expect(core.calls.filter((c) => c.cmd === "test_read").length).toBe(reads);
    expect((page().get('.panel [aria-label="Valeur"]').element as HTMLInputElement).value).toBe(
      "999",
    );
  });

  it("une condition se règle : cible, valeur, si oui et sinon", async () => {
    const core = await openTest();
    await click(page(), ".step__name", "Client créé ?");
    const panel = page().get(".panel");
    await panel.get('[aria-label="Valeur"]').setValue("200");
    const selects = panel.findAll("select");
    // Dernier « sinon » : Fin ✓.
    const otherwise = selects.find((s) =>
      s.element.closest("label")?.textContent.includes("sinon"),
    );
    await otherwise?.setValue("end");
    await wait(AUTOSAVE_MS + 50);
    await flushPromises();
    const saved = core.calls.filter((c) => c.cmd === "flow_save").at(-1)?.args.flow as Flow;
    const condition = saved.steps[1];
    expect(condition?.kind === "condition" && condition.check.value).toBe(200);
    expect(condition?.kind === "condition" && condition.otherwise).toBe("end");
  });

  it("« Supprimer l'étape » passe par le cœur, qui reconnecte les liens", async () => {
    const core = await openTest();
    await click(page(), ".step__name", "Client créé ?");
    await click(page(), ".panel button", "Supprimer l'étape");
    expect(core.calls.find((c) => c.cmd === "flow_remove_step")?.args).toMatchObject({
      path: "Clients",
      step: "c",
    });
    expect(page().findAll(".step")).toHaveLength(2);
  });
});

describe("test en schéma (4.3-b, 4.3-b bis, 4.3-d)", () => {
  it("montre Départ, les nœuds et les fins, et insère sur un lien au clavier", async () => {
    const core = await openTest();
    const tabs = page().findAll(".test__mode");
    await tabs[0]?.trigger("keydown", { key: "ArrowRight" });
    await tabs[1]?.trigger("click");
    await flushPromises();
    const nodes = page()
      .findAll(".node")
      .map((n) => n.attributes("aria-label"));
    expect(nodes).toEqual(["Étape 1 : Créer", "Étape 2 : Client créé ?", "Étape 3 : Lister"]);
    expect(
      page()
        .findAll(".cap")
        .map((c) => c.text()),
    ).toEqual(["▶ Départ", "✓ Fin", "✕ Fin en échec"]);
    const plus = page()
      .findAll(".edge__plus")
      .find(
        (b) =>
          b.attributes("aria-label") === "Insérer une étape entre « Créer » et « Client créé ? »",
      );
    expect(plus).toBeDefined();
    await plus?.trigger("click");
    const input = page().get(".board__picker .picker__input");
    await input.setValue("vari");
    await input.trigger("keydown", { key: "Enter" });
    await flushPromises();
    expect(core.calls.find((c) => c.cmd === "flow_add_step")?.args).toMatchObject({
      kind: "variable",
      placement: { kind: "link", after: "r:creer.yml", otherwise: false },
    });
    expect(page().findAll(".node")).toHaveLength(4);
    // L'étape insérée reste choisie, « à configurer », et son insertion s'annule (4.3-b quater).
    const panel = page().get(".panel");
    expect(panel.text()).toContain("à configurer");
    await click(page(), ".panel button", "Annuler l'insertion");
    expect(core.calls.some((c) => c.cmd === "flow_remove_step")).toBe(true);
    expect(page().findAll(".node")).toHaveLength(3);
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
    await page().findAll(".test__mode")[1]?.trigger("click");
    await flushPromises();
    await page()
      .findAll(".edge__plus")
      .find((b) => b.attributes("aria-label")?.includes("« Créer » et « Client créé ? »"))
      ?.trigger("click");
    const input = page().get(".board__picker .picker__input");
    await input.setValue("rest");
    await input.trigger("keydown", { key: "Enter" });
    await flushPromises();
    const panel = page().get(".panel");
    expect(panel.text()).toContain("à configurer");
    expect(panel.text()).toContain("Après « Créer », puis vers « Client créé ? ».");
    // Données disponibles à ce point : ce que « Créer » extrait.
    expect(panel.text()).toContain("client.id de « Créer »");
    const [service, operation] = panel.findAll("select.panel__select");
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
    expect(page().get(".panel").text()).toContain("{{baseUrl}}/pets");
  });

  it("« Parcourir le catalogue… » de la palette ouvre le catalogue des étapes", async () => {
    await openTest();
    await page().findAll(".test__mode")[1]?.trigger("click");
    await flushPromises();
    await click(page(), ".palette button", "Parcourir le catalogue…");
    expect(page().get("h1").text()).toBe("Catalogue des étapes");
  });

  it("un test arrêté dit où, et ouvre la requête de l'étape (4.3-d)", async () => {
    await openTest();
    await click(page(), ".test button", "Exécuter le test");
    await click(page(), ".zone__tab-button", "Clients");
    // Fin du test telle que le cœur la donne : arrêté par « Créer ».
    const run = Object.values(useWorkbenchStore().runs)[0];
    if (!run) throw new Error("run attendu");
    run.ends = [{ test: "Clients", passed: false, reason: null, failedStep: "r:creer.yml" }];
    await page().findAll(".test__mode")[1]?.trigger("click");
    await flushPromises();
    const stopped = page().get(".diagram__stopped");
    expect(stopped.text()).toContain("✕ Arrêtée à « Créer »");
    await click(page(), ".diagram__stopped button", "Ouvrir la requête");
    expect(
      page()
        .findAll(".zone__tab-button")
        .some((t) => t.text().includes("Créer")),
    ).toBe(true);
  });

  it("après exécution, marque chaque étape et suit le chemin", async () => {
    await openTest();
    await click(page(), ".test button", "Exécuter le test");
    await click(page(), ".zone__tab-button", "Clients");
    await page().findAll(".test__mode")[1]?.trigger("click");
    await flushPromises();
    const marks = page()
      .findAll(".node__mark")
      .map((m) => m.text());
    expect(marks[0]).toMatch(/^✓/);
    expect(page().findAll(".links__path--taken").length).toBeGreaterThan(0);
  });
});

describe("étape exécutée : son exécution dans le panneau (4.3-d)", () => {
  it("montre le verdict, les assertions avec la valeur reçue, l'envoi et la réponse", async () => {
    const core = await openTest((c) => {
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
        {
          id: "a2",
          target: "body.client",
          passed: true,
          message: null,
          actual: '{"id":7,"tags":["vip"]}',
          ignored: false,
        },
      ]);
    });
    await click(page(), ".test button", "Exécuter le test");
    await click(page(), ".zone__tab-button", "Clients");
    // Ce qui est parti, tel que le cœur le garde avec le résultat (E9).
    const result = core.workbench.results.get("Clients/creer.yml");
    if (!result?.outcome) throw new Error("résultat attendu");
    result.outcome.sent = {
      environment: "Local",
      method: "POST",
      url: "https://api.example.test/clients",
      headers: [["content-type", "application/json"]],
      body: '{"name":""}',
      drawn: [],
      used: [{ name: "baseUrl", value: "https://api.example.test", source: "environment" }],
      extracted: [],
      oauth2: null,
    };
    await click(page(), ".step__name", "Créer");
    await flushPromises();
    const panel = page().get(".panel");
    expect(panel.get(".panel__verdict").text()).toBe("✕ En échec · 400 · 12 ms");
    const tabs = panel.findAll('[role="tab"]').map((t) => t.text());
    expect(tabs).toEqual(["Résultat", "Envoyé", "Réponse", "Définition"]);
    expect(panel.get('[role="tab"][aria-selected="true"]').text()).toBe("Résultat");
    const checks = panel.get('[aria-label="Résultat des assertions"]').text();
    expect(checks).toContain("status");
    expect(checks).toContain("attendu 201, reçu 400");
    // Une valeur JSON reçue est indentée, sur plusieurs lignes.
    expect(panel.get(".exec__pretty").text()).toBe('{\n  "id": 7,\n  "tags": [\n    "vip"\n  ]\n}');
    expect(checks).toContain("reçu 400");

    await click(page(), ".panel [role='tab']", "Envoyé");
    await flushPromises();
    const sent = page().get(".panel [role='tabpanel']").text();
    expect(sent).toContain("POST https://api.example.test/clients");
    expect(sent).toContain("content-type");
    expect(sent).toContain('"name": ""');
    expect(sent).toContain("baseUrl");

    await click(page(), ".panel [role='tab']", "Réponse");
    await flushPromises();
    const received = page().get(".panel [role='tabpanel']");
    expect(received.get(".exec__status").text()).toContain("400");
    expect(received.get('[aria-label="Corps de la réponse"]').text()).toContain("nom manquant");

    // L'onglet choisi reste d'une étape exécutée à l'autre ; la définition reste accessible.
    await click(page(), ".panel [role='tab']", "Définition");
    expect(page().get(".panel").text()).toContain("Supprimer l'étape");
  });

  it("une étape en erreur dit pourquoi, et qu'aucune réponse n'est arrivée", async () => {
    await openTest((c) => {
      c.workbench.runStatus.set("Clients/creer.yml", "error");
    });
    await click(page(), ".test button", "Exécuter le test");
    await click(page(), ".zone__tab-button", "Clients");
    await click(page(), ".step__name", "Créer");
    await flushPromises();
    const panel = page().get(".panel");
    expect(panel.get(".panel__verdict").text()).toContain("En erreur");
    expect(panel.get(".exec__error").text()).toContain(
      "Variable « x » absente de l'environnement Local.",
    );
    await click(page(), ".panel [role='tab']", "Réponse");
    await flushPromises();
    expect(page().get(".panel").text()).toContain("Aucune réponse reçue");
  });

  it("sans exécution, le panneau ne montre que la définition", async () => {
    await openTest();
    await click(page(), ".step__name", "Créer");
    const panel = page().get(".panel");
    expect(panel.findAll('[role="tab"]')).toHaveLength(0);
    expect(panel.text()).toContain("Assertions");
  });
});
