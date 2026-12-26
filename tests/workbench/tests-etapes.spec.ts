/**
 * Lot E : tests et étapes (docs/plan-mvp-e-tests-etapes.md) — onglet du test, nouveau test,
 * « + Étape », onglet « Variables », « Envoyé » et « Garder », « modifié, pas encore envoyé ».
 */
import { clearMocks } from "@tauri-apps/api/mocks";
import { flushPromises } from "@vue/test-utils";
import { afterEach, describe, expect, it } from "vitest";

import { AUTOSAVE_MS } from "@/stores/workbench";
import type { RequestDoc } from "@/types/ipc";

import { newRequest, okOutcome } from "../fakeWorkbench";
import type { AppWrapper } from "../mountApp";
import { click, openProject, openResponseTab, stepTitle } from "./helpers";

let app: AppWrapper | undefined;

afterEach(() => {
  app?.unmount();
  app = undefined;
  clearMocks();
  document.body.innerHTML = "";
});

async function waitAutosave(): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, AUTOSAVE_MS + 50));
  await flushPromises();
}

describe("test = dossier d'étapes (4.2-a)", () => {
  it("ouvre l'onglet du test, ses étapes numérotées, et l'exécute", async () => {
    let core;
    ({ app, core } = await openProject((c) => {
      const creer = c.workbench.requests.get("Clients/creer.yml");
      if (creer)
        creer.extractions = [
          { name: "client.id", source: "body.id", enabled: true, scope: "runtime" },
        ];
      c.workbench.runStatus.set("Clients/creer.yml", "failed");
    }));
    // 1.2-h : ni fiole ni dossier ; un test se lit comme une requête, en 400 avec son chevron.
    const row = app.findAll('[role="treeitem"]').find((r) => r.text().includes("Clients"));
    expect(row?.find(".row__flask").exists()).toBe(false);
    expect(row?.find(".row__chevron").exists()).toBe(true);
    expect(row?.element.parentElement?.classList.contains("row--folder")).toBe(false);
    await click(app, '[role="treeitem"]', "Clients");

    const tab = app.get(".test");
    expect(tab.get<HTMLInputElement>(".page-bar__title input").element.value).toBe("Clients");
    const steps = tab.findAll(".step").map((s) => s.text().replace(/\s+/g, " "));
    expect(steps[0]).toMatch(/^Étape 1 : Créer POST/);
    expect(steps[0]).toContain("→ client.id");
    expect(steps[1]).toMatch(/^Étape 2 : Lister GET \/clients/);
    expect(app.findAll(".zone__badge").map((b) => b.text())).toContain("TEST");

    await click(app, ".test button", "Exécuter le test");
    expect(core.calls.find((c) => c.cmd === "run_start")?.args).toMatchObject({
      folder: "Clients",
    });
    // Le run s'affiche dans l'onglet du test (T10) : l'étape 2 est « non jouée ».
    const marks = app.findAll(".step__mark").map((m) => m.text());
    expect(marks[0]).toMatch(/^✕ 500/);
    expect(marks[1]).toBe("non jouée");
    expect(app.get(".test__last").text()).toContain("En échec à l'étape 1");
  });

  it("« + Étape » ajoute la requête suivante et l'ouvre dans la page, curseur dans l'adresse", async () => {
    let core;
    ({ app, core } = await openProject());
    await click(app, '[role="treeitem"]', "Clients");
    await click(app, ".test button", "+ Étape");
    expect(core.calls.find((c) => c.cmd === "tree_add_step")?.args).toMatchObject({
      test: "Clients",
    });
    const title = app.get(".test__detail .editor__title input");
    expect((title.element as HTMLInputElement).value).toBe("Étape 3");
    expect(document.activeElement).toBe(app.get(".editor__url").element);
    // Sa place se lit dans la liste, à gauche : la page n'a pas changé.
    expect(stepTitle(app.get('.steps [aria-current="true"]').element)).toBe("Étape 3 : Étape 3");
  });
});

describe("nouveau test (4.1-b)", () => {
  it("crée le dossier du test et son étape 1, ouverte, au clavier", async () => {
    let core;
    ({ app, core } = await openProject());
    const add = app.get('[aria-label="Ajouter au référentiel de tests de boutique-tests"]');
    await add.trigger("keydown", { key: "ArrowDown" });
    await flushPromises();
    const items = app.findAll('[role="menuitem"]');
    // Lot K (1.2-a ter) : « Nouveau test » en tête, Ctrl+N.
    expect(items[0]?.text()).toBe("Nouveau testCtrl+N");
    await items[0]?.trigger("keydown", { key: "Enter" });
    await flushPromises();
    expect(core.calls.find((c) => c.cmd === "tree_create_test")?.args).toMatchObject({
      parent: "",
    });
    // X6 (4.1-b) : la ligne du test en saisie, nom proposé ; Entrée ouvre l'étape 1.
    const field = app.get(".row__input");
    expect(document.activeElement).toBe(field.element);
    expect((field.element as HTMLInputElement).value).toBe("Nouveau test");
    expect(app.get(".row__naming").text()).toBe("Entrée : ouvrir l'étape 1Échap : garder ce nom");
    await field.trigger("keydown", { key: "Enter" });
    await flushPromises();
    const names = app.findAll('[role="treeitem"]').map((i) => i.text());
    expect(names).toContain("Nouveau test");
    expect(names).toContain("1Étape 1");
    expect(document.activeElement).toBe(app.get(".editor__url").element);
    // La page du test s'ouvre sur elle (PT13).
    expect(app.get<HTMLInputElement>(".page-bar__title input").element.value).toBe("Nouveau test");
    expect(app.findAll(".steps .step__name").map((n) => n.text())).toEqual(["Étape 1"]);
  });
});

