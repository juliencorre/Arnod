/**
 * V7 lot C1 : validations, compte rendu d'une campagne et plans de test (docs/plan-v7.md, CP1 à CP3 ;
 * écrans 6.3-0, 6.3-a, 6.3-d, 6.3-e), sur le faux cœur. Les règles sont testées côté Rust
 * (`core/src/recette/campaigns_tests.rs`) ; « Nouvelle campagne » dans `new-campaign.spec.ts`, la page
 * d'une campagne dans `campaign-page.spec.ts`.
 */
import { clearMocks } from "@tauri-apps/api/mocks";
import { flushPromises, mount } from "@vue/test-utils";
import { createPinia } from "pinia";
import { afterEach, describe, expect, it } from "vitest";

import CampaignReportSheet from "@/components/campaigns/CampaignReport.vue";
import {
  evolutionLabel,
  planRows,
  planSummary,
  resultLabel,
  stampLabel,
  togglePlanRow,
} from "@/lib/campaigns";
import { useCampaignsStore } from "@/stores/campaigns";
import type { CampaignReport, TreeNode } from "@/types/ipc";

import type { FakeCore } from "../fakeCore";
import { BOUTIQUE_TESTS } from "../fixtures";
import { type AppWrapper } from "../mountApp";
import {
  choose,
  click,
  mainAction,
  openCampaign,
  openRecette,
  press,
  RECETTE,
} from "./campaignApp";

let wrapper: AppWrapper | undefined;

afterEach(() => {
  wrapper?.unmount();
  wrapper = undefined;
  clearMocks();
  document.body.innerHTML = "";
});

async function withCampaigns(
  seed = true,
  extra?: (core: FakeCore) => void,
): Promise<{ app: AppWrapper; core: FakeCore }> {
  const opened = await openRecette(seed, extra);
  wrapper = opened.app;
  return opened;
}

function dialog(): HTMLElement {
  const d = document.querySelector<HTMLElement>("#campaign-dialog");
  if (!d) throw new Error("fenêtre absente");
  return d;
}

describe("validation d'une version métier (6.3-a, CP1)", () => {
  it("la section « Campagnes » liste la validation, ses campagnes et les plans", async () => {
    const { app } = await withCampaigns();
    const section = app.get('section[aria-label="Campagnes de boutique-tests"]');
    expect(section.text()).toContain("Boutique v3");
    expect(section.text()).toContain("Complète");
    expect(section.text()).toContain("Smoke");
    expect(section.text()).toContain("Non-régression paiements");
  });

  it("montre campagnes, résultats par environnement et tests réalisés", async () => {
    const { app } = await withCampaigns();
    await click(app, ".camps__row--validation", "Boutique v3");
    const tab = app.get(".val");
    expect(tab.text()).toContain("Validation de Boutique v3");
    expect(tab.findAll(".page__facts .page__chip").map((c) => c.text())).toEqual([
      "v3",
      "commandes v2.4.0",
      "paiements v1.3.0",
    ]);
    expect(tab.text()).toContain("15/11");
    // Complète : jouée trois fois en recette, une fois en local ; Smoke jamais lancée.
    const campaigns = tab.findAll(".val__campaign");
    expect(campaigns[0]?.text()).toContain("en cours");
    expect(campaigns[0]?.text()).toMatch(/exclus? en Local/);
    expect(campaigns[0]?.text()).toMatch(/Recette fonctionnelle\s*\d+\/\d+ · E3/);
    expect(campaigns[1]?.text()).toContain("d'après le plan « Smoke »");
    expect(campaigns[1]?.text()).toContain("jamais lancée");
    // Tests réalisés : ✕ pour « Créer une commande » en recette.
    const row = tab
      .findAll(".val__table tbody tr")
      .find((r) => r.text().includes("Créer une commande"));
    expect(row?.findAll("td").map((td) => td.text())).toEqual(["✓réussi", "✕en échec"]);
  });

  it("« Nouvelle validation » montre ce qu'elle couvrira, puis la crée (6.3-0)", async () => {
    const { app, core } = await withCampaigns(false);
    const store = useCampaignsStore();
    store.dialog = { kind: "newValidation", projectId: BOUTIQUE_TESTS, version: null };
    await flushPromises();
    const d = dialog();
    expect(d.textContent).toContain("Une validation porte sur un produit");
    // La version en cours est proposée : v3.
    expect(d.textContent).toContain("Ce que couvrira la validation");
    expect(d.textContent).toMatch(/exigences? en vigueur en v3/);
    expect(d.textContent).toContain("Contrats : commandes v2.4.0 · paiements v1.3.0");
    expect(d.textContent).toContain("Sera nommée Boutique v3");
    await press("Créer la validation");
    expect(core.campaigns.projects[BOUTIQUE_TESTS]?.validations.has("boutique-v3")).toBe(true);
    expect(app.find(".val").text()).toContain("Validation de Boutique v3");
    // Une seconde validation de la même version est refusée.
    store.dialog = { kind: "newValidation", projectId: BOUTIQUE_TESTS, version: "boutique-v3" };
    await flushPromises();
    expect(dialog().textContent).toContain("a déjà sa validation");
  });
});

