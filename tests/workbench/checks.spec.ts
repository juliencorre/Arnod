/**
 * Assertions en échec (`docs/plan-fin-premier-usage.md`, VT1 à VT4 ; `docs/plan-requete-allegee.md`,
 * R6, RA7, RA8) : en bandes dans la réponse, et sur leur ligne dans l'onglet « Assertions » (règles
 * R7 et R8 testées dans le cœur).
 */
import { clearMocks } from "@tauri-apps/api/mocks";
import { type DOMWrapper, flushPromises } from "@vue/test-utils";
import { afterEach, describe, expect, it } from "vitest";

import { AUTOSAVE_MS } from "@/stores/workbench";
import type { RequestDoc } from "@/types/ipc";

import { newRequest, okOutcome } from "../fakeWorkbench";
import type { AppWrapper } from "../mountApp";
import { click, openProject, openResponseTab } from "./helpers";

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

/** L'assertion en échec de la liste (✕), sous l'onglet « Assertions » de la réponse. */
function failed(): Omit<DOMWrapper<Element>, "exists"> {
  if (!app) throw new Error("application non montée");
  return app.get(".assertion--ko");
}

describe("assertions en échec (VT1 à VT4 ; docs/plan-requete-allegee.md, R6, RA7, RA8)", () => {
  it("R6 : la réponse reste ouverte ; une bande dit l'échec, l'onglet le compte (VT1)", async () => {
    await sendFailing();
    const page = app as AppWrapper;
    expect(page.get('.result__tab[aria-selected="true"]').text()).toBe("Réponse");
    const tab = page.findAll(".result__tab")[1];
    expect(tab?.get(".tab-row__count--ko").text()).toBe("✕ 1/2");
    // Le compteur se lit en mots pour un lecteur d'écran.
    expect(tab?.get(".visually-hidden").text()).toBe("1 en échec sur 2");
    // La bande : l'attendu à gauche, ce que la réponse a donné à droite, avant le corps.
    const bands = page.findAll(".received__failure");
    expect(bands).toHaveLength(1);
    expect(bands[0]?.element.tagName).toBe("BUTTON");
    expect(bands[0]?.get(".received__expected").text()).toBe("headers.Location existe");
    expect(bands[0]?.get(".received__got").text()).toBe("en-tête absent de la réponse");
    expect(page.find(".response .code").exists()).toBe(true);
    // Elle mène à la liste, où la ligne en échec porte son message.
    await click(page, ".received__failure");
    expect(page.get('.result__tab[aria-selected="true"]').text()).toContain("Assertions");
    expect(failed().get(".assertion__mark").text()).toBe("✕");
    const target = failed().get<HTMLInputElement>(".assertion__target");
    expect(target.element.value).toBe("headers.Location");
    expect(failed().get(".check__message").text()).toBe("en-tête absent de la réponse");
    expect(page.get(".assertion--ok .assertion__mark").text()).toBe("✓");
  });

  it("DE10 : une seule liste d'assertions, dans la réponse ; l'échec y est une fois", async () => {
    await sendFailing();
    const page = app as AppWrapper;
    expect(page.find("details.failures").exists()).toBe(false);
    expect(page.find(".assertion--ko").exists()).toBe(false);
    expect(page.findAll(".editor__tab").map((t) => t.text())).not.toContain("Assertions");
    await openResponseTab(page, "Assertions");
    expect(page.findAll(".assertion--ko")).toHaveLength(1);
    expect(page.find(".received__failure").exists()).toBe(false);
  });

  it("au-delà de trois échecs, une ligne dit combien il en reste", async () => {
    const targets = ["body.id", "body.status", "body.total", "body.currency", "headers.Location"];
    const opened = await openProject((c) => {
      c.workbench.requests.set(
        "Clients/creer.yml",
        newRequest("Créer", {
          method: "POST",
          assertions: targets.map((target, index) => ({
            id: `x${String(index)}`,
            target,
            operator: "exists",
            value: null,
            origin: "manual",
            enabled: true,
          })),
        }),
      );
      c.workbench.nextSend = okOutcome({
        passed: false,
        assertions: targets.map((target, index) => ({
          id: `x${String(index)}`,
          target,
          passed: false,
          message: "valeur absente de la réponse",
          actual: null,
          ignored: false,
        })),
      });
    });
    app = opened.app;
    await click(app, '[role="treeitem"]', "Créer");
    await app.get(".editor__line").trigger("submit");
    await flushPromises();
    expect(app.findAll(".received__failure")).toHaveLength(3);
    expect(app.get(".received__others").text()).toBe("Voir 2 autres échecs");
    await click(app, ".received__others");
    expect(app.findAll(".assertion--ko")).toHaveLength(5);
  });

  it("ER3 : ignore l'échec pour ce résultat, sans toucher à la requête (VT2)", async () => {
    const { core } = await sendFailing();
    const page = app as AppWrapper;
    await openResponseTab(page, "Assertions");
    await click(page, ".check__link", "Ignorer pour ce résultat");
    expect(core.calls.find((c) => c.cmd === "result_ignore_check")?.args).toMatchObject({
      path: "Clients/creer.yml",
      check: "location",
    });
    expect(page.find(".assertion--ko").exists()).toBe(false);
    expect(page.get(".assertion--ignored").text()).toContain("ignorée pour ce résultat");
    expect(page.get(".tab-row__count--ok").text()).toBe("✓ 1");
    const saved = core.workbench.requests.get("Clients/creer.yml");
    expect(saved?.assertions.some((a) => a.target === "headers.Location")).toBe(true);
    // Le statut de la requête suit dans la barre latérale.
    const row = page.findAll('[role="treeitem"]').find((r) => r.text().includes("Créer"));
    expect(row?.get(".row__status").text()).toContain("✓");
    // Plus rien n'est en échec : la bande a quitté la réponse.
    await openResponseTab(page, "Réponse");
    expect(page.find(".received__failure").exists()).toBe(false);
  });

  it("× retire l'assertion de la requête, et « Annuler » la remet à sa place (VT3, X11)", async () => {
    const { core } = await sendFailing();
    const page = app as AppWrapper;
    await openResponseTab(page, "Assertions");
    await click(page, `[aria-label="Supprimer l'assertion 2"]`);
    expect(page.find(".assertion--ko").exists()).toBe(false);
    // Le focus reste dans la liste, sur la ligne voisine.
    expect(document.activeElement?.getAttribute("aria-label")).toBe("Cible de l'assertion 1");
    expect(page.get(".toast__message").text()).toBe(
      "Assertion headers.Location retirée de la requête.",
    );
    await new Promise((resolve) => setTimeout(resolve, AUTOSAVE_MS + 50));
    await flushPromises();
    const saves = () => core.calls.filter((c) => c.cmd === "request_save");
    let last = saves().at(-1)?.args.request as RequestDoc | undefined;
    expect(last?.assertions.map((a) => a.target)).toEqual(["responseTime"]);
    await click(page, ".toast__action", "Annuler");
    await new Promise((resolve) => setTimeout(resolve, AUTOSAVE_MS + 50));
    await flushPromises();
    last = saves().at(-1)?.args.request as RequestDoc | undefined;
    expect(last?.assertions.map((a) => a.target)).toEqual(["responseTime", "headers.Location"]);
    // Le résultat affiché ne l'ignore plus : l'échec compte de nouveau (E6, X11).
    expect(core.calls.find((c) => c.cmd === "result_unignore_check")?.args).toMatchObject({
      path: "Clients/creer.yml",
      check: "location",
    });
    const target = failed().get<HTMLInputElement>(".assertion__target");
    expect(target.element.value).toBe("headers.Location");
    expect(page.get(".tab-row__count--ko").text()).toBe("✕ 1/2");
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
    await openResponseTab(app, "Assertions");
    const rows = app.findAll(".assertion--ko");
    expect(rows.map((r) => r.get(".assertion__text").text().replace(/\s+/g, " "))).toEqual([
      "Conformité au contrat",
      "total positif test du script",
    ]);
    for (const row of rows) {
      // Ni champ ni × : elles ne sont pas écrites dans la requête (R8).
      expect(row.find("input").exists()).toBe(false);
      expect(row.findAll("button").map((b) => b.text())).toEqual([
        "Ignorer pour ce résultat",
        "Créer une anomalie",
      ]);
    }
  });

  it("le bouton se déclenche au clavier et l'origine se lit au survol de la cible (VT4)", async () => {
    await sendFailing();
    const page = app as AppWrapper;
    await openResponseTab(page, "Assertions");
    const ignore = page
      .findAll(".check__link")
      .find((b) => b.text() === "Ignorer pour ce résultat");
    expect(ignore?.element.tagName).toBe("BUTTON");
    expect(ignore?.attributes("aria-label")).toBe("Ignorer pour ce résultat : headers.Location");
    expect(page.findAll(".assertion__target").map((t) => t.attributes("title"))).toEqual([
      "Assertion par défaut",
      "Assertion manuelle",
    ]);
  });
});
