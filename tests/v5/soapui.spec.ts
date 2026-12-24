/**
 * V5 lot C : import SoapUI (docs/plan-v5.md, SU1, R9, écran 2.3-e), sur le faux cœur : la
 * fenêtre « Importer » reconnaît un projet SoapUI, le rapport liste les étapes Groovy à réécrire
 * et les correspondances, « Accepter la proposition » et « Réécrire en JavaScript » ; l'étape à
 * réécrire se reprend aussi depuis l'onglet du test.
 */
import { clearMocks } from "@tauri-apps/api/mocks";
import { flushPromises } from "@vue/test-utils";
import { afterEach, describe, expect, it } from "vitest";

import { rewriteLabel } from "@/lib/imports";
import { stepSummary } from "@/lib/flow";
import type { FlowStep } from "@/types/ipc";

import { soapuiReport, soapuiSource } from "../fakeImports";
import { BOUTIQUE_TESTS, firstRunSnapshot } from "../fixtures";
import { installFakeCore } from "../fakeCore";
import { newRequest } from "../fakeWorkbench";
import { type AppWrapper, mountApp } from "../mountApp";
import { click, openProject } from "../workbench/helpers";

let wrapper: AppWrapper | undefined;

afterEach(() => {
  wrapper?.unmount();
  wrapper = undefined;
  clearMocks();
  document.body.innerHTML = "";
});

const SOAPUI = "/home/utilisateur/soapui/paiements-soapui-project.xml";

async function clickButton(app: AppWrapper, selector: string, text: string): Promise<void> {
  const found = app.findAll(`${selector} button`).find((b) => b.text().trim() === text);
  if (!found) throw new Error(`bouton « ${text} » introuvable`);
  await found.trigger("click");
  await flushPromises();
}

async function openReport(): Promise<AppWrapper> {
  const { app } = await openProject((c) => {
    c.imports.reports[BOUTIQUE_TESTS] = soapuiReport(BOUTIQUE_TESTS, "boutique-tests");
  });
  const { useImportStore } = await import("@/stores/imports");
  await useImportStore().openReport(BOUTIQUE_TESTS);
  await flushPromises();
  return app;
}

describe("import SoapUI : affichage (pur)", () => {
  it("une étape Groovy se lit « proposition » ou « à la main »", () => {
    const report = soapuiReport("p", "projet");
    expect(report.items.map(rewriteLabel)).toEqual([
      "proposition",
      "proposition",
      "à la main",
      "proposition",
      "non importé",
    ]);
  });

  it("une étape à réécrire se résume par son langage", () => {
    const step: FlowStep = {
      id: "g1",
      name: "Contrôler le total",
      kind: "script",
      code: "",
      rewrite: { language: "groovy", code: "assert total > 0", targets: {} },
    };
    expect(stepSummary(step, [])).toBe("Groovy · à réécrire");
  });
});

