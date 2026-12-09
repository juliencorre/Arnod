/**
 * Vérifications en échec dans l'onglet Assertions du résultat (`docs/plan-fin-premier-usage.md`,
 * VT1 à VT4 ; étude des parcours, E6 ; règles R7 et R8 testées dans le cœur).
 */
import { clearMocks } from "@tauri-apps/api/mocks";
import { flushPromises } from "@vue/test-utils";
import { afterEach, describe, expect, it } from "vitest";

import { AUTOSAVE_MS } from "@/stores/workbench";
import type { RequestDoc } from "@/types/ipc";

import { newRequest, okOutcome } from "../fakeWorkbench";
import type { AppWrapper } from "../mountApp";
import { click, openProject } from "./helpers";

let app: AppWrapper | undefined;

afterEach(() => {
  app?.unmount();
  app = undefined;
  clearMocks();
  document.body.innerHTML = "";
});

/** « Créer » vérifie l'en-tête Location, que la réponse ne renvoie pas. */
async function sendFailing() {
  const opened = await openProject((c) => {
    const base = newRequest("Créer", { method: "POST" });
    c.workbench.requests.set(
      "Clients/creer.yml",
      newRequest("Créer", {
        method: "POST",
        assertions: [
          ...base.assertions,
          {
            id: "location",
            target: "headers.Location",
            operator: "exists",
            value: null,
            origin: "manual",
            enabled: true,
          },
        ],
      }),
    );
    c.workbench.nextSend = okOutcome({
      passed: false,
      assertions: [
        ...okOutcome().assertions,
        {
          id: "location",
          target: "headers.Location",
          passed: false,
          message: "en-tête absent de la réponse",
          actual: null,
          ignored: false,
        },
      ],
    });
  });
  app = opened.app;
  await click(app, '[role="treeitem"]', "Créer");
  await app.get(".editor__line").trigger("submit");
  await flushPromises();
  return opened;
}

