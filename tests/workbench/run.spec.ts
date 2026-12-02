import { clearMocks } from "@tauri-apps/api/mocks";
import { flushPromises } from "@vue/test-utils";
import { afterEach, describe, expect, it, vi } from "vitest";

import { requestKey, useWorkbenchStore } from "@/stores/workbench";

import { BOUTIQUE_TESTS } from "../fixtures";
import type { AppWrapper } from "../mountApp";
import { click, openProject } from "./helpers";

let app: AppWrapper | undefined;

afterEach(() => {
  app?.unmount();
  app = undefined;
  clearMocks();
  document.body.innerHTML = "";
});

describe("run d'un dossier", () => {
  it("exécute le dossier et affiche le résultat par requête", async () => {
    let core;
    ({ app, core } = await openProject((c) => {
      c.workbench.runStatus.set("Clients/creer.yml", "failed");
    }));
    const row = app
      .findAll('li[role="presentation"]')
      .find((li) => li.get('[role="treeitem"]').text().includes("Clients"));
    await row?.get(".row__more").trigger("click");
    // « Clients » ne contient que des requêtes : c'est un test (lot E, R3).
    await click(app, '[role="menuitem"]', "Exécuter le test");

    expect(core.calls.find((c) => c.cmd === "run_start")?.args).toMatchObject({
      folder: "Clients",
      environment: "Local",
    });
    const run = app.get(".run");
    expect(run.get(".run__title").text()).toBe(
      "Référentiel de tests / Clients / Dernière exécution",
    );
    // 5.2-f : le verdict en titre, « N en échec sur M », la part en échec en rouge.
    expect(run.get(".run__progress").text()).toBe("1 en échec sur 2");
    expect(run.get(".run__progress .run__bad").text()).toBe("1 en échec");
    // L'environnement du run est écrit, sans pastille (X8).
    expect(run.get(".run__meta").text().replace(/\s+/g, " ")).toMatch(
      /^sur Local · run #1 · 8 en même temps · 4,1 s · (aujourd'hui \d\d:\d\d|\d+ \S+ \d\d:\d\d)$/,
    );
    expect(run.find(".run__head .chip").exists()).toBe(false);
    // « Échecs » est montré d'abord ; « Tous » liste chaque requête.
    expect(run.findAll(".run__item")).toHaveLength(1);
    await click(app, ".run__tab", "Tous");
    const items = run.findAll(".run__item").map((i) => i.text().replace(/\s+/g, " "));
    // Étapes dans l'ordre ; celle qui suit l'échec n'est pas jouée.
    expect(items[0]).toContain("1POSTCréer");
    expect(items[0]).toContain("Échec");
    expect(items[1]).toContain("2GETLister");
    expect(items[1]).toContain("Non jouée");
    // À droite, la dernière exécution de la ligne choisie, plus « Résultat par test ».
    expect(run.text()).not.toContain("Résultat par test");
    expect(run.text()).not.toContain("Résultat par dossier");
  });

  it("relance seulement les échecs", async () => {
    let core;
    ({ app, core } = await openProject((c) => {
      c.workbench.runStatus.set("Clients/creer.yml", "failed");
    }));
    await click(app, '[aria-label^="Exécuter 3 requêtes sur Local"]');
    await click(app, ".run button", "Relancer les échecs");
    expect(core.commands()).toContain("run_retry_failures");
    await click(app, ".run__tab", "Tous");
    // Le test en échec est rejoué en entier (lot E, TE5).
    expect(app.findAll(".run__item")).toHaveLength(2);
    expect(app.get(".run__item").text()).toContain("Créer");
    expect(app.get(".run__meta").text()).toContain("run #2");
  });

  it("indique l'erreur de variable d'une requête", async () => {
    ({ app } = await openProject((c) => {
      c.workbench.runStatus.set("sante.yml", "error");
    }));
    await click(app, '[aria-label^="Exécuter 3 requêtes sur Local"]');
    expect(app.get(".run").text()).toContain("Variable « x » absente de l'environnement Local.");
  });
});

