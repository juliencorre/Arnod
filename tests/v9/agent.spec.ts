/**
 * V9 lot A : agent (docs/plan-v9.md, AG1 à AG4, R1 à R3 ; écrans 4.10-a à 4.10-e), sur le faux
 * cœur. L'appel de l'API, la lecture des réponses et l'écriture des tests sont testés côté Rust
 * (`core/src/agent/tests.rs`).
 */
import { clearMocks } from "@tauri-apps/api/mocks";
import { flushPromises } from "@vue/test-utils";
import { afterEach, describe, expect, it } from "vitest";

import { createLabel, sentSummary, stepSummary } from "@/lib/agent";
import { useNetworkStore } from "@/stores/network";
import { useWorkbenchStore } from "@/stores/workbench";

import { barAction } from "../contracts/helpers";
import type { FakeCore } from "../fakeCore";
import { PETSTORE_SOURCE } from "../fakeContracts";
import { boutique } from "../fakeRecette";
import { boutiqueRequirements, boutiqueRequirementTests } from "../fakeRequirements";
import { BOUTIQUE_TESTS } from "../fixtures";
import type { AppWrapper } from "../mountApp";
import { openProject } from "../workbench/helpers";

let wrapper: AppWrapper | undefined;

afterEach(() => {
  wrapper?.unmount();
  wrapper = undefined;
  clearMocks();
  document.body.innerHTML = "";
});

const op = (method: string, path: string, summary: string) => ({
  key: `${method} ${path}`,
  method,
  path,
  summary,
  tag: null,
});

