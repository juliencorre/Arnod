/**
 * V5 lot D : mocks (docs/plan-v5.md, MK1 à MK3, écrans 3.5-a à 3.5-d), sur le faux cœur :
 * « Nouveau mock » d'après un contrat, section « Mocks » de la barre latérale, onglet du mock
 * (endpoints, règles, journal en direct), barre d'état des mocks en cours. La simulation est
 * testée côté Rust (`core/src/mock/tests.rs`).
 */
import { clearMocks } from "@tauri-apps/api/mocks";
import { flushPromises } from "@vue/test-utils";
import { afterEach, describe, expect, it, vi } from "vitest";

import { callExplanation, endpointAnswer, ruleAnswer, ruleCondition } from "@/lib/mocks";
import { callNote, matchesFilter } from "@/stores/mocks";
import { useWorkbenchStore } from "@/stores/workbench";

import { mockCall, mockView, PAIEMENTS, seedPaiements } from "../fakeMocks";
import type { FakeCore } from "../fakeCore";
import { runOf } from "../fakeWorkbench";
import { BOUTIQUE_TESTS } from "../fixtures";
import { type AppWrapper } from "../mountApp";
import { openProject } from "../workbench/helpers";

let wrapper: AppWrapper | undefined;

afterEach(() => {
  wrapper?.unmount();
  wrapper = undefined;
  clearMocks();
  vi.useRealTimers();
  document.body.innerHTML = "";
});

async function clickText(app: AppWrapper, selector: string, text: string): Promise<void> {
  const found = app.findAll(selector).find((b) => b.text().trim().startsWith(text));
  if (!found) throw new Error(`« ${text} » introuvable dans ${selector}`);
  await found.trigger("click");
  await flushPromises();
}

async function withMock(
  options: { running?: boolean; mock?: boolean } = {},
): Promise<{ app: AppWrapper; core: FakeCore }> {
  const opened = await openProject((c) => {
    seedPaiements(c.mocks, c.contracts, BOUTIQUE_TESTS, options);
  });
  wrapper = opened.app;
  await flushPromises();
  return opened;
}

async function openMock(app: AppWrapper): Promise<void> {
  await clickText(app, ".mocks__row", "Paiements");
  await flushPromises();
}

describe("mocks : affichage (pur)", () => {
  it("une règle se lit comme une condition et sa réponse", () => {
    const rule = {
      when: { target: "body.amount", operator: "greaterThan" as const, value: 1000 },
      status: 402,
      body: "",
      note: "Paiement refusé · plafond",
    };
    expect(ruleCondition(rule)).toContain("body.amount");
    expect(ruleCondition(rule)).toContain("1000");
    expect(ruleAnswer(rule)).toBe("Paiement refusé · plafond");
    expect(ruleAnswer({ ...rule, note: "" })).toBe("Paiement refusé");
  });

  it("un appel dit son origine et la règle appliquée, ou ce qui manque", () => {
    expect(callNote(mockCall(1, { origin: "Payer", rule: 1 }))).toBe("Payer · règle 1");
    expect(callNote(mockCall(2, { hasRules: true }))).toBe("aucune règle");
    const missing = mockCall(3, { hasRules: false });
    delete missing.endpoint;
    expect(callNote(missing)).toBe("aucun endpoint");
  });

  it("les filtres du journal trient sans règle, sans endpoint et erreurs (3.5-c bis)", () => {
    const missing = mockCall(3, { status: 404 });
    delete missing.endpoint;
    const calls = [mockCall(1, { rule: 1 }), mockCall(2), missing];
    expect(calls.filter((c) => matchesFilter(c, "noRule")).map((c) => c.id)).toEqual([2]);
    expect(calls.filter((c) => matchesFilter(c, "noEndpoint")).map((c) => c.id)).toEqual([3]);
    expect(calls.filter((c) => matchesFilter(c, "errors")).map((c) => c.id)).toEqual([3]);
  });

  it("l'explication d'un échec cite la règle ou l'endpoint absent du contrat (3.5-c)", async () => {
    const { createFakeMocks } = await import("../fakeMocks");
    const { createFakeContracts } = await import("../fakeContracts");
    const fm = createFakeMocks();
    seedPaiements(fm, createFakeContracts(), "p");
    const view = mockView(fm, "p", "Paiements");
    expect(callExplanation(mockCall(1, { rule: 1 }), view)).toContain("règle 1");
    const missing = mockCall(2, { path: "/v1/payments/x/capture" });
    delete missing.endpoint;
    expect(callExplanation(missing, view)).toBe(
      "Le mock ne simule pas POST /payments/x/capture : le contrat API Paiements ne le décrit pas encore.",
    );
    const first = view.endpoints[0];
    expect(first && endpointAnswer(first)).toBe("exemple du contrat");
  });
});

