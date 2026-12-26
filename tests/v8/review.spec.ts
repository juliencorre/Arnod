/**
 * V8 lot C : analyse d'impact (docs/plan-v8.md, IM1 à IM4, R7, R8 ; écrans 6.6-a à 6.6-e), sur
 * le faux cœur. La comparaison des contrats et le marquage sont testés côté Rust
 * (`core/src/contract/compare.rs`, `core/src/recette/review.rs`, `req_links_tests.rs`).
 */
import { invoke } from "@tauri-apps/api/core";
import { clearMocks } from "@tauri-apps/api/mocks";
import { flushPromises } from "@vue/test-utils";
import { afterEach, describe, expect, it, vi } from "vitest";

import { bannerText, comparisonText, when, whenInSentence } from "@/lib/review";

import { boutiqueAnomalies } from "../fakeAnomalies";
import type { FakeCore } from "../fakeCore";
import { PETSTORE_SOURCE } from "../fakeContracts";
import { boutique } from "../fakeRecette";
import { boutiqueRequirements, boutiqueRequirementTests } from "../fakeRequirements";
import {
  boutiqueReview,
  COMMANDES_COMPARISON,
  createFakeReview,
  markContract,
} from "../fakeReview";
import { BOUTIQUE_TESTS } from "../fixtures";
import type { AppWrapper } from "../mountApp";
import { openProject } from "../workbench/helpers";

let wrapper: AppWrapper | undefined;

afterEach(() => {
  wrapper?.unmount();
  wrapper = undefined;
  clearMocks();
  vi.useRealTimers();
  document.body.innerHTML = "";
});

