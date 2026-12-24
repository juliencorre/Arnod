/**
 * V7 lot D1 : étape manuelle (docs/plan-v7.md, 4.6-a à 4.6-c), sur le faux cœur : la palette
 * l'insère, le panneau écrit la consigne et l'attendu, puis pendant un run le test s'arrête sur
 * elle et demande la réponse, dans l'onglet du test ou par « Répondre » de la barre d'état. Le
 * cœur fait attendre le test (`core/src/workbench/v7_tests.rs`).
 */
import { clearMocks } from "@tauri-apps/api/mocks";
import { flushPromises } from "@vue/test-utils";
import { afterEach, describe, expect, it } from "vitest";

import { stepKindLabel, stepSummary } from "@/lib/flow";
import { pendingLabel, pendingManual } from "@/lib/manual";
import { AUTOSAVE_MS } from "@/stores/workbench";
import type { Flow, FlowStep, RunView } from "@/types/ipc";

import type { FakeCore } from "../fakeCore";
import type { AppWrapper } from "../mountApp";
import { click, openProject } from "../workbench/helpers";

let app: AppWrapper | undefined;

function page(): AppWrapper {
  if (!app) throw new Error("application non montée");
  return app;
}

afterEach(() => {
  app?.unmount();
  app = undefined;
  clearMocks();
  document.body.innerHTML = "";
});

const MANUAL: FlowStep = {
  id: "m",
  name: "Vérifier le SMS de confirmation",
  kind: "manual",
  action: "Sur le téléphone de test, ouvrir le SMS reçu après le paiement.",
  expected: "Le SMS cite la commande {{orderId}} et le montant {{total}} €.",
};

const FLOW: Flow = {
  onFailure: "stop",
  steps: [{ id: "r:creer.yml", name: "", kind: "request", file: "creer.yml" }, MANUAL],
};

async function open(setup?: (core: FakeCore) => void): Promise<FakeCore> {
  let core: FakeCore;
  ({ app, core } = await openProject((c) => {
    c.workbench.flows.set("Clients", structuredClone(FLOW));
    setup?.(c);
  }));
  await flushPromises();
  await click(page(), '[role="treeitem"]', "Clients");
  return core;
}

async function saved(): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, AUTOSAVE_MS + 50));
  await flushPromises();
}

describe("étape manuelle : libellés (pur)", () => {
  it("se nomme Manuelle et se résume par ce que la personne fait", () => {
    expect(stepKindLabel(MANUAL)).toBe("Manuelle");
    expect(stepSummary(MANUAL, [])).toBe(
      "Sur le téléphone de test, ouvrir le SMS reçu après le paiement.",
    );
    expect(stepSummary({ ...MANUAL, action: "" }, [])).toBe("à décrire");
    expect(pendingLabel(1)).toBe("1 étape manuelle en attente");
    expect(pendingLabel(2)).toBe("2 étapes manuelles en attente");
  });

  it("repère les étapes en attente des runs en cours seulement", () => {
    const item = { manual: { waiting: true } } as unknown as RunView["items"][number];
    const run = { id: "r1", finished: false, items: [item] } as unknown as RunView;
    expect(pendingManual({ p: run }).map((p) => [p.projectId, p.index])).toEqual([["p", 0]]);
    expect(pendingManual({ p: { ...run, finished: true } })).toEqual([]);
  });
});

describe("écrire une étape manuelle (4.6-a, MA1)", () => {
  it("« ▾ » l'insère ; sa définition écrit la consigne et l'attendu", async () => {
    const core = await open();
    await click(page(), ".split__other");
    const input = page().get(".picker__input");
    await input.setValue("Manuelle");
    await input.trigger("keydown", { key: "Enter" });
    await flushPromises();
    expect(core.calls.find((c) => c.cmd === "flow_add_step")?.args).toMatchObject({
      kind: "manual",
    });
    const panel = page().get(".panel");
    expect(panel.get(".panel__kind").text()).toBe("Manuelle");
    expect(panel.text()).toContain("la personne répond Réussi, Échec ou Bloqué");
    const areas = panel.findAll("textarea");
    await areas[0]?.setValue("Ouvrir le SMS");
    await areas[1]?.setValue("Le SMS cite {{orderId}}");
    await saved();
    const added = core.workbench.flows.get("Clients")?.steps.at(-1);
    expect(added).toMatchObject({
      kind: "manual",
      action: "Ouvrir le SMS",
      expected: "Le SMS cite {{orderId}}",
    });
  });
});

describe("répondre pendant l'exécution (4.6-b, 4.6-c)", () => {
  it("le test s'arrête sur l'étape et demande la réponse, valeurs remplies", async () => {
    const core = await open();
    await click(page(), ".test__bar button", "Exécuter le test");
    // Le test montre l'étape qui attend (PT12) : son nom, qu'elle attend, puis la réponse à donner.
    const panel = page().get(".test__detail .panel");
    expect(panel.get<HTMLInputElement>(".panel__name input").element.value).toBe(
      "Vérifier le SMS de confirmation",
    );
    expect(panel.get(".panel__verdict").text()).toBe("En attente de votre réponse");
    expect(page().get('.step__row[aria-current="true"] .step__number').text()).toBe("2");
    const card = panel.get(".manual");
    expect(card.text()).toContain("Le SMS cite la commande ord_8F2kQ et le montant 59,80 €.");
    // La barre d'état le rappelle (4.6-c).
    expect(page().get(".manual-status").text()).toContain("1 étape manuelle en attente");
    await card.get("textarea").setValue("SMS reçu en 3 s");
    await click(page(), ".manual button", "Réussi");
    await flushPromises();
    expect(core.calls.find((c) => c.cmd === "run_manual_answer")?.args).toMatchObject({
      index: expect.any(Number) as number,
      answer: { verdict: "passed", comment: "SMS reçu en 3 s" },
    });
    expect(page().find(".manual").exists()).toBe(false);
    expect(page().find(".manual-status").exists()).toBe(false);
    expect(core.workbench.lastRun?.finished).toBe(true);
  });

  it("« Répondre » de la barre d'état ouvre la fenêtre ; Échec garde le commentaire", async () => {
    const core = await open();
    await click(page(), ".test button", "Exécuter le test");
    await flushPromises();
    await click(page(), ".manual-status", "Répondre");
    await flushPromises();
    const dialog = page().get("dialog[open]");
    expect(dialog.text()).toContain("Vérifier le SMS de confirmation · Clients");
    await dialog.get("textarea").setValue("Aucun SMS");
    await click(page(), "dialog[open] .manual button", "Échec");
    await flushPromises();
    const item = core.workbench.lastRun?.items.find((i) => i.kind === "manual");
    expect(item?.status).toBe("failed");
    expect(item?.error).toBe("Échec : Aucun SMS");
    expect(page().find("dialog[open]").exists()).toBe(false);
  });
});