describe("mocks : « Nouveau mock » (3.5-a)", () => {
  it("propose nom, port libre et endpoints, puis crée et démarre le mock", async () => {
    const { app, core } = await withMock({ mock: false });
    const { useMocksStore } = await import("@/stores/mocks");
    useMocksStore().openDialog(BOUTIQUE_TESTS);
    await flushPromises();
    const dialog = app.find("dialog[open]");
    expect(dialog.text()).toContain("Nouveau mock");
    expect((dialog.find("input[type='text']").element as HTMLInputElement).value).toBe("Paiements");
    expect(dialog.text()).toContain("libre");
    expect(dialog.findAll(".new-mock__endpoint")).toHaveLength(3);
    expect(dialog.text()).toContain("paiementsUrl → http://localhost:4010/v1");

    // Un port pris est signalé.
    core.mocks.taken.add(4011);
    const port = dialog.find("input[type='number']");
    await port.setValue("4011");
    await port.trigger("change");
    await flushPromises();
    expect(app.find("dialog[open]").text()).toContain("pris");
    await port.setValue("4010");
    await port.trigger("change");
    await flushPromises();

    await clickText(app, "dialog[open] button", "Créer et démarrer");
    expect(core.commands()).toContain("mock_create");
    expect(core.mocks.specs[BOUTIQUE_TESTS]?.Paiements).toMatchObject({
      contract: PAIEMENTS,
      port: 4010,
      environment: "Local",
      variable: "paiementsUrl",
    });
    expect(core.mocks.running.size).toBe(1);
    // Le mock s'ouvre en cours, et la barre d'état le compte.
    expect(app.find(".mock__state--on").exists()).toBe(true);
    expect(app.find(".mocks-status__toggle").text()).toContain("1 mock actif");
  });

  it("« Créer » sans démarrer laisse le mock arrêté, un nom pris est refusé", async () => {
    const { app, core } = await withMock();
    const { useMocksStore } = await import("@/stores/mocks");
    useMocksStore().openDialog(BOUTIQUE_TESTS);
    await flushPromises();
    await clickText(app, "dialog[open] button", "Créer");
    expect(app.find("dialog[open] [role='alert']").text()).toContain("existe déjà");
    await app.find("dialog[open] input[type='text']").setValue("Paiements bis");
    await clickText(app, "dialog[open] footer button, dialog[open] button", "Créer");
    expect(core.mocks.specs[BOUTIQUE_TESTS]?.["Paiements bis"]).toBeDefined();
    expect(core.mocks.running.size).toBe(0);
    expect(app.find(".mock__state").text()).toBe("Arrêté");
  });
});

