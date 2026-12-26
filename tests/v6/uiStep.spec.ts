/**
 * V6 lot C : étape IHM dans un test (docs/plan-v6.md, 4.3-h, 4.3-i), sur le faux cœur : « + Étape
 * ▾ » insère la nature IHM du projet, le panneau écrit les actions (ajoutées, réordonnées,
 * retirées), et une étape exécutée montre sa capture, le résultat de chaque action, ce qu'elle a
 * extrait, la console et le réseau. Le jeu dans le navigateur est testé côté Rust
 * (`core/src/ui/tests.rs`, `core/src/workbench/v6c_tests.rs`).
 */
import { clearMocks } from "@tauri-apps/api/mocks";
import { flushPromises } from "@vue/test-utils";
import { afterEach, describe, expect, it } from "vitest";

import {
  mergeRecorded,
  paletteLabel,
  recordingStart,
  stepKindLabel,
  stepSummary,
} from "@/lib/flow";
import { AUTOSAVE_MS } from "@/stores/workbench";
import type { Flow, FlowStep, UiRecording } from "@/types/ipc";

import type { FakeCore } from "../fakeCore";
import { BOUTIQUE_TESTS } from "../fixtures";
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

const UI_STEP: FlowStep = {
  id: "u",
  name: "Payer sur la page de paiement",
  kind: "ui",
  headless: true,
  actions: [
    { kind: "open", value: "{{tplBase}}/pay/{{order.id}}" },
    { kind: "fill", target: "#card", value: "{{tplCard}}" },
    { kind: "click", by: "text", target: "Payer" },
    { kind: "check", value: "Paiement accepté" },
    { kind: "read", target: "#ref", variable: "paymentRef" },
  ],
};

const FLOW: Flow = {
  onFailure: "stop",
  steps: [{ id: "r:creer.yml", name: "", kind: "request", file: "creer.yml" }, UI_STEP],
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

/** Laisse l'enregistrement automatique du schéma partir. */
async function saved(): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, AUTOSAVE_MS + 50));
  await flushPromises();
}

function uiOf(core: FakeCore): Extract<FlowStep, { kind: "ui" }> {
  const step = core.workbench.flows.get("Clients")?.steps.find((s) => s.kind === "ui");
  if (step?.kind !== "ui") throw new Error("étape IHM attendue");
  return step;
}

describe("étape IHM : libellés (pur)", () => {
  it("se nomme IHM et se résume par son nombre d'actions", () => {
    expect(paletteLabel("nature:ui")).toBe("IHM");
    expect(stepKindLabel(UI_STEP)).toBe("IHM");
    expect(stepSummary(UI_STEP, [])).toBe("Navigateur · 5 actions");
    expect(stepSummary({ ...UI_STEP, actions: [{ kind: "open" }] }, [])).toBe(
      "Navigateur · 1 action",
    );
  });
});

describe("écrire une étape IHM (4.3-h, IH1)", () => {
  it("« ▾ » insère l'étape IHM du projet, avec une action « Ouvrir »", async () => {
    const core = await open((c) => {
      c.steps.pins[BOUTIQUE_TESTS] = { ui: "0.9.0" };
    });
    await click(page(), ".split__other");
    const option = page()
      .findAll(".picker__option")
      .find((o) => o.text().includes("IHM"));
    expect(option?.text()).not.toContain("à venir");
    const input = page().get(".picker__input");
    await input.setValue("IHM");
    await input.trigger("keydown", { key: "Enter" });
    await flushPromises();
    const added = core.calls.find((c) => c.cmd === "flow_add_step");
    expect(added?.args).toMatchObject({ kind: "nature", nature: "ui" });
    const panel = page().get(".panel");
    expect(panel.get(".panel__kind").text()).toBe("IHM");
    expect(panel.findAll(".ui-step__action")).toHaveLength(1);
    const address = panel.get<HTMLInputElement>('input[aria-label="Adresse de l\'action 1"]');
    await address.setValue("https://recette.boutique.dev/pay");
    await saved();
    const added2 = core.workbench.flows
      .get("Clients")
      ?.steps.find((s) => s.kind === "ui" && s.id !== "u");
    expect(added2?.kind === "ui" && added2.actions[0]?.value).toBe(
      "https://recette.boutique.dev/pay",
    );
  });

  it("ajoute, change, réordonne et retire des actions", async () => {
    const core = await open();
    await click(page(), ".step__row", "Payer sur la page de paiement");
    const panel = page().get(".panel");
    expect(panel.findAll(".ui-step__action")).toHaveLength(5);
    // « Saisir » cible un champ par son libellé.
    await panel.get('select[aria-label="Cible de l\'action 2 par"]').setValue("label");
    await panel.get('input[aria-label="Cible de l\'action 2"]').setValue("Numéro de carte");
    await saved();
    expect(uiOf(core).actions[1]).toEqual({
      kind: "fill",
      by: "label",
      target: "Numéro de carte",
      value: "{{tplCard}}",
    });
    // « Cliquer » devenu « Attendre » garde sa cible, sans valeur.
    await panel.get('select[aria-label="Action 3"]').setValue("wait");
    await saved();
    expect(uiOf(core).actions[2]).toEqual({ kind: "wait", by: "text", target: "Payer" });
    await click(page(), ".panel button", "+ Action");
    await saved();
    expect(uiOf(core).actions).toHaveLength(6);
    await page().get('.panel button[aria-label="Monter l\'action 6"]').trigger("click");
    await saved();
    expect(uiOf(core).actions[4]?.kind).toBe("click");
    await page().get('.panel button[aria-label="Retirer l\'action 5"]').trigger("click");
    await saved();
    expect(uiOf(core).actions.map((a) => a.kind)).toEqual([
      "open",
      "fill",
      "wait",
      "check",
      "read",
    ]);
    // Le navigateur s'ouvre avec ou sans fenêtre.
    await page().get(".panel .ui-step__select").setValue("window");
    await saved();
    expect(uiOf(core).headless).toBe(false);
  });
});

