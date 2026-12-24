/**
 * Jeux de données (docs/plan-v4.md, lot D) : l'onglet « Données » d'une requête (4.7-a), son
 * envoi par cas (4.7-b) et la ligne du run qui compte une fois (4.7-b bis), sur le faux cœur.
 */
import { clearMocks } from "@tauri-apps/api/mocks";
import { flushPromises } from "@vue/test-utils";
import { afterEach, describe, expect, it } from "vitest";

import { AUTOSAVE_MS } from "@/stores/workbench";

import { newRequest } from "../fakeWorkbench";
import type { AppWrapper } from "../mountApp";
import { click, openEditorTab, openProject, runWholeProject } from "../workbench/helpers";

let app: AppWrapper | undefined;

afterEach(() => {
  app?.unmount();
  app = undefined;
  clearMocks();
  document.body.innerHTML = "";
});

function wait(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

describe("onglet « Données » (4.7-a)", () => {
  it("commence un tableau d'après les variables de l'adresse et l'enregistre seul", async () => {
    let core;
    ({ app, core } = await openProject((c) => {
      c.workbench.requests.set(
        "commandes.yml",
        newRequest("Lister les commandes", {
          url: "{{baseUrl}}/orders?status={{statut}}&limit={{limite}}",
        }),
      );
    }));
    await click(app, '[role="treeitem"]', "Lister les commandes");
    // R4 : « Données » est dans le ⋯ de l'envoi ; choisi, il rejoint la rangée.
    await openEditorTab(app, "Données");
    expect(app.get(".editor__tab[aria-selected='true']").text()).toBe("Données");
    // T11 : « Tableau | Fichier » est un choix ; « Tableau » met le curseur dans le tableau.
    const sources = app.findAll('[aria-label="Source des données"] button');
    expect(sources.map((b) => [b.text(), b.attributes("aria-pressed")])).toEqual([
      ["Tableau", "false"],
      ["Fichier", "false"],
    ]);
    await click(app, '[aria-label="Source des données"] button', "Tableau");
    expect(sources[0]?.attributes("aria-pressed")).toBe("true");
    const heads = app
      .findAll(".data__input--head")
      .map((i) => (i.element as HTMLInputElement).value);
    expect(heads).toEqual(["statut", "limite"]);
    expect(document.activeElement).toBe(app.get('[data-cell="0:0"]').element);
    await app.get('[data-cell="0:0"]').setValue("pending");
    await app.get('[data-cell="0:1"]').setValue("10");
    // X4 : « + Cas » met le curseur dans la ligne ajoutée.
    await click(app, ".data button", "+ Cas");
    expect(document.activeElement).toBe(app.get('[data-cell="1:0"]').element);
    await app.get('[data-cell="1:0"]').setValue("cancelled");
    await app.get('[data-cell="1:1"]').setValue("10");
    await wait(AUTOSAVE_MS + 50);
    await flushPromises();
    expect(core.calls.filter((c) => c.cmd === "data_save").at(-1)?.args).toMatchObject({
      path: "commandes.yml",
      table: {
        columns: ["statut", "limite"],
        rows: [
          ["pending", "10"],
          ["cancelled", "10"],
        ],
      },
    });
    // Le cas choisi prend la place de la réponse tant qu'il n'est pas envoyé (4.7-a).
    await flushPromises();
    const view = app.get(".editor__receive .case");
    expect(view.text()).toContain("Cas 1 sur 2");
    expect(view.text()).toContain("Ces cas ne sont pas encore envoyés.");
    expect(app.find(".editor__receive .result").exists()).toBe(false);
    // Revenu sur un autre onglet de l'envoi : la réponse revient.
    await openEditorTab(app, "Paramètres");
    expect(app.find(".editor__receive .case").exists()).toBe(false);
    expect(app.find(".editor__receive .result").exists()).toBe(true);
  });

  it("T11 : Tab et Entrée vont de cellule en cellule, et ajoutent un cas en bas", async () => {
    ({ app } = await openProject((c) => {
      c.workbench.requests.set(
        "commandes.yml",
        newRequest("Lister les commandes", {
          url: "{{baseUrl}}/orders?status={{statut}}&limit={{limite}}",
          data: { file: "données/lister.csv", editable: true },
        }),
      );
      c.workbench.datasets.set("commandes.yml", {
        columns: ["statut", "limite"],
        rows: [["pending", "10"]],
      });
    }));
    await click(app, '[role="treeitem"]', "Lister les commandes");
    await openEditorTab(app, "Données");
    const cell = (r: number, c: number) => app?.get(`[data-cell="${String(r)}:${String(c)}"]`);
    // Entrée sur la dernière ligne remplie : un cas de plus, le curseur dans la même colonne.
    await cell(0, 1)?.trigger("keydown", { key: "Enter" });
    await flushPromises();
    expect(app.findAll("tbody tr")).toHaveLength(2);
    expect(document.activeElement).toBe(cell(1, 1)?.element);
    // Maj+Entrée remonte ; Entrée sur une dernière ligne vide n'en ajoute pas.
    await cell(1, 1)?.trigger("keydown", { key: "Enter", shiftKey: true });
    await flushPromises();
    expect(document.activeElement).toBe(cell(0, 1)?.element);
    await cell(1, 0)?.trigger("keydown", { key: "Enter" });
    await flushPromises();
    expect(app.findAll("tbody tr")).toHaveLength(2);
    // Tab sur la dernière cellule d'une ligne remplie : un cas de plus, première cellule.
    await cell(1, 0)?.setValue("paid");
    await cell(1, 1)?.trigger("keydown", { key: "Tab" });
    await flushPromises();
    expect(app.findAll("tbody tr")).toHaveLength(3);
    expect(document.activeElement).toBe(cell(2, 0)?.element);
  });

  it("T11 : « Données » n'est jamais proposé sur l'étape d'un test", async () => {
    ({ app } = await openProject());
    await click(app, '[role="treeitem"]', "Lister");
    const shown = app.findAll(".editor__tab").map((t) => t.text().split(" ")[0]);
    expect(shown).toEqual(["Paramètres", "En-têtes", "Corps", "Auth"]);
    await app.get(".editor__more").trigger("click");
    await flushPromises();
    const more = app.findAll('[role="menuitem"]').map((i) => i.text());
    expect(more).toEqual(["Enchaînement", "Réglages", "Documentation"]);
  });

  it("« Envoyer » joue chaque cas ; la réponse montrée est celle du cas choisi (4.7-b)", async () => {
    let core;
    ({ app, core } = await openProject((c) => {
      c.workbench.requests.set(
        "commandes.yml",
        newRequest("Lister les commandes", {
          url: "{{baseUrl}}/orders?status={{statut}}",
          data: { file: "données/lister.csv", editable: true },
        }),
      );
      c.workbench.datasets.set("commandes.yml", {
        columns: ["statut"],
        rows: [["pending"], ["cancelled"], ["paid"]],
      });
    }));
    await click(app, '[role="treeitem"]', "Lister les commandes");
    await click(app, "button", "Envoyer");
    expect(core.calls.some((c) => c.cmd === "request_send_cases")).toBe(true);
    const bar = app.get(".cases");
    expect(bar.text()).toContain("Cas 1 sur 3");
    expect(bar.get(".cases__ok").text()).toBe("✓ 2");
    expect(bar.get(".cases__ko").text()).toBe("✕ 1");
    // Les actions d'un cas ne se montrent que sur un cas en échec ; ce qu'il a obtenu se lit dans
    // la réponse.
    expect(app.find(".cases__actions").exists()).toBe(false);
    await click(app, ".cases__chip", "2");
    expect(app.get(".cases__chip--current").text()).toBe("✕ 2");
    await click(app, ".cases__actions button", "Ignorer ce cas pour ce résultat");
    expect(app.find(".cases__actions").exists()).toBe(false);
    expect(app.find(".cases__ko").exists()).toBe(false);
    expect(app.get(".cases__muted").text()).toBe("1 ignoré");
  });
});

describe("dans un run (4.7-b bis)", () => {
  it("la requête compte une fois, avec son détail par cas", async () => {
    ({ app } = await openProject((c) => {
      c.workbench.requests.set(
        "commandes.yml",
        newRequest("Lister les commandes", { data: { file: "données/l.csv", editable: true } }),
      );
      c.workbench.datasets.set("commandes.yml", {
        columns: ["statut"],
        rows: [["cancelled"], ["paid"]],
      });
      c.workbench.runStatus.set("commandes.yml", "failed");
    }));
    await runWholeProject();
    const row = app.findAll(".run__item").find((r) => r.text().includes("Lister les commandes"));
    expect(row?.text()).toContain("2 cas");
    expect(row?.text()).toContain("✕ cas 1");
    await row
      ?.findAll("button")
      .find((b) => b.text().includes("Voir les 2 cas"))
      ?.trigger("click");
    expect(row?.findAll(".run__case")).toHaveLength(2);
  });
});
