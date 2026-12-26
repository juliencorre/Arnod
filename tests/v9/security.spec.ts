/**
 * V9 lot C : tests de sécurité (docs/plan-v9.md, SE1, SE2, R5, R6 ; écrans 3.6-a et 3.6-b), sur le faux
 * cœur. Les contrôles eux-mêmes (requêtes envoyées, jugement, nettoyage) sont testés côté Rust
 * (`core/src/security/tests.rs`).
 */
import { clearMocks } from "@tauri-apps/api/mocks";
import { flushPromises } from "@vue/test-utils";
import { afterEach, describe, expect, it } from "vitest";

import { MARKS, SEVERITIES } from "@/lib/security";

import { barAction } from "../contracts/helpers";
import type { FakeCore } from "../fakeCore";
import { PETSTORE_SOURCE } from "../fakeContracts";
import { boutique } from "../fakeRecette";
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

const op = (method: string, path: string) => ({
  key: `${method} ${path}`,
  method,
  path,
  summary: null,
  tag: null,
});

async function open(
  seed: (c: FakeCore) => void = () => undefined,
): Promise<{ app: AppWrapper; core: FakeCore }> {
  const opened = await openProject((c) => {
    c.contracts.files.set("contracts/commandes.yaml", {
      name: "API Commandes",
      version: "2.5.0",
      source: PETSTORE_SOURCE,
      operations: [
        op("POST", "/orders"),
        op("GET", "/orders/{id}"),
        op("GET", "/orders"),
        op("GET", "/health"),
      ],
    });
    c.recette.products[BOUTIQUE_TESTS] = [boutique()];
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

async function openSecurity(app: AppWrapper): Promise<void> {
  await click(app, ".contract-row__main", "API Commandes");
  await barAction(app, "Sécurité…");
}

describe("libellés de la sécurité", () => {
  it("marques et gravités", () => {
    expect(MARKS.failed).toEqual({ glyph: "✕", text: "constat" });
    expect(MARKS.passed.glyph).toBe("✓");
    expect(SEVERITIES.high).toBe("Haute");
  });
});

describe("3.6-a : contrôles tirés du contrat", () => {
  it("natures, nombres, décocher change le total", async () => {
    const { app } = await open();
    await openSecurity(app);
    const main = app.find("main .sec");
    expect(main.find(".page-bar__crumbs").text()).toBe("API Commandes ›");
    expect(main.find(".page-bar__title").text()).toBe("Sécurité");
    const kinds = main.findAll(".sec__kind");
    expect(kinds.map((k) => k.find(".sec__kind-text span").text())).toEqual([
      "Accès sans jeton",
      "Jeton invalide ou expiré",
      "En-têtes de sécurité",
      "Injections",
      "Accès à la ressource d'un autre",
    ]);
    // 3 + 3 + 3 + 2 + 1
    expect(main.find(".page-bar").text()).toContain("12 contrôles tirés du contrat");
    await click(app, "main .sec .page-bar button", "Lancer 12 contrôles");
    expect(app.find("main .sec .page-bar").text()).toContain("2 constats sur 12 contrôles");
    await click(app, "main .sec .page-bar button", "Choisir les contrôles");
    await app.findAll("main .sec__kind input")[3]?.setValue(false);
    expect(app.text()).toContain("Lancer 10 contrôles");
  });
});

describe("3.6-b : résultats", () => {
  it("constats d'abord, échange, anomalie préremplie (SE2, R6)", async () => {
    const { app, core } = await open();
    await openSecurity(app);
    await click(app, "main .sec .page-bar button", "Lancer 12 contrôles");
    const rows = app.findAll("main .sec__row");
    expect(rows.map((r) => r.find(".sec__name").text())).toEqual([
      "En-têtes de sécurité",
      "Accès à la ressource d'un autre",
      "Accès sans jeton",
      "Jeton invalide ou expiré",
      "Injections",
    ]);
    expect(rows[1]?.find(".sec__target").text()).toBe("GET /orders/{id}");
    expect(rows[1]?.find(".sec__severity").text()).toBe("Haute");
    expect(app.text()).toContain("1 ressource créée a été supprimée");
    // L'échange du premier constat est montré.
    expect(app.find('main [aria-label="Échange"]').text()).toContain("En-têtes de la réponse");
    expect(app.find("main .sec__exchange").text()).not.toContain("X-Content-Type-Options");

    const create = rows[1]?.find(".sec__action button");
    expect(create?.text()).toBe("Créer une anomalie");
    await create?.trigger("click");
    await flushPromises();
    const d = app.findAll("dialog[open]").find((x) => x.text().includes("Nouvelle anomalie"));
    expect(d).toBeDefined();
    expect(d?.text()).toContain("Sécurité · API Commandes");
    expect(core.calls.find((c) => c.cmd === "security_anomaly_proposal")?.args).toMatchObject({
      kind: "idor",
    });
  });

  it("environnement protégé : confirmation avant d'envoyer (R5)", async () => {
    const { app, core } = await open((c) => {
      const env = c.workbench.envs[0];
      if (env) env.protected = true;
    });
    await openSecurity(app);
    expect(app.find("main .page__notice").text()).toContain("est protégé");
    await click(app, "main .sec .page-bar button", "Lancer 12 contrôles");
    expect(app.find("main .sec__confirm").exists()).toBe(true);
    expect(app.findAll("main .sec__row")).toHaveLength(0);
    await click(app, "main .sec__confirm button", "Lancer quand même");
    expect(app.findAll("main .sec__row")).toHaveLength(5);
    const runs = core.calls.filter((c) => c.cmd === "security_run");
    expect(runs.map((c) => c.args.confirmed)).toEqual([false, true]);
  });

  it("exporter en HTML", async () => {
    const { app, core } = await open();
    await openSecurity(app);
    await click(app, "main .sec .page-bar button", "Lancer 12 contrôles");
    await app.find('[aria-label="Actions sur les contrôles de sécurité"]').trigger("click");
    await click(app, '[role="menuitem"]', "Exporter");
    await click(app, '.menu__list--sub [role="menuitem"]', "HTML");
    expect(core.security.exported).toBe("html");
  });
});