describe("enregistrer dans le navigateur (4.3-h, IH3, R9)", () => {
  const PAGE = "https://recette.boutique.dev/pay/ord_8F2kQ";

  it("part de la première ouverture écrite en entier ; les gestes s'ajoutent à la suite", () => {
    expect(recordingStart([{ kind: "open", value: ` ${PAGE} ` }])).toEqual({ url: PAGE });
    expect(recordingStart([{ kind: "click", target: "Payer" }])).toHaveProperty("problem");
    expect(recordingStart(UI_STEP.actions)).toEqual({
      problem: "L'adresse contient des variables : écrivez une adresse complète pour enregistrer.",
    });
    const current = [{ kind: "open" as const, value: PAGE }];
    const recorded = [
      { kind: "open" as const, value: PAGE },
      { kind: "click" as const, by: "text" as const, target: "Payer" },
    ];
    expect(mergeRecorded(current, recorded)).toEqual(recorded);
    const other = [{ kind: "open" as const, value: "https://ailleurs.test/" }];
    expect(mergeRecorded(other, recorded)).toEqual([...other, ...recorded]);
    expect(mergeRecorded(current, [])).toEqual(current);
  });

  it("une adresse avec des variables est refusée sans ouvrir le navigateur", async () => {
    const core = await open();
    await click(page(), ".step__row", "Payer sur la page de paiement");
    await click(page(), ".panel button", "Enregistrer dans le navigateur");
    expect(core.steps.recording).toBeNull();
    expect(page().get(".toast").text()).toContain("L'adresse contient des variables");
  });

  async function recordFrom(core: FakeCore): Promise<UiRecording> {
    await click(page(), ".step__row", "Payer sur la page de paiement");
    await page().get('.panel input[aria-label="Adresse de l\'action 1"]').setValue(PAGE);
    await saved();
    await click(page(), ".panel button", "Enregistrer dans le navigateur");
    await flushPromises();
    const recording = core.steps.recording;
    if (!recording) throw new Error("enregistrement attendu");
    expect(page().get(".panel .ui-step__live").text()).toBe(
      "● Enregistrement dans Chrome 131 · 0 geste",
    );
    // Gestes « faits » dans le navigateur : une saisie de mot de passe, puis un clic.
    recording.actions.push(
      { kind: "fill", by: "label", target: "Mot de passe", value: "{{motDePasse}}" },
      { kind: "click", by: "text", target: "Payer" },
    );
    recording.secrets.push("motDePasse");
    await core.emit("arnod://ihm-enregistrement", structuredClone(recording));
    await flushPromises();
    expect(page().get(".panel .ui-step__live").text()).toContain("· 2 gestes");
    return recording;
  }

  it("les gestes deviennent des actions ; un mot de passe, une variable secrète", async () => {
    const core = await open();
    await recordFrom(core);
    await click(page(), ".panel button", "Arrêter");
    await saved();
    expect(core.steps.recording).toBeNull();
    expect(uiOf(core).actions.slice(5)).toEqual([
      { kind: "fill", by: "label", target: "Mot de passe", value: "{{motDePasse}}" },
      { kind: "click", by: "text", target: "Payer" },
    ]);
    expect(page().get(".toast").text()).toBe(
      "2 actions ajoutées à l'étape. Déclarez la variable secrète {{motDePasse}} dans l'environnement : sa valeur n'a pas été lue.",
    );
    expect(page().find(".panel .ui-step__live").exists()).toBe(false);
  });

  it("fermer le navigateur arrête l'enregistrement et garde les gestes", async () => {
    const core = await open();
    const recording = await recordFrom(core);
    await core.emit("arnod://ihm-enregistrement", { ...structuredClone(recording), closed: true });
    await flushPromises();
    await saved();
    expect(core.steps.recording).toBeNull();
    expect(uiOf(core).actions).toHaveLength(7);
  });
});

