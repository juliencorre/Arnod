/**
 * V7 lot C1 : validations, campagnes, exécutions, compte rendu et plans de test
 * (docs/plan-v7.md, CP1 à CP3 ; écrans 6.3-0 à 6.3-f et 4.9-c), sur le faux cœur. Les règles
 * sont testées côté Rust (`core/src/recette/campaigns_tests.rs`).
 */
import { clearMocks } from "@tauri-apps/api/mocks";
import { flushPromises } from "@vue/test-utils";
import { afterEach, describe, expect, it } from "vitest";

import {
  evolutionLabel,
  planRows,
  planSummary,
  resultLabel,
  stampLabel,
  togglePlanRow,
} from "@/lib/campaigns";
import { useCampaignsStore } from "@/stores/campaigns";
import type { TreeNode } from "@/types/ipc";

import type { FakeCore } from "../fakeCore";
import { boutiqueCampaigns } from "../fakeCampaigns";
import { boutique } from "../fakeRecette";
import { boutiqueRequirements, boutiqueRequirementTests } from "../fakeRequirements";
import { BOUTIQUE_TESTS } from "../fixtures";
import { type AppWrapper } from "../mountApp";
import { openProject } from "../workbench/helpers";

let wrapper: AppWrapper | undefined;

afterEach(() => {
  wrapper?.unmount();
  wrapper = undefined;
  clearMocks();
  document.body.innerHTML = "";
});

const RECETTE = "Recette fonctionnelle";