describe("écran du run (maquette 1f)", () => {
  const amountCheck = {
    id: "montant",
    target: "body.amount",
    passed: false,
    message: 'attendu number, reçu "129.90"',
    actual: '"129.90"',
    ignored: false,
  };

  it("détaille un échec et l'ignore pour ce run (RU3, VT2)", async () => {
    let core;
    ({ app, core } = await openProject((c) => {
      c.workbench.runStatus.set("Clients/creer.yml", "failed");
      c.workbench.runChecks.set("Clients/creer.yml", [amountCheck]);
    }));
    await click(app, '[aria-label^="Exécuter 3 requêtes sur Local"]');
    const failed = app.get(".run__item--failed");
    // La cible en échec est écrite une fois, sous la ligne (5.2-f).
    expect(failed.findAll(".run__target").map((t) => t.text())).toEqual(["body.amount"]);
    expect(failed.get(".run__failure").text().replace(/\s+/g, " ")).toContain(
      'body.amount — attendu number, reçu "129.90"',
    );

    await click(app, ".run__link", "Ignorer pour ce run");

    expect(core.calls.find((c) => c.cmd === "run_ignore_check")?.args).toMatchObject({
      path: "Clients/creer.yml",
      check: "montant",
    });
    // L'étape non jouée le reste (lot E, R3).
    expect(app.get(".run__progress").text()).toBe("2 réussies sur 3 · 1 non jouée");
    await click(app, ".run__tab", "Tous");
    expect(app.get(".run__ignored").text()).toBe("body.amount : ignorée pour ce run");
    // Le statut de la requête suit dans la barre latérale (R7).
    const row = app.findAll('[role="treeitem"]').find((r) => r.text().includes("Créer"));
    expect(row?.get(".row__status").attributes("title")).toMatch(/^Réussie le /);
    expect(row?.get(".row__status").text()).toBe("✓, réussie");
  });

  it("compte les échecs, tous et les lents ; une ligne, sept éléments au plus (RU2, E9)", async () => {
    ({ app } = await openProject((c) => {
      c.workbench.runStatus.set("Clients/creer.yml", "failed");
    }));
    await click(app, '[aria-label^="Exécuter 3 requêtes sur Local"]');
    expect(app.findAll(".run__tab").map((t) => t.text().replace(/\s+/g, " "))).toEqual([
      "Échecs 1",
      "Tous 3",
      "Lents 0",
    ]);
    await click(app, ".run__tab", "Tous");
    // Liste à plat, dans l'ordre du run : ni groupes, ni présentation à choisir.
    expect(app.findAll(".run__item").map((i) => i.get(".run__name").text())).toEqual([
      "Créer",
      "Lister",
      "Santé",
    ]);
    expect(app.find(".run__layout").exists()).toBe(false);
    // Marque, étape, méthode, nom, code, durée, « lente » : le détail va dessous.
    for (const item of app.findAll(".run__item")) {
      expect(item.findAll(":scope > :not(.run__details)")).toHaveLength(7);
    }
    expect(
      app
        .findAll(".run__item")[0]
        ?.findAll(":scope > .run__info")
        .map((i) => i.text()),
    ).toEqual(["500", "12 ms"]);
    await click(app, ".run__tab", "Lents");
    expect(app.get(".run__none").text()).toBe("Aucune requête lente.");
  });

  it("change d'onglet au clavier (RU2)", async () => {
    ({ app } = await openProject((c) => {
      c.workbench.runStatus.set("Clients/creer.yml", "failed");
    }));
    await click(app, '[aria-label^="Exécuter 3 requêtes sur Local"]');
    const selected = (): string => app?.get('.run__tab[aria-selected="true"]').text() ?? "";
    expect(selected()).toContain("Échecs");
    await app.get('.run__tab[aria-selected="true"]').trigger("keydown", { key: "ArrowRight" });
    expect(selected()).toContain("Tous");
    await app.get('.run__tab[aria-selected="true"]').trigger("keydown", { key: "End" });
    expect(selected()).toContain("Lents");
    await app.get('.run__tab[aria-selected="true"]').trigger("keydown", { key: "ArrowRight" });
    expect(selected()).toContain("Échecs");
  });

  it("suit l'avancement diffusé par le cœur, sans revenir en arrière (RU5, R3)", async () => {
    let core;
    ({ app, core } = await openProject());
    await click(app, '[aria-label^="Exécuter 3 requêtes sur Local"]');
    const run = structuredClone(core.workbench.lastRun);
    if (!run) throw new Error("run absent");
    const older = { ...structuredClone(run), revision: 0, finished: false };
    const projectId = core.calls.find((c) => c.cmd === "run_start")?.args.project;
    await core.emit("arnod://run", { projectId, run: older, origin: "" });
    await flushPromises();
    expect(app.get(".run__progress").text()).toBe("3 réussies sur 3");

    const newer = {
      ...structuredClone(run),
      revision: run.revision + 1,
      finished: false,
      finishedAt: null,
    };
    const first = newer.items[0];
    if (first) first.status = "running";
    await core.emit("arnod://run", { projectId, run: newer, origin: "" });
    await flushPromises();
    expect(app.get(".run__progress").text()).toBe("En cours · 2/3");
    expect(app.findAll(".run__head button").map((b) => b.text())).toEqual([
      "Copier la commande",
      "Annuler",
    ]);
  });

  it("annonce un dossier sans requête (RU6)", async () => {
    let core;
    ({ app, core } = await openProject((c) => {
      c.workbench.folders.add("Vide");
    }));
    const row = app
      .findAll('li[role="presentation"]')
      .find((li) => li.get('[role="treeitem"]').text().includes("Vide"));
    // X7 (4.1-a) : ▶ sur la ligne ; le menu ⋯ n'a plus « Exécuter les tests du dossier ».
    await row?.get('[aria-label="Exécuter les tests de Vide"]').trigger("click");
    await flushPromises();
    expect(core.commands()).toContain("run_start");
    expect(app.get(".run__empty").text()).toBe("Aucune requête à exécuter dans ce dossier.");
  });
});