describe("import SoapUI (V5 lot C)", () => {
  it("SU1 : la fenêtre « Importer » reconnaît un projet SoapUI", async () => {
    const core = installFakeCore(firstRunSnapshot());
    core.imports.sources[SOAPUI] = soapuiSource(SOAPUI);
    core.imports.picked = SOAPUI;
    const app = await mountApp();
    wrapper = app;
    await clickButton(app, ".first-run__import", "ou un fichier…");
    const dialog = app.get("dialog[open]");
    expect(dialog.text()).toContain(
      "✓ Projet SoapUI · 2 contrats WSDL · 38 étapes SOAP dans 17 dossiers et tests",
    );
    expect(dialog.text()).toContain(
      "4 scripts Groovy à réécrire, dont 3 avec une proposition sans code.",
    );
    await clickButton(app, "dialog[open]", "Importer");
    expect(app.get(".report .page-bar__crumb").text()).toBe("Paiements partenaires");
    expect(app.get(".report .page-bar .fact").text()).toContain("projet SoapUI");
  });

  it("2.3-e : à réécrire, correspondances, proposition sans code", async () => {
    const app = await openReport();
    wrapper = app;
    expect(app.get(".report__main h3").text()).toBe("À réécrire 4 · 3 propositions sans code");
    const stats = app.findAll(".report__stat").map((s) => s.text());
    expect(stats).toContain("2contrats WSDL");
    expect(stats).toContain("3réécritures proposées");
    const mappings = app.findAll(".report__mappings tbody tr").map((r) => r.text());
    expect(mappings).toContain("Scripts Groovyétapes à réécrire4");
    expect(mappings).toContain("Transferts de propriétésextractions9");
    // Première ligne choisie : l'étape Groovy et sa proposition.
    const detail = app.get(".report__detail");
    expect(detail.get("h3").text()).toBe("Cartes / Paiement en 3 fois · Contrôler le total");
    expect(detail.get(".page__part").text()).toContain("étape Groovy");
    expect(detail.get(".report__open").text()).toBe("Ouvrir l'étape");
    expect(detail.text()).toContain("Avant · Groovy");
    expect(detail.get(".report__code").text()).toContain("assert total > 0");
    expect(detail.text()).toContain("Proposition d'Arnod · sans code");
    expect(detail.findAll(".report__cell").map((c) => c.text())).toEqual([
      "total",
      "supérieur à",
      "0",
      "ensuite, aller à l'étape",
      "Payer",
    ]);
    expect(detail.text()).toContain("Tout le script est couvert : 2 instructions sur 2.");
    expect(detail.get(".page__notice").text()).toContain(
      "Le test « Paiement en 3 fois » ne s'exécute pas tant qu'il reste une étape à réécrire",
    );
    expect(app.findAll(".report .button--primary").map((b) => b.text())).toEqual([
      "Accepter la proposition",
    ]);

    await clickButton(app, ".report__detail", "Accepter la proposition");
    expect(app.get(".report__item").text()).toContain("repris");
    expect(app.get(".report__detail").text()).toContain("Proposition acceptée");
    expect(app.find(".report__detail .report__actions").exists()).toBe(false);
    expect(app.find(".report__detail .page__notice").exists()).toBe(false);
    await clickButton(app, ".toast", "Annuler");
    expect(app.get(".report__item").text()).toContain("proposition");
  });

  it("R9 : sans proposition, seul « Réécrire en JavaScript », au clavier", async () => {
    const app = await openReport();
    wrapper = app;
    const first = app.get(".report__item");
    await first.trigger("keydown", { key: "ArrowDown" });
    await first.trigger("keydown", { key: "ArrowDown" });
    await flushPromises();
    const rows = app.findAll(".report__item");
    await rows[1]?.trigger("keydown", { key: "ArrowDown" });
    await flushPromises();
    const detail = app.get(".report__detail");
    expect(detail.get("h3").text()).toBe("Cartes / Échéancier · Calculer l'échéancier");
    expect(detail.text()).toMatch(/Pas de proposition sans code : \d+ instructions? sur \d+/);
    const buttons = detail.findAll(".report__actions button").map((b) => b.text());
    expect(buttons).toEqual(["Réécrire en JavaScript"]);
    await clickButton(app, ".report__detail", "Réécrire en JavaScript");
    expect(app.get(".report__detail").text()).toContain("Étape script à écrire en JavaScript");
  });
});

describe("étape à réécrire dans l'onglet du test (2.3-e)", () => {
  it("« Accepter la proposition » remplace l'étape Groovy par une condition", async () => {
    const { app, core } = await openProject((c) => {
      c.workbench.folders.add("Paiement");
      c.workbench.requests.set(
        "Paiement/payer.yml",
        newRequest("Payer", { url: "{{baseUrl}}/paiement", seq: 1 }),
      );
      c.workbench.flows.set("Paiement", {
        onFailure: "stop",
        steps: [
          {
            id: "g1",
            name: "Contrôler le total",
            kind: "script",
            code: "",
            rewrite: {
              language: "groovy",
              code: 'def total = 1\nassert total > 0\ntestRunner.gotoStepByName("Payer")',
              targets: { Payer: "r:payer.yml" },
            },
          },
          { id: "r:payer.yml", name: "", kind: "request", file: "payer.yml" },
        ],
      });
    });
    wrapper = app;
    const { useFlowsStore } = await import("@/stores/flows");
    await click(app, '[role="treeitem"]', "Paiement");
    useFlowsStore().select(BOUTIQUE_TESTS, "Paiement", "g1");
    await flushPromises();
    const panel = app.get(".panel");
    expect(panel.text()).toContain("À réécrire : le test ne s'exécute pas");
    expect(panel.text()).toContain("Proposition d'Arnod · sans code");
    await clickButton(app, ".panel", "Accepter la proposition");
    const call = core.calls.find((c) => c.cmd === "flow_rewrite");
    expect(call?.args).toMatchObject({ path: "Paiement", step: "g1", choice: "proposal" });
    const flow = core.workbench.flows.get("Paiement");
    expect(flow?.steps[0]).toMatchObject({ kind: "condition", next: "r:payer.yml" });
  });
});