async function open(
  seed: (c: FakeCore) => void = () => undefined,
): Promise<{ app: AppWrapper; core: FakeCore }> {
  const opened = await openProject((c) => {
    c.agent.key = "sk-ant-api03-essai-a1b2";
    c.contracts.files.set("contracts/commandes.yaml", {
      name: "API Commandes",
      version: "2.5.0",
      source: PETSTORE_SOURCE,
      operations: [
        op("POST", "/orders", "Créer une commande"),
        op("GET", "/orders/{id}", "Lire une commande"),
        op("POST", "/orders/{id}/cancel", "Annuler une commande"),
      ],
    });
    c.recette.products[BOUTIQUE_TESTS] = [boutique()];
    boutiqueRequirements(c.requirements, BOUTIQUE_TESTS);
    boutiqueRequirementTests(c.workbench);
    seed(c);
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

function dialog(app: AppWrapper) {
  const d = app.findAll("dialog[open]").find((x) => x.text().includes("Générer des tests"));
  if (!d) throw new Error("fenêtre « Générer » introuvable");
  return d;
}

describe("libellés de l'agent", () => {
  it("ce qui part, créer, résumé d'une étape", () => {
    expect(sentSummary(3)).toBe(
      "Les 3 opérations cochées du contrat et les noms des variables de l'environnement. Jamais un secret ni une réponse enregistrée.",
    );
    expect(sentSummary(1)).toMatch(/^L'opération cochée du contrat/);
    expect(createLabel(1)).toBe("Créer 1 test");
    expect(createLabel(3)).toBe("Créer 3 tests");
    expect(stepSummary(3, ["order.id"])).toBe("3 assertions · extrait order.id");
    expect(stepSummary(1, [])).toBe("1 assertion");
  });
});

describe("générer des tests depuis un contrat (AG1, 4.10-a, 4.10-b)", () => {
  it("opérations cochées, propositions, « Créer 3 tests » puis « Annuler »", async () => {
    const { app, core } = await open();
    await click(app, ".contract-row__main", "API Commandes");
    await barAction(app, "Générer des tests…");
    const d = dialog(app);
    expect(d.findAll(".gen__op input:checked")).toHaveLength(3);
    // R1 : la fenêtre dit ce qui part.
    expect(d.find(".gen__sent").text()).toContain("Les 3 opérations cochées du contrat");
    expect(d.text()).toContain("Claude Opus 5.5 · clé du poste");
    await d.findAll(".gen__op input")[2]?.setValue(false);
    expect(d.find(".gen__sent").text()).toContain("Les 2 opérations cochées");
    await d
      .findAll("button")
      .find((b) => b.text() === "Générer")
      ?.trigger("click");
    await flushPromises();
    expect(core.calls.find((c) => c.cmd === "agent_generate_contract")?.args).toMatchObject({
      contract: "contracts/commandes.yaml",
      operations: ["POST /orders", "GET /orders/{id}"],
    });
    // 4.10-b : l'onglet des propositions.
    const tab = app.get(".agt");
    expect(tab.get(".page-bar__crumbs").text()).toBe("API Commandes ›");
    expect(tab.get(".page-bar__title").text()).toBe("Propositions de l'agent");
    expect(tab.get(".page-bar").text()).toContain(
      "4 tests · 2 opérations · rangés dans « Commandes »",
    );
    await tab.get('[aria-label="Aide sur les propositions de l\'agent"]').trigger("click");
    expect(tab.text()).toContain("Rien n'est écrit avant « Créer »");
    const rows = tab.findAll(".agt__row");
    expect(rows).toHaveLength(4);
    expect(rows[0]?.text()).toContain("POST /orders → GET /orders/{id}");
    expect(rows[0]?.text()).toContain("status = 201 · body.id existe");
    // Aperçu de la première proposition.
    expect(tab.text()).toContain("1 · Créer");
    expect(tab.text()).toContain("3 assertions · extrait order.id");
    await rows[3]?.get("input").setValue(false);
    const create = tab.findAll("button").find((b) => b.text() === "Créer 3 tests");
    expect(create?.classes()).toContain("button--primary");
    await create?.trigger("click");
    await flushPromises();
    expect(core.calls.find((c) => c.cmd === "agent_create")?.args).toMatchObject({
      chosen: ["P1", "P2", "P3"],
    });
    const wb = core.workbench;
    expect(wb.folders.has("Commandes/Créer une commande valide")).toBe(true);
    expect(
      [...wb.requests.keys()].filter((p) => p.startsWith("Commandes/Créer une commande valide/")),
    ).toHaveLength(2);
    const toast = app.findAll(".toast").find((t) => t.text().includes("3 tests créés"));
    expect(toast?.text()).toContain("« Commandes »");
    await toast
      ?.findAll("button")
      .find((b) => b.text() === "Annuler")
      ?.trigger("click");
    await flushPromises();
    expect(wb.folders.has("Commandes")).toBe(false);
    expect([...wb.requests.keys()].some((p) => p.startsWith("Commandes/"))).toBe(false);
  });

  it("sans clé, la fenêtre renvoie aux préférences et « Générer » reste grisé", async () => {
    const { app } = await open((c) => {
      c.agent.key = null;
    });
    await click(app, ".contract-row__main", "API Commandes");
    await barAction(app, "Générer des tests…");
    const d = dialog(app);
    expect(d.text()).toContain("Aucune clé de l'API Anthropic sur ce poste.");
    expect(
      d
        .findAll("button")
        .find((b) => b.text() === "Générer")
        ?.attributes("disabled"),
    ).toBeDefined();
  });

  it("une proposition invalide n'est pas cochée et dit pourquoi (R2)", async () => {
    const { app } = await open((c) => {
      const list = c.agent;
      list.proposals = [
        {
          id: "P1",
          name: "Chemin sans barre",
          intent: "",
          kind: "erreur",
          criterion: "",
          steps: [],
          route: "",
          checks: "",
          problem: "le test n'a pas d'étape",
        },
      ];
    });
    await click(app, ".contract-row__main", "API Commandes");
    await barAction(app, "Générer des tests…");
    await dialog(app)
      .findAll("button")
      .find((b) => b.text() === "Générer")
      ?.trigger("click");
    await flushPromises();
    const row = app.get(".agt__row");
    expect(row.get("input").attributes("disabled")).toBeDefined();
    expect(row.text()).toContain("Non créable : le test n'a pas d'étape");
    expect(app.findAll(".agt button").find((b) => b.text() === "Créer 0 tests")).toBeDefined();
  });
});

describe("générer des tests depuis une exigence (AG2, 4.10-c)", () => {
  it("propositions par critère, créées avec « Couvre » rempli", async () => {
    const { app, core } = await open();
    await click(app, ".reqs__row--all", "Toutes les exigences");
    await app.get('.reqlist [data-item="EX-PAI-012"]').trigger("click");
    await flushPromises();
    await click(app, ".req .page-bar button", "⋯");
    await click(app, "[role='menuitem']", "Générer des tests");
    const tab = app.get(".agt");
    expect(tab.get(".page-bar__crumbs").text()).toBe("EX-PAI-012 ›");
    expect(tab.get(".page-bar__title").text()).toBe("Propositions de l'agent");
    await tab.get('[aria-label="Aide sur les propositions de l\'agent"]').trigger("click");
    expect(tab.text()).toContain("Chaque test créé couvre son critère");
    const groups = tab.findAll(".agt__group");
    expect(groups[0]?.text()).toContain("C1");
    expect(groups[0]?.text()).toContain("2 propositions");
    expect(groups[3]?.text()).toContain("Aucune proposition pour ce critère.");
    await click(app, ".agt button", "Créer 4 tests");
    const folder = [...core.workbench.folderTags.entries()].find(([p]) =>
      p.endsWith("/Refuser une commande de 99,99 €"),
    );
    expect(folder?.[1]).toEqual(["exig:EX-PAI-012#C2"]);
  });
});

describe("analyser un échec du run (AG3, 4.10-d)", () => {
  it("cause probable, preuves, assertion corrigée", async () => {
    const { app, core } = await open((c) => {
      c.workbench.runStatus.set("Clients/creer.yml", "failed");
    });
    await useWorkbenchStore().runFolder(BOUTIQUE_TESTS, "Clients");
    await flushPromises();
    await click(app, ".run__side button", "Analyser avec l'agent");
    expect(core.calls.find((c) => c.cmd === "agent_analyze")?.args).toMatchObject({
      path: "Clients/creer.yml",
    });
    const card = app.get(".ana__card");
    expect(card.text()).toContain("Défaut produit probable");
    expect(card.text()).toContain("confiance haute");
    expect(card.text()).toContain("réussi aux 6 envois précédents");
    expect(card.text()).toContain("Envoyé à Claude");
    await click(app, ".ana__actions button", "C'est le test : attendre 200");
    expect(core.calls.find((c) => c.cmd === "agent_fix_assertion")?.args).toMatchObject({
      path: "Clients/creer.yml",
      assertion: { target: "status", operator: "equals", value: "200" },
    });
    const status = core.workbench.requests
      .get("Clients/creer.yml")
      ?.assertions.find((a) => a.target === "status");
    expect(status?.value).toBe(200);
  });

  it("un échec de l'agent est dit en clair, avec « Réessayer » (R3)", async () => {
    const { app } = await open((c) => {
      c.workbench.runStatus.set("Clients/creer.yml", "failed");
      c.agent.key = null;
    });
    await useWorkbenchStore().runFolder(BOUTIQUE_TESTS, "Clients");
    await flushPromises();
    await click(app, ".run__side button", "Analyser avec l'agent");
    expect(app.get(".ana__error").text()).toContain("Préférences › Agent");
    expect(app.findAll(".ana button").some((b) => b.text() === "Réessayer")).toBe(true);
  });
});

describe("Préférences › Agent (AG4, 4.10-e)", () => {
  it("clé au coffre, modèle et effort, « Vérifier la clé »", async () => {
    const { app, core } = await open((c) => {
      c.agent.key = null;
    });
    await useNetworkStore().openPreferences("agent");
    await flushPromises();
    const section = app.get(".agent");
    expect(section.text()).toContain("Aucune clé sur ce poste.");
    await section.get("input[type=password]").setValue("sk-ant-api03-nouvelle-9z8y");
    await section.get("input[type=password]").trigger("change");
    await flushPromises();
    expect(core.agent.key).toBe("sk-ant-api03-nouvelle-9z8y");
    expect(section.text()).toContain("sk-ant-…9z8y · au coffre du poste");
    expect(section.text()).not.toContain("nouvelle");
    const selects = section.findAll("select");
    await selects[0]?.setValue("claude-sonnet-5-5");
    await flushPromises();
    expect(core.agent.prefs.model).toBe("claude-sonnet-5-5");
    await selects[1]?.setValue("medium");
    await flushPromises();
    expect(core.agent.prefs).toEqual({ model: "claude-sonnet-5-5", effort: "medium" });
    await click(app, ".agent button", "Vérifier la clé");
    expect(section.text()).toContain("✓ Clé valide");
    await section.get("input[type=password]").setValue("mauvaise");
    await click(app, ".agent button", "Vérifier la clé");
    expect(section.find(".agent__ko").text()).toContain("refusée");
  });
});