describe("côté droit, export et commande du run (5.2-f ; E9, E10)", () => {
  const nameCheck = {
    id: "nom",
    target: "body.name",
    passed: false,
    message: 'attendu "Léa", reçu "Alice"',
    actual: '"Alice"',
    ignored: false,
  };

  async function runProject(): Promise<ReturnType<typeof openProject>> {
    const opened = await openProject((c) => {
      c.workbench.runStatus.set("Clients/creer.yml", "failed");
      c.workbench.runChecks.set("Clients/creer.yml", [nameCheck]);
      c.workbench.runBodies.set("Clients/creer.yml", '{"id":7,"name":"Alice"}');
    });
    app = opened.app;
    await click(app, '[aria-label^="Exécuter 3 requêtes sur Local"]');
    return opened;
  }

  it("la ligne choisie montre la dernière exécution de sa requête, celle du run", async () => {
    const { core } = await runProject();
    const side = page().get(".run__side");
    expect(side.get(".run__side-title").text()).toBe("Dernière exécution · ce run");
    // Le premier échec est choisi d'abord ; sa réponse vient du résultat gardé par le cœur.
    expect(page().get('.run__name[aria-current="true"]').text()).toBe("Créer");
    expect(core.calls.find((c) => c.cmd === "request_result")?.args).toMatchObject({
      path: "Clients/creer.yml",
    });
    expect(side.get(".run__side-name").text()).toContain("POSTCréer");
    expect(side.get(".run__code").text()).toBe("500 Internal Server Error");
    expect(side.get(".run__side-status").text()).toContain("12 ms");
    // Le corps, mis en forme par le cœur ; la valeur lue par l'assertion en échec est marquée.
    expect(side.get(".run__code-body").text()).toContain('"name"');
    expect(side.findAll(".tok--read").map((t) => t.text())).toEqual(['"Alice"']);
    // Une autre ligne : sa propre dernière exécution.
    await click(page(), ".run__tab", "Tous");
    await click(page(), ".run__name", "Santé");
    expect(page().get('.run__name[aria-current="true"]').text()).toBe("Santé");
    expect(side.get(".run__code").text()).toBe("200 OK");
    await click(page(), ".run__side button", "Ouvrir la requête");
    expect(core.calls.filter((c) => c.cmd === "layout_open_selection").at(-1)?.args).toMatchObject({
      content: { kind: "request", path: "sante.yml" },
    });
  });

  it("le « ? » du côté droit s'ouvre au clavier", async () => {
    await runProject();
    const help = page().get(".run__help");
    expect(help.attributes("aria-label")).toBe(
      "Aide : la ligne du run devient la dernière exécution de la requête",
    );
    expect(help.attributes("aria-expanded")).toBe("false");
    await help.trigger("click");
    expect(help.attributes("aria-expanded")).toBe("true");
    const panel = page().get(`#${help.attributes("aria-controls") ?? ""}`);
    expect(panel.isVisible()).toBe(true);
  });

  it("ouvrir la requête après le run montre cette exécution, sans la renvoyer (E9)", async () => {
    const { core } = await runProject();
    await click(page(), '[role="treeitem"]', "Créer");
    await flushPromises();
    const editor = useWorkbenchStore().editors[requestKey(BOUTIQUE_TESTS, "Clients/creer.yml")];
    expect(editor?.outcome?.response.status).toBe(500);
    expect(core.commands()).not.toContain("request_send");
  });

  it("« Exporter ▾ » fait écrire le rapport par le cœur, au format choisi (Q9)", async () => {
    const { core } = await runProject();
    await click(page(), ".run__export");
    const items = page()
      .findAll('[role="menu"][aria-label="Exporter le rapport du run"] [role="menuitem"]')
      .map((i) => i.text());
    expect(items).toEqual(["JUnit (XML)", "Allure (dossier allure-results)", "HTML"]);
    await click(page(), '[role="menuitem"]', "JUnit");
    const run = core.workbench.lastRun;
    expect(core.calls.find((c) => c.cmd === "run_export")?.args).toEqual({
      project: BOUTIQUE_TESTS,
      run: run?.id,
      format: "junit",
    });
    expect(page().get(".toast").text()).toContain(
      "✓ Rapport JUnit (XML) enregistré : /home/julien/rapports/rapport.junit",
    );
  });

  it("un export annulé dans le sélecteur ne dit rien", async () => {
    const { core } = await runProject();
    core.workbench.exportPath = null;
    await click(page(), ".run__export");
    await click(page(), '[role="menuitem"]', "HTML");
    expect(core.commands()).toContain("run_export");
    expect(page().find(".toast").exists()).toBe(false);
  });

  it("« Copier la commande » copie celle du dossier, avec l'environnement du run (E10)", async () => {
    const writeText = vi.fn(() => Promise.resolve());
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    const { core } = await runProject();
    await click(page(), ".run__head button", "Copier la commande");
    expect(core.calls.find((c) => c.cmd === "cli_command")?.args).toMatchObject({
      path: "",
      environment: "Local",
    });
    expect(writeText).toHaveBeenCalledWith('arnod run "" --env "Local"');
  });
});

/** Application montée par le test en cours. */
function page(): AppWrapper {
  if (!app) throw new Error("application non montée");
  return app;
}