async function withCampaigns(
  seed = true,
  extra?: (core: FakeCore) => void,
): Promise<{ app: AppWrapper; core: FakeCore }> {
  const opened = await openProject((c) => {
    c.recette.products[BOUTIQUE_TESTS] = [boutique()];
    boutiqueRequirements(c.requirements, BOUTIQUE_TESTS);
    boutiqueRequirementTests(c.workbench);
    c.workbench.folderTags.set("commandes/Créer une commande", ["smoke"]);
    c.workbench.envs.push({
      name: RECETTE,
      color: "orange",
      protected: false,
      variables: [{ name: "baseUrl", value: "https://recette.boutique.dev" }],
      locals: [],
    });
    c.workbench.active = RECETTE;
    if (seed) boutiqueCampaigns(c.campaigns, c.workbench, c.recette, BOUTIQUE_TESTS);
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

function dialog(): HTMLElement {
  const d = document.querySelector<HTMLElement>("#campaign-dialog");
  if (!d) throw new Error("fenêtre absente");
  return d;
}

async function press(label: string): Promise<void> {
  const button = [...document.querySelectorAll<HTMLButtonElement>("dialog[open] button")].find(
    (b) => b.textContent.trim().startsWith(label),
  );
  if (!button) throw new Error(`bouton « ${label} » introuvable`);
  button.click();
  await flushPromises();
}

async function openCampaign(app: AppWrapper, name: string): Promise<void> {
  await click(app, ".camps__row--campaign", name);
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
    expect(tab.text()).toContain("commandes v2.4.0 · paiements v1.3.0");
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

describe("« Nouvelle campagne… » de l'accueil du projet (PA2)", () => {
  it("s'ouvre dans la validation de la version en cours ; sans validation, la crée d'abord", async () => {
    const { core } = await withCampaigns();
    const store = useCampaignsStore();
    await store.startCampaign(BOUTIQUE_TESTS);
    const known = store.lists[BOUTIQUE_TESTS]?.validations ?? [];
    const current = known.find((v) => v.state === "inProgress") ?? known.at(-1);
    expect(store.dialog).toMatchObject({ kind: "newCampaign", version: current?.version });

    core.campaigns.projects = {};
    store.dialog = null;
    await store.load(BOUTIQUE_TESTS);
    await store.startCampaign(BOUTIQUE_TESTS);
    expect(store.dialog).toMatchObject({ kind: "newValidation", version: null });
  });
});

describe("campagnes (6.3-b, 4.9-c, 6.3-c, CP2, CP3)", () => {
  it("une campagne par étiquettes prend les tests étiquetés ; « Créer et lancer » la joue", async () => {
    const { app, core } = await withCampaigns();
    await click(app, ".camps__row--validation", "Boutique v3");
    await click(app, ".val button", "+ Campagne");
    const d = dialog();
    const name = d.querySelector<HTMLInputElement>("input[placeholder='Smoke']");
    if (!name) throw new Error("nom absent");
    name.value = "Étiquetée";
    name.dispatchEvent(new Event("input"));
    const radio = [...d.querySelectorAll<HTMLInputElement>("input[type='radio']")].find(
      (r) => r.value === "tags",
    );
    radio?.click();
    await flushPromises();
    const tags = d.querySelector<HTMLInputElement>("input[aria-label='Étiquettes']");
    if (!tags) throw new Error("étiquettes absentes");
    expect(tags.placeholder).toContain("#smoke");
    tags.value = "#smoke";
    tags.dispatchEvent(new Event("input"));
    await flushPromises();
    await press(`Créer et lancer sur ${RECETTE}`);
    const created = core.calls.find((c) => c.cmd === "recette_campaign_create");
    expect(created?.args.campaign).toEqual({
      name: "Étiquetée",
      source: { kind: "tags", tags: ["smoke"] },
    });
    expect(core.calls.some((c) => c.cmd === "recette_campaign_launch")).toBe(true);
    const tab = app.get(".camp");
    expect(tab.text()).toContain("Campagne Étiquetée");
    expect(tab.text()).toContain("par étiquettes #smoke");
    expect(tab.text()).toContain("1 exécution sur Recette fonctionnelle");
    expect(tab.text()).toContain("Exécution 1");
  });

  it("exécutions et évolution : changés d'abord, stables repliés ; relancer ajoute E4", async () => {
    const { app, core } = await withCampaigns();
    await openCampaign(app, "Complète");
    const tab = app.get(".camp");
    expect(tab.text()).toContain("3 exécutions sur Recette fonctionnelle");
    const evolutions = tab.findAll(".camp__table tbody tr").map((r) => r.text());
    expect(
      evolutions.some((t) => t.includes("Créer une commande") && t.includes("Toujours en échec")),
    ).toBe(true);
    expect(evolutions.some((t) => t.includes("Refusé") && t.includes("Régression à E3"))).toBe(
      true,
    );
    expect(
      evolutions.some((t) => t.includes("Paiement en 3 fois") && t.includes("Corrigé à E3")),
    ).toBe(true);
    expect(evolutions.some((t) => t.includes("Stable"))).toBe(false);
    await click(app, ".camp__link", "+ ");
    expect(app.get(".camp").text()).toContain("Stable");
    // Relancer : l'exécution 4 rejoint la liste.
    await click(app, ".camp__head button", "▶ Lancer sur Recette fonctionnelle");
    expect(core.calls.find((c) => c.cmd === "recette_campaign_launch")?.args).toMatchObject({
      version: "boutique-v3",
      id: "complete",
      environment: RECETTE,
    });
    expect(app.get(".camp").text()).toContain("4 exécutions sur Recette fonctionnelle");
  });

  it("un run en cours se suit dans l'onglet, comparé à l'exécution précédente (6.3-f)", async () => {
    const { app } = await withCampaigns(true, (c) => {
      c.campaigns.hold = 2;
    });
    await openCampaign(app, "Complète");
    await click(app, ".camp__head button", "▶ Lancer sur Recette fonctionnelle");
    const live = app.get(".camp__live");
    expect(live.text()).toContain("exécution E4, numéro définitif à l'envoi");
    expect(live.text()).toMatch(/2 \/ \d+/);
    expect(live.findAll("th[scope='col']").map((th) => th.text())).toEqual([
      "Test",
      "Métier",
      "E3",
      "E4",
      "Évolution",
    ]);
    expect(live.text()).toContain("en cours…");
    expect(live.text()).toContain("Arrêter");
  });

  it("exclure un test d'un environnement par « Modifier »", async () => {
    const { app, core } = await withCampaigns();
    await openCampaign(app, "Complète");
    await click(app, ".camp__link", "Modifier");
    const box = app.get(".camp__edit");
    const first = box.find("input[type='checkbox']");
    await first.setValue(false);
    await flushPromises();
    const edit = core.calls.find((c) => c.cmd === "recette_campaign_edit");
    expect(edit?.args.edit).toMatchObject({ excluded: { environment: RECETTE } });
    expect((edit?.args.edit as { excluded: { tests: string[] } }).excluded.tests).toHaveLength(1);
  });

  it("clôturer empêche de lancer ; rouvrir le permet", async () => {
    const { app } = await withCampaigns();
    await openCampaign(app, "Complète");
    await click(app, ".camp__head button", "Clôturer");
    const launch = app.findAll(".camp__head button").find((b) => b.text().startsWith("▶ Lancer"));
    expect(launch?.attributes("disabled")).toBeDefined();
    expect(app.get(".camp__state").text()).toBe("clôturée");
    await click(app, ".camp__head button", "Rouvrir");
    expect(app.get(".camp__state").text()).toBe("en cours");
  });

  it("supprimer une campagne se rattrape par « Annuler »", async () => {
    const { app, core } = await withCampaigns();
    await openCampaign(app, "Smoke");
    await click(app, ".camp__head button", "Supprimer");
    await press("Supprimer");
    expect(
      core.campaigns.projects[BOUTIQUE_TESTS]?.validations
        .get("boutique-v3")
        ?.campaigns.has("smoke"),
    ).toBe(false);
    await click(app, ".toast button", "Annuler");
    expect(
      core.campaigns.projects[BOUTIQUE_TESTS]?.validations
        .get("boutique-v3")
        ?.campaigns.has("smoke"),
    ).toBe(true);
  });
});

describe("compte rendu (6.3-d)", () => {
  it("généré depuis les exécutions : verdict, échecs, corrigés, conclusion, export", async () => {
    const { app, core } = await withCampaigns();
    await openCampaign(app, "Complète");
    await click(app, ".camp__head button", "Compte rendu");
    const report = app.get(".camp__report");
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
    await click(app, ".camp__actions button", "Exporter en Markdown");
    expect(core.campaigns.exported).toBe("compte-rendu-v3-complete-Recette fonctionnelle.md");
    await click(app, ".camp__actions button", "← Campagne");
    expect(app.find(".camp__report").exists()).toBe(false);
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

  it("créer un plan en cochant un dossier entier, puis l'utiliser pour une campagne", async () => {
    const { app, core } = await withCampaigns();
    const store = useCampaignsStore();
    await store.openPlan(BOUTIQUE_TESTS, null);
    await flushPromises();
    const plan = app.get(".plan");
    await plan.get("input.plan__name").setValue("Paiements");
    const folder = plan
      .findAll(".plan__row")
      .find((r) => r.find(".plan__folder").exists() && r.text().startsWith("paiements"));
    await folder?.get("input").setValue(true);
    await flushPromises();
    expect(app.get(".plan").text()).toContain("1 dossier entier");
    await click(app, ".plan__head button", "Créer le plan");
    expect(core.campaigns.projects[BOUTIQUE_TESTS]?.plans.get("paiements")).toMatchObject({
      name: "Paiements",
      folders: ["paiements"],
      tests: [],
    });
    await click(app, ".plan__head button", "Utiliser pour une campagne");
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