describe("extractions (4.2-b bis)", () => {
  it("ajoute une variable dans l'onglet « Variables » et l'enregistre", async () => {
    let core;
    ({ app, core } = await openProject((c) => {
      c.workbench.requests.set(
        "Clients/lire.yml",
        newRequest("Lire", { url: "{{baseUrl}}/clients/{{client.id}}" }),
      );
    }));
    await click(app, '[role="treeitem"]', "Créer");
    await openResponseTab(app, "Variables");
    await click(app, "button", "+ Variable");
    await app.get(".vars__name").setValue("client.id");
    await app.findAll(".vars__input")[1]?.setValue("body.id");
    await waitAutosave();
    const saved = core.workbench.requests.get("Clients/creer.yml");
    expect(saved?.extractions).toEqual([
      { name: "client.id", source: "body.id", enabled: true, scope: "runtime" },
    ]);
    // R6 : l'onglet « Variables » ne porte pas de compteur : la liste se lit dessous.
    expect(app.get(".result__tab[aria-selected='true']").text()).toBe("Variables");
    expect(app.findAll(".vars__row")).toHaveLength(1);
    // « Utilisée par » liste les requêtes qui lisent la variable.
    await flushPromises();
    expect(app.get(".vars__users").text()).toContain("Lire");
  });

  it("montre la dernière valeur extraite et ce qui est parti dans « Envoyé »", async () => {
    ({ app } = await openProject((c) => {
      const creer = c.workbench.requests.get("Clients/creer.yml");
      if (creer)
        creer.extractions = [
          { name: "client.id", source: "body.id", enabled: true, scope: "runtime" },
        ];
      c.workbench.nextSend = okOutcome({
        sent: {
          environment: "Local",
          method: "POST",
          url: "https://api.test/clients",
          headers: [["Content-Type", "application/json"]],
          body: '{"ref":"7c1e2b04-5d3a-4f6e-9b21-0c8d4e7a91f3"}',
          drawn: [
            {
              name: "$randomUUID",
              value: "7c1e2b04-5d3a-4f6e-9b21-0c8d4e7a91f3",
              source: "request.body.ref",
            },
            { name: "$timestamp", value: "1794495731", source: null },
          ],
          used: [{ name: "baseUrl", value: "https://api.test", source: "environment" }],
          extracted: [{ name: "client.id", source: "body.id", value: "cus_7", message: null }],
          oauth2: null,
        },
      });
    }));
    await click(app, '[role="treeitem"]', "Créer");
    await app.get(".editor__line").trigger("submit");
    await flushPromises();
    await openResponseTab(app, "Variables");
    expect(app.get(".vars__value").text()).toBe("cus_7");

    await openResponseTab(app, "Envoyé");
    const sent = app.get(".sent");
    expect(sent.get(".sent__url").text()).toBe("https://api.test/clients");
    expect(sent.get(".sent__body").text()).toContain('"ref": "7c1e2b04');
    expect(sent.findAll('[aria-label="Valeurs tirées"] li')).toHaveLength(2);
    expect(sent.findAll('[aria-label="Variables utilisées"] li')).toHaveLength(1);
    // « Garder » : une extraction de la valeur envoyée, nommée d'après sa place (VD3).
    await click(app, ".sent__keep");
    expect(app.get(".sent__kept").text()).toBe("gardée : ref");
    expect(app.findAll(".sent__keep")).toHaveLength(0);
    await openResponseTab(app, "Variables");
    expect(app.findAll(".vars__name").map((i) => (i.element as HTMLInputElement).value)).toEqual([
      "client.id",
      "ref",
    ]);
  });
});

describe("modifié, pas encore envoyé (écart 4.2-b)", () => {
  it("signale une modification après l'envoi et revient à la version envoyée", async () => {
    let core;
    ({ app, core } = await openProject());
    await click(app, '[role="treeitem"]', "Lister");
    expect(app.find(".editor__notice").exists()).toBe(false);
    await app.get(".editor__line").trigger("submit");
    await flushPromises();
    expect(app.find(".editor__notice").exists()).toBe(false);

    await app.get(".editor__url").setValue("{{baseUrl}}/autre");
    // R7 : dans la ligne de titre, seulement quand c'est le cas.
    const notice = app.get(".editor__title .editor__notice--unsent");
    expect(notice.findAll("span:not([aria-hidden])")[0]?.text()).toBe("Modifié depuis l'envoi");
    expect(notice.get("button").text()).toBe("Revenir à la version envoyée");
    await click(app, ".editor__notice button", "Revenir");
    expect((app.get(".editor__url").element as HTMLInputElement).value).toBe("{{baseUrl}}/clients");
    expect(app.find(".editor__notice").exists()).toBe(false);
    await waitAutosave();
    expect((core.workbench.requests.get("Clients/lister.yml") as RequestDoc).url).toBe(
      "{{baseUrl}}/clients",
    );
  });
});