describe("compte rendu (6.3-d)", () => {
  it("généré depuis les exécutions : verdict, échecs, corrigés, conclusion, export", async () => {
    const { app, core } = await withCampaigns();
    await openCampaign(app, "Complète");
    await choose(app, "Compte rendu");
    expect(app.get(".page-bar").text()).toContain("Validée avec réserves");
    const report = app.get(".report");
    expect(report.text()).toContain("Boutique v3 · Complète — Recette fonctionnelle");
    expect(report.text()).toContain("Validée avec réserves");
    expect(report.text()).toContain("du 04/11 au 06/11");
    expect(report.text()).toContain("E1 (toujours)");
    expect(report.text()).toContain("E3 (régression)");
    expect(report.text()).toContain("✓ Paiement en 3 fois (E3)");
    const text = report.get("textarea");
    await text.setValue("Passage en pré-production possible.");
    await text.trigger("blur");
    await flushPromises();
    expect(
      core.campaigns.projects[BOUTIQUE_TESTS]?.validations
        .get("boutique-v3")
        ?.campaigns.get("complete")?.conclusions[RECETTE],
    ).toBe("Passage en pré-production possible.");
    expect(mainAction(app)).toBe("Exporter en Markdown");
    await click(app, ".page-bar button", "Exporter en Markdown");
    expect(core.campaigns.exported).toBe("compte-rendu-v3-complete-Recette fonctionnelle.md");
    await click(app, ".page-bar__crumb", "Campagne Complète");
    expect(app.find(".report").exists()).toBe(false);
    expect(app.get<HTMLInputElement>('[aria-label="Nom de la campagne"]').element.value).toBe(
      "Complète",
    );
  });

  it("chaque nombre s'accorde avec ce qu'il compte", () => {
    const figures = (over: Partial<CampaignReport>): string[] => {
      const report: CampaignReport = {
        version: "boutique-v3",
        campaignId: "smoke",
        campaign: "Smoke",
        productName: "Boutique",
        versionNumber: "v3",
        environment: RECETTE,
        contracts: ["commandes v2.4.0"],
        tests: 1,
        passed: 1,
        remaining: [],
        fixed: [{ path: "commandes/Payer", name: "Payer", since: 1 }],
        executions: 1,
        from: null,
        to: null,
        verdict: "validated",
        conclusion: "",
        results: [],
        generated: "2026-11-06T10:05",
        ...over,
      };
      const sheet = mount(CampaignReportSheet, {
        props: { projectId: BOUTIQUE_TESTS, version: report.version, campaignId: "smoke", report },
        global: { plugins: [createPinia()] },
      });
      const texts = [sheet.get(".report__quiet"), ...sheet.findAll(".report__figures li")];
      return texts.map((node) => node.text().replaceAll(/\s+/g, " "));
    };
    expect(figures({})).toEqual([
      "commandes v2.4.0 · 1 test · 1 exécution",
      "1 test de la campagne",
      "1 réussi à la dernière exécution",
      "0 en échec",
      "1 corrigé pendant la campagne",
    ]);
    expect(figures({ tests: 2, passed: 0, fixed: [], executions: 2 })).toEqual([
      "commandes v2.4.0 · 2 tests · 2 exécutions",
      "2 tests de la campagne",
      "0 réussi à la dernière exécution",
      "0 en échec",
      "0 corrigé pendant la campagne",
    ]);
  });
});