describe("étape IHM exécutée (4.3-i, IH2)", () => {
  function executed(core: FakeCore): void {
    core.workbench.uiRuns.set("Clients#u", {
      status: "passed",
      durationMs: 2300,
      extracted: [{ name: "paymentRef", source: "#ref", value: "PAY-9921", message: null }],
      ui: {
        browser: "Chrome 131",
        headless: true,
        url: "https://recette.boutique.dev/pay/ord_8F2kQ",
        title: "Boutique · Paiement",
        actions: [
          { ok: true, durationMs: 820, capture: "1-u/01.png" },
          { ok: true, durationMs: 140, capture: "1-u/02.png" },
          { ok: true, durationMs: 610, capture: "1-u/03.png" },
          { ok: true, durationMs: 35, capture: "1-u/04.png" },
          { ok: true, durationMs: 12, value: "PAY-9921", capture: "1-u/05.png" },
        ],
        console: [{ level: "log", text: "paiement envoyé" }],
        network: [
          { method: "GET", url: "https://recette.boutique.dev/pay/ord_8F2kQ", status: 200 },
          { method: "POST", url: "https://recette.boutique.dev/api/pay", status: 201 },
        ],
      },
    });
    core.workbench.uiCaptures.set("1-u/05.png", "data:image/png;base64,QUFB");
    core.workbench.uiCaptures.set("1-u/02.png", "data:image/png;base64,QkJC");
  }

  it("montre la capture, chaque action, l'extrait, la console et le réseau", async () => {
    const core = await open(executed);
    await click(page(), ".test__bar button", "Exécuter le test");
    await click(page(), ".step__row", "Payer sur la page de paiement");
    await flushPromises();
    const panel = page().get(".panel");
    expect(panel.get(".panel__verdict").text()).toBe("✓ Réussie · 2,3 s · 5/5 actions");
    expect(panel.findAll('[role="tab"]').map((t) => t.text())).toEqual([
      "Résultat",
      "Actions",
      "Console 1",
      "Réseau 2",
      "Définition",
    ]);
    const shot = panel.get<HTMLImageElement>(".ui-run__image");
    expect(shot.attributes("src")).toBe("data:image/png;base64,QUFB");
    expect(panel.text()).toContain("Capture après l'action 5");
    expect(panel.get(".ui-run__page").attributes("title")).toBe("Boutique · Paiement");
    expect(panel.text()).toContain("« Payer »");
    expect(panel.findAll(".ui-run__given code").map((c) => c.text())).toEqual([
      "paymentRef",
      "PAY-9921",
    ]);
    // Pas à pas : la capture après l'action 2.
    await click(page(), ".ui-run__step", "Saisir");
    await flushPromises();
    expect(page().get(".ui-run__image").attributes("src")).toBe("data:image/png;base64,QkJC");
    expect(page().text()).toContain("Capture après l'action 2");
    expect(core.calls.filter((c) => c.cmd === "ui_capture").map((c) => c.args.file)).toEqual([
      "1-u/05.png",
      "1-u/02.png",
    ]);

    await click(page(), ".panel [role='tab']", "Console 1");
    expect(page().get(".panel [role='tabpanel']").text()).toContain("paiement envoyé");
    await click(page(), ".panel [role='tab']", "Réseau 2");
    expect(page().get(".panel [role='tabpanel']").text()).toContain(
      "POST https://recette.boutique.dev/api/pay · 201",
    );
    await click(page(), ".panel [role='tab']", "Définition");
    // Les actions se modifient ; le résultat reste à côté du nom.
    expect(page().findAll(".panel .ui-step__action")).toHaveLength(5);
    expect(page().get(".panel__verdict").text()).toBe("✓ Réussie · 2,3 s · 5/5 actions");
  });

  it("une action en échec dit pourquoi ; les suivantes ne sont pas jouées", async () => {
    await open((c) => {
      c.workbench.uiRuns.set("Clients#u", {
        status: "failed",
        error: "Action 3 (Cliquer) : Le texte « Payer » introuvable après 5 s.",
        ui: {
          browser: "Chrome 131",
          headless: true,
          url: "https://recette.boutique.dev/pay/ord_8F2kQ",
          title: "Boutique · Paiement",
          actions: [
            { ok: true, durationMs: 820, capture: "2-u/01.png" },
            { ok: true, durationMs: 140, capture: "2-u/02.png" },
            {
              ok: false,
              durationMs: 5000,
              message: "Le texte « Payer » introuvable après 5 s.",
              capture: "2-u/03.png",
            },
          ],
          console: [],
          network: [],
        },
      });
    });
    await click(page(), ".test__bar button", "Exécuter le test");
    await click(page(), ".step__row", "Payer sur la page de paiement");
    await flushPromises();
    const panel = page().get(".panel");
    expect(panel.get(".panel__verdict").text()).toContain("En échec");
    expect(panel.text()).toContain("Capture après l'action 3 · en échec");
    expect(panel.text()).toContain("introuvable après 5 s");
    expect(panel.findAll(".ui-run__step--todo")).toHaveLength(2);
    expect(panel.text()).toContain("non jouée");
  });
});