describe("assertions en échec (VT1 à VT4 ; étude des parcours, E6)", () => {
  it("E6 : sur un échec, l'onglet Assertions du résultat s'ouvre et détaille l'échec (VT1)", async () => {
    await sendFailing();
    const selected = app
      ?.findAll(".result__tab")
      .find((t) => t.attributes("aria-selected") === "true");
    expect(selected?.text()).toBe("Assertions 1/2");
    const failure = app?.get(".check--ko");
    expect(failure?.get(".check__mark").text()).toBe("✕");
    expect(failure?.get(".check__target").text()).toBe("headers.Location");
    expect(failure?.get(".check__operator").text()).toBe("existe");
    expect(failure?.get(".check__message").text()).toBe("en-tête absent de la réponse");
    expect(app?.get(".check--ok .check__mark").text()).toBe("✓");
    // Ligne d'état : le verdict mène à l'onglet Assertions.
    expect(app?.get(".result__verdict").text()).toBe("✕ 1 assertion en échec");
  });

  it("DE10, E6 : l'échec s'affiche une fois, plus de panneau sous le corps", async () => {
    await sendFailing();
    await click(app as AppWrapper, ".result__tab", "Corps");
    expect(app?.find("details.failures").exists()).toBe(false);
    expect(app?.find(".check--ko").exists()).toBe(false);
    // Le verdict rouvre l'onglet Assertions.
    await click(app as AppWrapper, ".result__verdict");
    expect(app?.findAll(".check--ko")).toHaveLength(1);
  });

  it("ER3 : ignore l'échec pour ce résultat, sans toucher à la requête (VT2)", async () => {
    const { core } = await sendFailing();
    await click(app as AppWrapper, ".check__link", "Ignorer pour ce résultat");
    expect(core.calls.find((c) => c.cmd === "result_ignore_check")?.args).toMatchObject({
      path: "Clients/creer.yml",
      check: "location",
    });
    expect(app?.find(".check--ko").exists()).toBe(false);
    expect(app?.get(".check--ignored").text()).toContain("ignorée pour ce résultat");
    expect(app?.get(".result__verdict").text()).toBe("✓ 2 assertions");
    const saved = core.workbench.requests.get("Clients/creer.yml");
    expect(saved?.assertions.some((a) => a.target === "headers.Location")).toBe(true);
    // Le statut de la requête suit dans la barre latérale.
    const row = app?.findAll('[role="treeitem"]').find((r) => r.text().includes("Créer"));
    expect(row?.get(".row__status").text()).toContain("✓");
  });

  it("retire l'assertion de la requête, et « Annuler » la remet à sa place (VT3, X11)", async () => {
    const { core } = await sendFailing();
    await click(app as AppWrapper, ".check__link", "Retirer");
    expect(app?.find(".check--ko").exists()).toBe(false);
    expect(app?.get(".toast__message").text()).toBe(
      "Assertion headers.Location retirée de la requête.",
    );
    await new Promise((resolve) => setTimeout(resolve, AUTOSAVE_MS + 50));
    await flushPromises();
    const saves = () => core.calls.filter((c) => c.cmd === "request_save");
    let last = saves().at(-1)?.args.request as RequestDoc | undefined;
    expect(last?.assertions.map((a) => a.target)).toEqual(["responseTime"]);
    await click(app as AppWrapper, ".toast__action", "Annuler");
    await new Promise((resolve) => setTimeout(resolve, AUTOSAVE_MS + 50));
    await flushPromises();
    last = saves().at(-1)?.args.request as RequestDoc | undefined;
    expect(last?.assertions.map((a) => a.target)).toEqual(["responseTime", "headers.Location"]);
    // Le résultat affiché ne l'ignore plus : l'échec compte de nouveau (E6, X11).
    expect(core.calls.find((c) => c.cmd === "result_unignore_check")?.args).toMatchObject({
      path: "Clients/creer.yml",
      check: "location",
    });
    expect(app?.get(".check--ko .check__target").text()).toBe("headers.Location");
    expect(app?.get(".result__verdict").text()).toBe("✕ 1 assertion en échec");
  });

  it("la conformité au contrat et les tests d'un script s'ignorent sans se retirer", async () => {
    const opened = await openProject((c) => {
      c.workbench.nextSend = okOutcome({
        passed: false,
        assertions: [
          {
            id: "contrat",
            target: "contrat",
            passed: false,
            message: "le corps ne suit pas le schéma",
            actual: null,
            ignored: false,
          },
          {
            id: "script-0-0",
            target: "script",
            passed: false,
            message: "« total positif » : en échec",
            actual: "total positif",
            ignored: false,
          },
        ],
      });
    });
    app = opened.app;
    await click(app, '[role="treeitem"]', "Créer");
    await app.get(".editor__line").trigger("submit");
    await flushPromises();
    const rows = app.findAll(".check--ko");
    expect(rows.map((r) => r.get(".check__target").text())).toEqual([
      "Conformité au contrat",
      "total positif",
    ]);
    for (const row of rows) {
      // Ni « Retirer » : elles ne sont pas écrites dans la requête (R8).
      expect(row.findAll(".check__link").map((b) => b.text())).toEqual([
        "Ignorer pour ce résultat",
        "Créer une anomalie",
      ]);
    }
  });

  it("le bouton se déclenche au clavier et l'origine s'affiche (VT4)", async () => {
    await sendFailing();
    const ignore = app
      ?.findAll(".check__link")
      .find((b) => b.text() === "Ignorer pour ce résultat");
    expect(ignore?.element.tagName).toBe("BUTTON");
    expect(ignore?.attributes("aria-label")).toBe("Ignorer headers.Location pour ce résultat");
    await click(app as AppWrapper, '.editor [role="tab"]', "Assertions");
    const origins = app?.findAll(".assertion__origin").map((o) => o.text());
    expect(origins).toEqual(["par défaut", "manuelle"]);
  });
});
