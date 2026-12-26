/**
 * V6 lot B2 : étape d'une nature du catalogue dans un test (docs/plan-v6.md, 4.4-b), sur le faux
 * cœur : « + Étape ▾ » insère une nature du projet dont le moteur est livré, le panneau de
 * l'étape montre son champ principal et le formulaire de la nature, un mot de passe gardé au
 * coffre n'est jamais montré. Le jeu de l'étape et le coffre sont testés côté Rust
 * (`core/src/workbench/v6_tests.rs`).
 */
import { clearMocks } from "@tauri-apps/api/mocks";
import { flushPromises } from "@vue/test-utils";
import { afterEach, describe, expect, it } from "vitest";

import { entryKind, entryNature, paletteLabel, stepSummary } from "@/lib/flow";
import type { Flow, FlowStep } from "@/types/ipc";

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

const FLOW: Flow = {
  onFailure: "stop",
  steps: [{ id: "r:creer.yml", name: "", kind: "request", file: "creer.yml" }],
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

describe("entrée de la palette d'une nature du catalogue (pur)", () => {
  it("se lit comme une étape « nature »", () => {
    expect(entryKind("nature:batch")).toBe("nature");
    expect(entryNature("nature:batch")).toBe("batch");
    expect(entryNature("script")).toBeNull();
    expect(paletteLabel("nature:sql")).toBe("SQL");
  });

  it("résume l'étape par la première ligne de son champ principal", () => {
    const step: FlowStep = {
      id: "s1",
      name: "Batch",
      kind: "nature",
      nature: "batch",
      subject: "\n./facturation.sh --date {{date}}\necho fin",
      values: {},
    };
    expect(stepSummary(step, [])).toBe("./facturation.sh --date {{date}}");
    expect(stepSummary({ ...step, subject: "" }, [])).toBe("à configurer");
  });
});

describe("étape Batch ou SQL dans un test (4.4-b)", () => {
  it("« ▾ » insère une nature du projet et son formulaire s'enregistre", async () => {
    const core = await open((c) => {
      c.steps.pins[BOUTIQUE_TESTS] = { batch: "1.0.0" };
    });
    await click(page(), ".add__other");
    const picker = page().get(".picker");
    const batch = picker.findAll(".picker__option").find((o) => o.text().includes("Batch"));
    expect(batch?.text()).not.toContain("à venir");
    const input = page().get(".picker__input");
    await input.setValue("batch");
    await input.trigger("keydown", { key: "Enter" });
    await flushPromises();
    const added = core.calls.find((c) => c.cmd === "flow_add_step");
    expect(added?.args).toMatchObject({ kind: "nature", nature: "batch" });
    const panel = page().get(".panel");
    expect(panel.get(".panel__kind").text()).toBe("BATCH");
    expect(panel.text()).toContain("Commande");
    // La nature est déjà au projet : ni carte, ni phrase d'origine (R7, Q5).
    expect(panel.find(".nature-form__head").exists()).toBe(false);
    expect(panel.text()).not.toContain("Vient du catalogue des étapes");
    const command = panel.get("textarea.def__code");
    await command.setValue("./facturation.sh --date {{date}}");
    await flushPromises();
    const step = core.workbench.flows.get("Clients")?.steps.find((s) => s.kind === "nature");
    expect(step?.name).toBe("Batch");
  });

  it("un mot de passe gardé au coffre n'est jamais montré", async () => {
    await open((c) => {
      c.steps.pins[BOUTIQUE_TESTS] = { sql: "1.0.0" };
      c.workbench.flows.set("Clients", {
        onFailure: "stop",
        steps: [
          ...FLOW.steps,
          {
            id: "q",
            name: "Lire la commande",
            kind: "nature",
            nature: "sql",
            subject: "SELECT * FROM orders",
            values: { connection: "{{pgUrl}}", user: "lecteur", password: "coffre:" },
          },
        ],
      });
    });
    await click(page(), ".step__row", "Lire la commande");
    const panel = page().get(".panel");
    const password = panel.get<HTMLInputElement>('input[type="password"]');
    expect(password.element.value).toBe("");
    expect(password.attributes("placeholder")).toBe("Gardé au coffre de ce poste");
    expect(panel.text()).toContain("Un mot de passe va au coffre de ce poste");
    expect(panel.text()).not.toContain("coffre:");
  });
});