async function open(
  seed: (c: FakeCore) => void = () => undefined,
): Promise<{ app: AppWrapper; core: FakeCore }> {
  const opened = await openProject((c) => {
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

async function openRequirement(app: AppWrapper, id: string): Promise<void> {
  await click(app, ".reqs__row--all", "Toutes les exigences");
  await click(app, ".reqtab__id", id);
}

describe("libellés de l'analyse d'impact", () => {
  it("dates, résumé d'une comparaison et bandeau", () => {
    const now = Date.parse("2026-12-09T13:10Z");
    const local = (stamp: string): string => {
      const d = new Date(Date.parse(`${stamp}Z`));
      return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
    };
    expect(when("2026-12-09T13:10", now)).toBe(`aujourd'hui ${local("2026-12-09T13:10")}`);
    expect(whenInSentence("2026-12-09T13:10", now)).toBe(
      `aujourd'hui à ${local("2026-12-09T13:10")}`,
    );
    const rv = createFakeReview();
    const cause = markContract(
      rv,
      "p",
      "contracts/commandes.yaml",
      "API Commandes",
      COMMANDES_COMPARISON,
      [["commandes/Créer une commande", "POST /orders"]],
    );
    if (!cause?.comparison) throw new Error("comparaison absente");
    expect(comparisonText(cause.comparison)).toBe(
      "2 endpoints modifiés · 1 ajouté · aucun retiré · 2 changements cassants",
    );
    const test = cause.tests[0];
    if (!test) throw new Error("test absent");
    expect(bannerText(cause, test)).toBe(
      "API Commandes est passé en v2.5.0 : sur POST /orders, items[].qty devient obligatoire, minimum 1.",
    );
  });
});

describe("exigence modifiée (6.6-a, IM1, IM4)", () => {
  it("« Oui, ses tests sont à revoir » met à jour sur place et marque ses tests", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    // Les données du faux cœur datent du 9 décembre 2026 à 13:10 (UTC) : « aujourd'hui ».
    vi.setSystemTime(new Date("2026-12-09T13:10Z"));
    const { app, core } = await open();
    await openRequirement(app, "EX-PAI-012");
    await click(app, ".req .page-bar button", "Modifier");
    await app.findAll(".reqform__criterion input")[1]?.setValue("Commande de 50 € minimum");
    await vi.advanceTimersByTimeAsync(300);
    await flushPromises();
    const meaning = app.find(".req__meaning");
    expect(meaning.text()).toContain("Oui, ses tests sont à revoir");
    await meaning.find("input[value='review']").setValue(true);
    await click(app, ".req .page-bar button", "Enregistrer");
    const edit = core.calls.filter((c) => c.cmd === "recette_requirement_edit").at(-1);
    expect(edit?.args.review).toBe(true);
    expect(edit?.args.until).toBeNull();
    // Mise à jour sur place : pas de remplaçante.
    const req = core.requirements.projects[BOUTIQUE_TESTS]?.entries.get("EX-PAI-012")?.requirement;
    expect(req?.criteria[1]?.text).toBe("Commande de 50 € minimum");
    expect(req?.until).toBeUndefined();
    // Bandeau, tests marqués, ancienne version.
    const banner = app.find(".req__review");
    expect(banner.text()).toContain("Modifiée aujourd'hui à");
    expect(banner.text()).toContain("C2 modifié");
    expect(banner.text()).toContain("Les 3 tests qui la couvrent sont à revoir");
    expect(app.findAll(".req__revoir")).toHaveLength(3);
    expect(app.find(".req__old").exists()).toBe(false);
    await click(app, ".req__review button", "Voir l'ancienne version");
    expect(app.find(".req__old").text()).toContain("100 €");
    // La barre latérale annonce les tests à revoir, et marque chacun.
    expect(app.find(".tree__review").text()).toContain("3");
    expect(app.findAll(".row__review").length).toBeGreaterThan(0);
  });

  it("une correction ne marque rien", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const { app, core } = await open();
    await openRequirement(app, "EX-PAI-012");
    await click(app, ".req .page-bar button", "Modifier");
    await app.findAll(".reqform__criterion input")[1]?.setValue("Commande de 100 € minimum.");
    await vi.advanceTimersByTimeAsync(300);
    await flushPromises();
    await app.find(".req__meaning input[value='correction']").setValue(true);
    await click(app, ".req .page-bar button", "Enregistrer");
    expect(core.calls.find((c) => c.cmd === "recette_requirement_edit")?.args.review).toBe(false);
    expect(app.find(".req__review").exists()).toBe(false);
    expect(app.find(".tree__review").exists()).toBe(false);
  });

  it("les anomalies ouvertes de ses tests sont sur la fiche et dans la couverture", async () => {
    const { app } = await open((c) => {
      boutiqueAnomalies(c.anomalies, BOUTIQUE_TESTS, "boutique-v3");
      const ano = [...(c.anomalies.projects[BOUTIQUE_TESTS]?.values() ?? [])].find(
        (a) => a.status !== "closed" && a.status !== "rejected",
      );
      if (!ano) throw new Error("anomalie absente");
      ano.origin.test = "paiements/cas-erreurs/Refusé";
      ano.origin.name = "Refusé";
    });
    await openRequirement(app, "EX-PAI-012");
    const section = app
      .findAll(".req__section")
      .find((s) => s.text().startsWith("Anomalies ouvertes"));
    expect(section?.text()).toContain("liée à « Refusé »");
    await click(app, ".reqs__row--all", "Toutes les exigences");
    await click(app, "[role='tab']", "Couverture");
    const row = app.findAll(".cov__matrix tbody tr").find((r) => r.text().includes("EX-PAI-012"));
    expect(row?.find(".cov__anomaly").exists()).toBe(true);
  });
});

describe("tests à revoir (6.6-b, 6.6-e, IM3, R7)", () => {
  async function seeded(): Promise<{ app: AppWrapper; core: FakeCore }> {
    return open((c) => {
      boutiqueReview(c.review, c.requirements, BOUTIQUE_TESTS);
    });
  }

  it("« ⟲ N À revoir » ouvre la liste groupée par cause ; « Toujours valable » se rattrape", async () => {
    const { app, core } = await seeded();
    const entry = app.find(".tree__review");
    expect(entry.text()).toContain("4");
    await entry.trigger("click");
    await flushPromises();
    const tab = app.find(".rev");
    expect(tab.find(".page-bar__crumbs").text()).toBe("boutique-tests ›");
    expect(tab.find(".page-bar__title").text()).toBe("À revoir");
    expect(tab.find(".fact").text()).toBe("4 tests · ils s'exécutent toujours");
    // Rien de choisi : l'action de la sélection n'est pas là (R7).
    expect(tab.find(".page-bar .button").exists()).toBe(false);
    const kinds = tab.findAll(".rev__kind").map((k) => k.text());
    expect(kinds).toEqual(["Exigence", "Contrat"]);
    expect(tab.text()).toContain("EX-PAI-012 Paiement en plusieurs fois");
    expect(tab.text()).toContain("API Commandes v2.5.0");
    expect(tab.text()).toContain("POST /orders : items[].qty devient obligatoire, minimum 1");
    // Sélection : le bouton dit combien.
    const boxes = tab.findAll("input[type='checkbox']");
    await boxes[0]?.setValue(true);
    await boxes[1]?.setValue(true);
    const valid = tab.find(".page-bar .button--primary");
    expect(valid.text().replace(/\s+/g, " ")).toBe("Toujours valable · 2 sélectionnés");
    await valid.trigger("click");
    await flushPromises();
    expect(core.calls.find((c) => c.cmd === "recette_review_valid")?.args.tests).toHaveLength(2);
    expect(app.find(".rev .fact").text()).toContain("2 tests");
    expect(document.body.textContent).toContain("2 tests toujours valables.");
    await click(app, ".toast__action", "Annuler");
    await flushPromises();
    expect(app.find(".rev .fact").text()).toContain("4 tests");
  });

  it("l'onglet d'un test marqué porte le bandeau ; l'enregistrer lève le repère", async () => {
    const { app, core } = await seeded();
    await click(app, ".row__name", "Créer une commande");
    const banner = app.find(".review-banner");
    expect(banner.text()).toContain(
      "API Commandes est passé en v2.5.0 : sur POST /orders, items[].qty devient obligatoire, minimum 1.",
    );
    expect(banner.findAll("button").map((b) => b.text())).toEqual(["Toujours valable", "Comparer"]);
    // R7 : une modification enregistrée d'une étape du test lève le repère.
    const request = core.workbench.requests.get("commandes/Créer une commande/etape.yml");
    await invoke("request_save", {
      project: BOUTIQUE_TESTS,
      path: "commandes/Créer une commande/etape.yml",
      request,
    });
    await flushPromises();
    expect(app.find(".tree__review").text()).toContain("3");
    expect(app.find(".review-banner").exists()).toBe(false);
  });

  it("le contrat comparé montre ses changements et les tests à revoir (6.6-c)", async () => {
    const { app } = await open((c) => {
      boutiqueReview(c.review, c.requirements, BOUTIQUE_TESTS);
      c.contracts.files.set("contracts/commandes.yaml", {
        name: "API Commandes",
        version: "2.5.0",
        source: PETSTORE_SOURCE,
        operations: [
          { key: "POST /orders", method: "POST", path: "/orders", summary: "Créer", tag: null },
        ],
      });
    });
    await click(app, ".contract-row__main", "API Commandes");
    // Une bande sous la barre (docs/plan-contrat-une-page.md, CO9) ; « Détail » la déplie.
    const changes = app.get(".changes");
    expect(changes.get(".changes__summary").text()).toBe(
      "Comparée à v2.4.0 · 2 endpoints modifiés · 1 ajouté · aucun retiré · 2 changements cassants",
    );
    expect(changes.findAll("button").map((b) => b.text())).toEqual([
      "⟲ 1 test à revoir",
      "▸ Détail",
    ]);
    expect(changes.find(".change").exists()).toBe(false);
    await click(app, ".changes__link", "▸ Détail");
    const rows = app.findAll(".change");
    expect(rows).toHaveLength(3);
    expect(rows[0]?.text()).toContain("cassant");
    expect(rows[0]?.text()).toContain("⟲ 1 à revoir");
    expect(rows[2]?.text()).toContain("ajouté");
    // Dans la liste, chaque endpoint changé le dit aussi.
    expect(app.findAll(".endpoint__flag").map((f) => f.text())).toEqual(["modifié", "cassant"]);

    // « ⟲ 1 test à revoir » ouvre la liste des tests à revoir.
    await click(app, ".changes__link", "⟲ 1 test à revoir");
    expect(app.get(".rev .page-bar__title").text()).toBe("À revoir");
  });
});
