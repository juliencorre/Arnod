/**
 * V8 lot A : critères de sortie, décision et PV de recette (docs/plan-v8.md, CS1 à CS5 ; écrans
 * 6.5-a à e), sur le faux cœur. Les règles, le calcul et le PDF sont testés côté Rust
 * (`core/src/recette/criteria.rs`, `decision_tests.rs`, `report/pdf.rs`).
 */
import { clearMocks } from "@tauri-apps/api/mocks";
import { flushPromises } from "@vue/test-utils";
import { afterEach, describe, expect, it } from "vitest";

import { exitSummary, resultsText, thresholdText, valueText } from "@/lib/decision";
import { useNetworkStore } from "@/stores/network";

import { boutiqueAnomalies } from "../fakeAnomalies";
import { boutiqueCampaigns } from "../fakeCampaigns";
import type { FakeCore } from "../fakeCore";
import { boutique } from "../fakeRecette";
import { boutiqueRequirements, boutiqueRequirementTests } from "../fakeRequirements";
import { BOUTIQUE_TESTS } from "../fixtures";
import type { AppWrapper } from "../mountApp";
import { openProject } from "../workbench/helpers";

let wrapper: AppWrapper | undefined;
const RECETTE = "Recette fonctionnelle";

afterEach(() => {
  wrapper?.unmount();
  wrapper = undefined;
  clearMocks();
  document.body.innerHTML = "";
});