describe("mocks : barre latérale et onglet (3.5-b)", () => {
  it("la section Mocks montre le mock, son point et son port quand il tourne", async () => {
    const { app } = await withMock({ running: true });
    const row = app.find(".mocks__row");
    expect(row.text()).toContain("Paiements");
    expect(row.text()).toContain(":4010");
    expect(row.find(".mocks__dot--on").exists()).toBe(true);
  });

  it("l'onglet liste les endpoints et les règles, et enregistre une règle modifiée", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const { app, core } = await withMock();
    await openMock(app);
    expect(app.find(".mock .page-bar__crumbs").text()).toBe("Mocks ›");
    expect(app.find(".mock .page-bar__title").text()).toBe("Paiements");
    expect(app.find(".mock__contract").text()).toBe("API Paiements v1.2.0");
    expect(app.find(".mock__use").text()).toContain("Local");
    const rows = app.findAll(".mock__row");
    expect(rows.map((r) => r.find(".mock__path").text())).toEqual([
      "/payments",
      "/payments/{id}",
      "/payments/{id}/refund",
    ]);
    await rows[0]?.trigger("click");
    await flushPromises();
    expect(app.findAll(".mock__rule:not(.mock__rule--else)")).toHaveLength(2);
    expect(app.find(".mock__rule--else").text()).toContain("Sinon");

    const value = app.find("input[aria-label='Règle 1 : valeur']");
    await value.setValue("2000");
    await vi.advanceTimersByTimeAsync(600);
    await flushPromises();
    expect(core.commands()).toContain("mock_save");
    const rule = core.mocks.specs[BOUTIQUE_TESTS]?.Paiements?.endpoints["POST /payments"]?.rules[0];
    expect(rule?.when.value).toBe(2000);

    await app.find("button[aria-label='Retirer la règle 2']").trigger("click");
    await vi.advanceTimersByTimeAsync(600);
    await flushPromises();
    expect(
      core.mocks.specs[BOUTIQUE_TESTS]?.Paiements?.endpoints["POST /payments"]?.rules,
    ).toHaveLength(1);
  });

  it("démarrer, arrêter et supprimer avec « Annuler »", async () => {
    const { app, core } = await withMock();
    await openMock(app);
    await clickText(app, ".mock .page-bar button", "▶ Démarrer");
    expect(core.mocks.running.size).toBe(1);
    expect(app.find(".mock__state--on").text()).toContain("En cours depuis");
    // R2 : « Arrêter » prend la place de l'action principale, sans être plein.
    expect(app.find(".mock .button--primary").exists()).toBe(false);
    await clickText(app, ".mock .page-bar button", "Arrêter");
    expect(core.mocks.running.size).toBe(0);
    // R3 : rien de destructeur dans la barre ; « Supprimer » finit le « ⋯ ».
    expect(app.find(".mock .page-bar").text()).not.toContain("Supprimer");
    await app.find('[aria-label="Actions sur le mock Paiements"]').trigger("click");
    await clickText(app, '[role="menuitem"]', "Supprimer");
    expect(core.mocks.specs[BOUTIQUE_TESTS]?.Paiements).toBeUndefined();
    expect(app.find(".mock").exists()).toBe(false);
    await clickText(app, ".toast button", "Annuler");
    expect(core.mocks.specs[BOUTIQUE_TESTS]?.Paiements).toBeDefined();
  });

  it("un port déjà pris empêche le démarrage et le dit", async () => {
    const { app, core } = await withMock();
    core.mocks.taken.add(4010);
    await openMock(app);
    await clickText(app, ".mock .page-bar button", "▶ Démarrer");
    expect(document.body.textContent).toContain("Le port 4010 est déjà pris");
  });
});

