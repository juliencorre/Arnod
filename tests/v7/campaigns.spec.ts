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
  liveRows,
  planRows,
  planSummary,
  resultLabel,
  stampLabel,
  togglePlanRow,
} from "@/lib/campaigns";
import { useCampaignsStore } from "@/stores/campaigns";
import type { EvolutionRow, RunItemStatus, RunTest, TestOutcome, TreeNode } from "@/types/ipc";

import type { FakeCore } from "../fakeCore";
import { boutiqueCampaigns } from "../fakeCampaigns";
import { boutique } from "../fakeRecette";
import { boutiqueRequirements, boutiqueRequirementTests } from "../fakeRequirements";
import { BOUTIQUE_TESTS } from "../fixtures";
import { testView } from "../fakeWorkbench";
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

/** Commande du « ⋯ » de la page. */
async function choose(app: AppWrapper, label: string): Promise<void> {
  await app.get(".page-bar__more").trigger("click");
  await flushPromises();
  await click(app, '.page-bar [role="menuitem"]', label);
}

/** Le seul bouton plein de la barre. */
function mainAction(app: AppWrapper) {
  const filled = app.findAll(".page .button--primary");
  expect(filled).toHaveLength(1);
  return filled[0]?.text();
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
    expect(tab.findAll(".camp__executions strong").map((e) => e.text())).toEqual(["Exécution 1"]);
  });

  it("exécutions et évolution : changés d'abord, stables repliés ; relancer ajoute E4", async () => {
    const { app, core } = await withCampaigns();
    await openCampaign(app, "Complète");
    const tab = app.get(".camp");
    expect(tab.text()).toContain("Exécutions 3");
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
    await click(app, ".camp__stable button", "+ ");
    expect(app.get(".camp").text()).toContain("Stable");
    // Relancer : l'exécution 4 rejoint la liste.
    expect(mainAction(app)).toBe("▶ Lancer sur Recette fonctionnelle");
    await click(app, ".page-bar button", "▶ Lancer sur Recette fonctionnelle");
    expect(core.calls.find((c) => c.cmd === "recette_campaign_launch")?.args).toMatchObject({
      version: "boutique-v3",
      id: "complete",
      environment: RECETTE,
    });
    expect(app.get(".camp").text()).toContain("Exécutions 4");
  });

  it("l'environnement montré se choisit d'un clic, avec son dernier résultat", async () => {
    const { app } = await withCampaigns();
    await openCampaign(app, "Complète");
    const choice = app.get('[role="radiogroup"][aria-label="Résultats par environnement"]');
    expect(choice.text()).toMatch(/Local\s\d+\/\d+/);
    expect(choice.get<HTMLInputElement>("input:checked").element.value).toBe(RECETTE);
    await choice.get('input[value="Local"]').setValue(true);
    await flushPromises();
    expect(app.get(".camp__executions").text()).toContain("5/5");
    expect(app.findAll(".camp__executions li")).toHaveLength(1);
  });

  it("un projet à un seul environnement n'en fait pas un choix", async () => {
    const { app } = await withCampaigns(true, (c) => {
      c.workbench.envs = c.workbench.envs.filter((env) => env.name === RECETTE);
    });
    await openCampaign(app, "Complète");
    expect(app.find('[role="radiogroup"]').exists()).toBe(false);
    expect(mainAction(app)).toBe("▶ Lancer sur Recette fonctionnelle");
    expect(app.findAll(".camp__executions li")).toHaveLength(3);
  });

  it("un run en cours se suit dans la page, comparé à l'exécution précédente (6.3-f)", async () => {
    const { app } = await withCampaigns(true, (c) => {
      c.campaigns.hold = 2;
    });
    await openCampaign(app, "Complète");
    await click(app, ".page-bar button", "▶ Lancer sur Recette fonctionnelle");
    const bar = app.get(".page-bar");
    expect(bar.get("h2").text()).toBe("Exécution 4");
    expect(bar.text()).toMatch(/◐ En cours · 2\/\d+/);
    expect(bar.text()).toContain("Arrêter");
    expect(bar.text()).not.toContain("Lancer");
    const live = app.get(".live");
    expect(live.findAll("th[scope='col']").map((th) => th.text())).toEqual([
      "Test",
      "Métier",
      "E3",
      "E4",
      "Évolution",
    ]);
    expect(live.text()).toContain("en cours…");
  });

  it("un test arrêté sur une étape manuelle passe devant, « Répondre » est le bouton plein (4.6-c)", async () => {
    const { app } = await withCampaigns(true, (core) => {
      core.campaigns.hold = 4;
      const path = "commandes/Créer une commande";
      const { flow } = testView(core.workbench, path);
      flow.steps.push({
        id: "m",
        name: "Vérifier le SMS",
        kind: "manual",
        action: "Ouvrir le SMS.",
        expected: "Il cite la commande.",
      });
      core.workbench.flows.set(path, flow);
    });
    await openCampaign(app, "Complète");
    await click(app, ".page-bar button", "▶ Lancer sur Recette fonctionnelle");
    expect(app.get(".page-bar").text()).toContain("1 en attente d'intervention");
    const rows = app.findAll(".live tbody tr");
    expect(rows[0]?.text()).toContain("Créer une commande");
    expect(rows[0]?.text()).toContain("étape 2 · Vérifier le SMS");
    // « Arrêter », dans la barre, reste en contour.
    expect(mainAction(app)).toBe("Répondre");
    await click(app, ".live button", "Répondre");
    expect(document.querySelector("dialog[open]")?.textContent).toContain("Ouvrir le SMS.");
  });

  it("exclure un test d'un environnement par « Modifier »", async () => {
    const { app, core } = await withCampaigns();
    await openCampaign(app, "Complète");
    await click(app, ".camp__modify", "Modifier");
    const box = app.get(".camp__edit");
    const first = box.find("input[type='checkbox']");
    await first.setValue(false);
    await flushPromises();
    const edit = core.calls.find((c) => c.cmd === "recette_campaign_edit");
    expect(edit?.args.edit).toMatchObject({ excluded: { environment: RECETTE } });
    expect((edit?.args.edit as { excluded: { tests: string[] } }).excluded.tests).toHaveLength(1);
  });

  it("clôturée, une campagne ne se lance plus : son compte rendu passe devant ; rouvrir le permet", async () => {
    const { app } = await withCampaigns();
    await openCampaign(app, "Complète");
    await choose(app, "Clôturer");
    expect(app.get(".page-bar .state-tag").text()).toBe("clôturée");
    expect(mainAction(app)).toBe("Compte rendu");
    await choose(app, "Rouvrir");
    expect(app.get(".page-bar .state-tag").text()).toBe("en cours");
    expect(mainAction(app)).toBe("▶ Lancer sur Recette fonctionnelle");
    // Jamais lancée, elle n'a pas de compte rendu.
    await openCampaign(app, "Smoke");
    await choose(app, "Clôturer");
    expect(mainAction(app)).toBe("Rouvrir");
  });

  it("supprimer une campagne se rattrape par « Annuler »", async () => {
    const { app, core } = await withCampaigns();
    await openCampaign(app, "Smoke");
    await choose(app, "Supprimer");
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
    expect(app.get(".page-bar h2").text()).toBe("Campagne Complète");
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

  it("exécution en cours : chaque test dit ce qui change depuis la précédente (6.3-f)", () => {
    const test = (name: string, excluded: string[] = []) => ({
      path: name,
      name,
      version: null,
      excluded,
    });
    const row = (path: string, ...results: (TestOutcome | null)[]): EvolutionRow => ({
      path,
      name: path,
      version: null,
      results,
      evolution: { kind: "stable" },
    });
    const played = (name: string, status: RunItemStatus): RunTest => ({
      path: name,
      name,
      status,
      steps: 1,
      passed: status === "passed" ? 1 : 0,
      failedStep: null,
    });
    const names = ["Panier", "Paiement", "Retour", "Facture", "Stock", "Compte"];
    const rows = liveRows(
      {
        tests: [...names.map((name) => test(name)), test("Remise", ["Recette"])],
        rows: [row("Panier", "failed"), row("Paiement", "passed"), row("Retour", "failed")],
      },
      {
        items: [],
        tests: [
          played("Panier", "passed"),
          played("Paiement", "failed"),
          played("Retour", "error"),
          played("Facture", "failed"),
          played("Stock", "running"),
        ],
      },
      "Recette",
    );
    // Un test exclu de cet environnement n'y est pas ; un test pas encore joué n'a rien à dire.
    expect(rows.map((r) => [r.name, r.now, r.evolution])).toEqual([
      ["Panier", "passed", "Corrigé"],
      ["Paiement", "failed", "Régression"],
      ["Retour", "failed", "Toujours en échec"],
      ["Facture", "failed", "En échec"],
      ["Stock", "running", "en cours…"],
      ["Compte", "pending", ""],
    ]);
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