describe("plans de test (6.3-e)", () => {
  it("un plan : dossiers entiers, tests choisis, « Utilisé par »", async () => {
    const { app } = await withCampaigns();
    await app.get('.camps__row--plan[aria-label^="Plan de test Smoke"]').trigger("click");
    await flushPromises();
    const plan = app.get(".plan");
    expect(plan.text()).toContain("2 tests · 2 tests choisis à la main");
    expect(plan.text()).toContain("Utilisé par");
    expect(plan.text()).toContain("Boutique v3 · Smoke");
  });

  it("un plan se renomme dans la barre (F2) et s'enregistre quand il a changé", async () => {
    const { app, core } = await withCampaigns();
    await app.get('.camps__row--plan[aria-label^="Plan de test Smoke"]').trigger("click");
    await flushPromises();
    expect(mainAction(app)).toBe("Utiliser pour une campagne");
    await app.get(".plan").trigger("keydown", { key: "F2" });
    await flushPromises();
    const title = app.get<HTMLInputElement>('.plan [aria-label="Nom du plan de test"]');
    expect(document.activeElement).toBe(title.element);
    await title.setValue("Smoke élargi");
    await title.trigger("keydown", { key: "Enter" });
    await title.trigger("blur");
    expect(mainAction(app)).toBe("Enregistrer");
    await click(app, ".page-bar button", "Enregistrer");
    expect(core.campaigns.projects[BOUTIQUE_TESTS]?.plans.get("smoke")?.name).toBe("Smoke élargi");
    expect(mainAction(app)).toBe("Utiliser pour une campagne");
  });

  it("créer un plan en cochant un dossier entier, puis l'utiliser pour une campagne", async () => {
    const { app, core } = await withCampaigns();
    const store = useCampaignsStore();
    await store.openPlan(BOUTIQUE_TESTS, null);
    await flushPromises();
    const plan = app.get(".plan");
    const name = plan.get<HTMLInputElement>("input.plan__entry");
    expect(document.activeElement).toBe(name.element);
    await name.setValue("Paiements");
    const folder = plan
      .findAll(".plan__row")
      .find((r) => r.find(".plan__folder").exists() && r.text().startsWith("paiements"));
    await folder?.get("input").setValue(true);
    await flushPromises();
    expect(app.get(".plan").text()).toContain("1 dossier entier");
    await click(app, ".page-bar button", "Créer le plan");
    expect(core.campaigns.projects[BOUTIQUE_TESTS]?.plans.get("paiements")).toMatchObject({
      name: "Paiements",
      folders: ["paiements"],
      tests: [],
    });
    await click(app, ".page-bar button", "Utiliser pour une campagne");
    expect(store.dialog).toMatchObject({ kind: "newCampaign", plan: "paiements" });
  });
});

describe("affichage (lib/campaigns)", () => {
  it("libellés", () => {
    expect(stampLabel("2026-11-04T09:12")).toBe("04/11 · 09:12");
    expect(resultLabel({ environment: "Local", passed: 12, total: 12, last: 1 }, false)).toBe(
      "12/12",
    );
    expect(resultLabel({ environment: "Local", passed: 0, total: 6, last: null })).toBe("—");
    expect(evolutionLabel({ kind: "fixed", since: 3 })).toBe("Corrigé à E3");
    expect(evolutionLabel({ kind: "regressed", since: 2 })).toBe("Régression à E2");
  });

  it("sélection d'un plan : dossier entier, en partie, test verrouillé", () => {
    const test = (path: string): TreeNode => ({
      kind: "folder",
      name: path.split("/").at(-1) ?? path,
      path,
      children: [],
      requestCount: 1,
      test: true,
      tags: [],
      template: null,
      steps: 1,
      flowSteps: [],
    });
    const nodes: TreeNode[] = [
      {
        kind: "folder",
        name: "commandes",
        path: "commandes",
        children: [test("commandes/A"), test("commandes/B")],
        requestCount: 2,
        test: false,
        tags: [],
        template: null,
        steps: 0,
        flowSteps: [],
      },
    ];
    let plan = { folders: [] as string[], tests: ["commandes/A"] };
    let rows = planRows(nodes, plan);
    expect(rows.map((r) => [r.path, r.state])).toEqual([
      ["commandes", "some"],
      ["commandes/A", "on"],
      ["commandes/B", "off"],
    ]);
    plan = togglePlanRow(plan, rows[0] ?? fail());
    rows = planRows(nodes, plan);
    expect(plan).toEqual({ folders: ["commandes"], tests: [] });
    expect(rows.every((r) => r.state === "all" || (r.state === "on" && r.locked))).toBe(true);
    expect(planSummary(2, plan)).toBe("2 tests · 1 dossier entier");
  });
});

function fail(): never {
  throw new Error("ligne absente");
}