async function open(
  extra?: (core: FakeCore) => void,
): Promise<{ app: AppWrapper; core: FakeCore }> {
  const opened = await openProject((c) => {
    c.recette.products[BOUTIQUE_TESTS] = [boutique()];
    boutiqueRequirements(c.requirements, BOUTIQUE_TESTS);
    boutiqueRequirementTests(c.workbench);
    c.workbench.envs.push({
      name: RECETTE,
      color: "orange",
      protected: false,
      variables: [{ name: "baseUrl", value: "https://recette.boutique.dev" }],
      locals: [],
    });
    c.workbench.active = RECETTE;
    boutiqueCampaigns(c.campaigns, c.workbench, c.recette, BOUTIQUE_TESTS);
    boutiqueAnomalies(c.anomalies, BOUTIQUE_TESTS, "boutique-v3");
    extra?.(c);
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

async function press(label: string): Promise<void> {
  const button = [...document.querySelectorAll<HTMLButtonElement>("dialog[open] button")].find(
    (b) => b.textContent.trim().startsWith(label),
  );
  if (!button) throw new Error(`bouton « ${label} » introuvable`);
  button.click();
  await flushPromises();
}

async function openValidation(app: AppWrapper): Promise<void> {
  await click(app, ".camps__row--validation", "Boutique v3");
  await flushPromises();
}

describe("Critères de sortie et PV (6.5)", () => {
  it("libellés : seuils, valeurs et en-tête de l'encadré", () => {
    expect(thresholdText("passRate", 95)).toBe("au moins 95 %");
    expect(thresholdText("executed", 100)).toBe("tous");
    expect(thresholdText("major", 0)).toBe("aucune");
    expect(thresholdText("criticalUncovered", 3)).toBe("au plus 3");
    const r = {
      kind: "passRate" as const,
      threshold: 95,
      adjusted: false,
      met: false,
      value: 89,
      detail: "16 / 18",
      anomalies: [],
    };
    expect(valueText(r)).toBe("89 % · 16 / 18");
    expect(valueText({ ...r, value: null })).toBe("non exécuté");
  });

  it("6.5-d : les résultats du PV s'accordent avec leur nombre", () => {
    const run = { campaign: "Smoke", number: 1, started: "2026-11-06T10:05", planned: 18 };
    expect([
      resultsText({ ...run, played: 18, passed: 16 }),
      resultsText({ ...run, played: 1, passed: 0 }),
    ]).toEqual([
      "campagne Smoke : 18 tests, 16 réussis, 2 en échec",
      "campagne Smoke : 1 test, 0 réussi, 1 en échec",
    ]);
  });

  it("6.5-a : le modèle du projet se règle dans les réglages et s'enregistre seul", async () => {
    const { core } = await open();
    await useNetworkStore().openProjectSettings(BOUTIQUE_TESTS, RECETTE, "criteria");
    await flushPromises();
    const tab = [...document.querySelectorAll<HTMLButtonElement>('[role="tab"]')].find(
      (t) => t.textContent.trim() === "Critères de sortie",
    );
    expect(tab?.getAttribute("aria-selected")).toBe("true");
    const panel = document.querySelector(".exs");
    expect(panel?.textContent).toContain("Réussite des tests");
    expect(panel?.textContent).toContain("Exigences critiques sans test");
    const input = document.querySelector<HTMLInputElement>(
      'input[aria-label="Seuil : Réussite des tests"]',
    );
    if (!input) throw new Error("seuil absent");
    input.value = "90";
    input.dispatchEvent(new Event("input"));
    const select = document.querySelector<HTMLSelectElement>(".exs__environment select");
    if (!select) throw new Error("liste absente");
    select.value = RECETTE;
    select.dispatchEvent(new Event("change"));
    await press("Fermer");
    expect(core.decisions.models[BOUTIQUE_TESTS]?.criteria[0]?.threshold).toBe(90);
    expect(core.decisions.models[BOUTIQUE_TESTS]?.environment).toBe(RECETTE);
  });

  it("6.5-b : critères calculés sur la dernière exécution, ajustés pour la validation", async () => {
    const { app, core } = await open();
    await openValidation(app);
    const box = app.get(".exit");
    // E3 de Complète sur Recette fonctionnelle, ANO-0042 et ANO-0040 majeures ouvertes.
    expect(box.text()).toContain("Recette fonctionnelle · exécution E3 du 06/11");
    expect(box.text()).toContain("Anomalies majeures ouvertes");
    expect(box.text()).toContain("ANO-0042");
    expect(box.text()).toContain("« Validée » n'est pas possible");
    const before = core.decisions.validations[`${BOUTIQUE_TESTS}::boutique-v3`];
    expect(before?.criteria).toBeNull();
    await click(app, ".exit button", "Ajuster pour cette validation");
    const input = app.get('input[aria-label="Seuil pour v3 : Anomalies majeures ouvertes"]');
    await input.setValue("2");
    await click(app, ".exit button", "Ajuster");
    expect(app.get(".exit").text()).toContain("ajusté pour v3");
    expect(core.decisions.validations[`${BOUTIQUE_TESTS}::boutique-v3`]?.criteria?.[2]).toEqual({
      kind: "major",
      threshold: 2,
    });
    // Revenir au modèle.
    await click(app, ".exit button", "Ajuster pour cette validation");
    await click(app, ".exit button", "Revenir au modèle du projet");
    expect(app.get(".exit").text()).not.toContain("ajusté pour v3");
  });

  it("6.5-b : l'environnement de décision se choisit dans la validation", async () => {
    const { app, core } = await open();
    await openValidation(app);
    const select = app.get<HTMLSelectElement>("select.val__env");
    await select.setValue("Local");
    await flushPromises();
    expect(core.decisions.validations[`${BOUTIQUE_TESTS}::boutique-v3`]?.environment).toBe("Local");
    expect(app.get(".exit h3").text()).toContain("Local · ");
  });

  it("6.5-c à e : décision avec réserves, PV produit, PV signé rattaché", async () => {
    const { app, core } = await open();
    await openValidation(app);
    // Une exécution est terminée : la décision passe devant « + Campagne ».
    expect(app.findAll(".val .button--primary").map((b) => b.text())).toEqual([
      "Prononcer la décision…",
    ]);
    await click(app, ".page-bar button", "Prononcer la décision");
    const dialog = document.querySelector("#decision-dialog");
    expect(dialog?.textContent).toContain("Validée");
    const validated = dialog?.querySelector<HTMLInputElement>('input[value="validated"]');
    expect(validated?.disabled).toBe(true);
    expect(dialog?.textContent).toContain("critères non atteints");
    expect(dialog?.textContent).toContain("ANO-0042 · Majeure");
    const add = dialog?.querySelector<HTMLInputElement>('input[placeholder="Nouvelle réserve"]');
    if (!add) throw new Error("champ absent");
    add.value = "Revoir l'aide en ligne";
    add.dispatchEvent(new Event("input"));
    await flushPromises();
    await press("+ Ajouter une réserve");
    const comment = dialog?.querySelector("textarea");
    if (!comment) throw new Error("commentaire absent");
    comment.value = "Mise en production après correction.";
    comment.dispatchEvent(new Event("input"));
    await press("Produire le PV de recette");
    const decision = core.decisions.validations[`${BOUTIQUE_TESTS}::boutique-v3`]?.decisions[0];
    expect(decision?.decision).toBe("withReserves");
    expect(decision?.reference).toBe("PV-BOUTIQUE-V3-01");
    expect(decision?.reserves.map((r) => r.text).at(-1)).toBe("Revoir l'aide en ligne");
    expect(decision?.comment).toBe("Mise en production après correction.");

    // 6.5-d : l'onglet du PV s'ouvre.
    const pv = app.get(".pv");
    const bar = pv.get(".page-bar");
    expect(bar.get(".page-bar__crumb").text()).toBe("Validation de Boutique v3");
    expect(bar.get(".page-bar__title").text()).toBe("PV-BOUTIQUE-V3-01");
    expect(bar.get(".page-bar__name").attributes("title")).toBe("PV-BOUTIQUE-V3-01.pdf");
    expect(bar.get(".state-tag").text()).toBe("Avec réserves");
    expect(bar.text()).toContain("en attente de signature");
    expect(pv.get(".pv__page").text()).toContain("AVEC RÉSERVES");
    const choose = async (label: string): Promise<void> => {
      await bar.get(".page-bar__more").trigger("click");
      await flushPromises();
      await click(app, '.pv [role="menuitem"]', label);
    };
    await choose("Enregistrer sous");
    expect(core.decisions.saved).toBe("pv/PV-BOUTIQUE-V3-01.pdf");
    await choose("Ouvrir dans le lecteur PDF");
    expect(core.decisions.opened).toBe("pv/PV-BOUTIQUE-V3-01.pdf");
    // La marche à suivre et l'action principale valent tant que le PV n'est pas signé.
    expect(pv.get("aside").text()).toContain("Rattachez le PV signé à la validation.");
    expect(pv.findAll(".button--primary").map((b) => b.text())).toEqual(["Rattacher le PV signé…"]);
    await click(app, ".pv .button--primary", "Rattacher le PV signé");
    expect(bar.text()).toContain("signé, rattaché le 07/11");
    expect(pv.find("aside").exists()).toBe(false);
    expect(pv.find(".button--primary").exists()).toBe(false);
    await click(app, ".pv .page-bar button", "Ouvrir le PV signé");
    expect(core.decisions.opened).toBe("pv/PV-BOUTIQUE-V3-01-signe.pdf");

    // 6.5-e : la validation passe « avec réserves », les réserves suivent leurs anomalies.
    await openValidation(app);
    const val = app.get(".val");
    expect(val.get(".page-bar .state-tag").text()).toBe("avec réserves");
    expect(val.text()).toContain("PV de recette signé");
    expect(val.text()).toContain("Réserves 5");
    expect(val.text()).toContain("En correction");
    // Décidée, elle peut l'être de nouveau : la commande est sous « ⋯ ».
    expect(val.findAll(".button--primary").map((b) => b.text())).toEqual(["+ Campagne"]);
    await val.get(".page-bar__more").trigger("click");
    await flushPromises();
    await click(app, '.val [role="menuitem"]', "Prononcer la décision…");
    expect(document.querySelector("#decision-dialog")).not.toBeNull();
  });

  it("6.5-c : tous les critères atteints, « Validée » est proposée", async () => {
    const { app } = await open((c) => {
      c.decisions.models[BOUTIQUE_TESTS] = {
        criteria: [{ kind: "blocking", threshold: 0 }],
        environment: null,
      };
    });
    await openValidation(app);
    expect(app.get(".exit").text()).not.toContain("n'est pas possible");
    await click(app, ".page-bar button", "Prononcer la décision");
    const validated = document.querySelector<HTMLInputElement>(
      '#decision-dialog input[value="validated"]',
    );
    expect(validated?.disabled).toBe(false);
    expect(validated?.checked).toBe(true);
  });

  it("résumé de l'encadré sans exécution", () => {
    expect(
      exitSummary({
        version: "v",
        environment: "Local",
        environments: [],
        execution: null,
        results: [],
        adjusted: false,
        model: [],
        allowed: [],
        proposed: [],
        decisions: [],
        reserves: [],
        problems: [],
      }),
    ).toBe("aucune exécution terminée · 0 sur 0 atteints");
  });
});