describe("mocks : journal (3.5-c, 3.5-c bis)", () => {
  it("liste les appels, filtre et explique l'appel choisi", async () => {
    const { app } = await withMock({ running: true });
    await openMock(app);
    await clickText(app, ".mock__tab", "Journal");
    const journal = app.find(".journal");
    expect(journal.findAll(".journal__row")).toHaveLength(4);
    // Le dernier appel est choisi : il ne vise aucun endpoint.
    expect(journal.find(".journal__answer").text()).toContain("la liste suit le contrat");
    await clickText(app, ".journal__filters label", "Sans endpoint");
    expect(app.findAll(".journal__row")).toHaveLength(1);
    await clickText(app, ".journal__filters label", "Erreurs");
    expect(app.findAll(".journal__row")).toHaveLength(2);
    await clickText(app, ".journal__filters label", "Tous");
    await app.find('input[aria-label="Filtrer par chemin"]').setValue("capture");
    expect(app.findAll(".journal__row")).toHaveLength(1);
  });

  it("le dernier run garde son verdict, même sans requête (un parcours dans le navigateur)", async () => {
    const { app, core } = await withMock({ running: true });
    await openMock(app);
    await clickText(app, ".mock__tab", "Journal");
    const last = runOf(core.workbench, "Clients");
    const items = last.items.slice(0, 1);
    const workbench = useWorkbenchStore();
    const shown = async (kind: "request" | "ui"): Promise<string[]> => {
      workbench.runs[BOUTIQUE_TESTS] = {
        ...last,
        finished: true,
        items: items.map((item) => ({ ...item, kind })),
      };
      await flushPromises();
      return [
        app.get(".mock__score .fact").text(),
        app.findAll(".mock__items li, .mock__run > .mock__muted").map((l) => l.text())[0] ?? "",
      ];
    };
    const played = expect.stringContaining(items[0]?.name ?? "requête absente");
    expect(await shown("request")).toEqual(["✓ 1 réussie sur 1", played]);
    expect(await shown("ui")).toEqual(["✓ 1 réussie sur 1", "Ce run n'a envoyé aucune requête."]);
  });

  it("« Ajouter cet endpoint au contrat… » propose le chemin généralisé", async () => {
    const { app, core } = await withMock({ running: true });
    await openMock(app);
    await clickText(app, ".mock__tab", "Journal");
    await clickText(app, ".journal__actions button", "Ajouter cet endpoint au contrat");
    const path = app.find("input[aria-label='Chemin dans le contrat']");
    expect((path.element as HTMLInputElement).value).toBe("/payments/{id}/capture");
    await clickText(app, ".journal__add button", "Ajouter au contrat");
    expect(core.mocks.contracts[PAIEMENTS]?.endpoints.map((e) => e.key)).toContain(
      "POST /payments/{id}/capture",
    );
  });

  it("« Créer une règle depuis cet appel » ajoute la règle en fin de liste", async () => {
    const { app, core } = await withMock({ running: true });
    await openMock(app);
    await clickText(app, ".mock__tab", "Journal");
    await clickText(app, ".journal__row", app.findAll(".journal__time")[0]?.text() ?? "");
    await clickText(app, ".journal__actions button", "Créer une règle depuis cet appel");
    expect(
      core.mocks.specs[BOUTIQUE_TESTS]?.Paiements?.endpoints["POST /payments"]?.rules,
    ).toHaveLength(3);
  });

  it("un appel reçu arrive en direct et compte dans l'onglet", async () => {
    const { app, core } = await withMock({ running: true });
    await openMock(app);
    await clickText(app, ".mock__tab", "Journal");
    await core.emit("arnod://mock-appel", {
      projectId: BOUTIQUE_TESTS,
      name: "Paiements",
      call: mockCall(5, { origin: "Payer de nouveau" }),
    });
    await flushPromises();
    expect(app.findAll(".journal__row")).toHaveLength(5);
    expect(app.find(".mock__tab[aria-selected='true']").text()).toBe("Journal 5");
  });
});

describe("mocks : barre d'état (3.5-d)", () => {
  it("« 1 mock actif » ouvre la liste, arrête un mock ou tous", async () => {
    const { app, core } = await withMock({ running: true });
    const toggle = app.find(".mocks-status__toggle");
    expect(toggle.text()).toContain("1 mock actif");
    await toggle.trigger("click");
    await flushPromises();
    expect(app.find(".mocks-status__panel").text()).toContain("Paiements");
    expect(app.find(".mocks-status__host").text()).toContain("4010");
    await clickText(app, ".mocks-status__actions button", "Tout arrêter");
    expect(core.mocks.running.size).toBe(0);
    expect(app.find(".mocks-status").exists()).toBe(false);
  });
});
