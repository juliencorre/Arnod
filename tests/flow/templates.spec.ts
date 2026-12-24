/**
 * Dossiers et templates (docs/plan-v4.md, lots E à G) : Avant / Après (4.7-c), propriétés
 * (4.8-a), créer un template depuis un dossier (4.8-b), le template (4.8-c), son utilisation
 * (4.8-d), le transfert d'un endpoint (3.2-d) et « Plus » (1.2-d bis), sur le faux cœur.
 */
import { clearMocks } from "@tauri-apps/api/mocks";
import { flushPromises } from "@vue/test-utils";
import { afterEach, describe, expect, it } from "vitest";

import type { FakeCore } from "../fakeCore";
import { newRequest } from "../fakeWorkbench";
import type { AppWrapper } from "../mountApp";
import { click, openProject } from "../workbench/helpers";

let app: AppWrapper | undefined;

/** Application montée par le test en cours. */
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

/** « v2 » : une requête libre et un sous-dossier, comme 4.7-c. */
async function openFolder(setup?: (core: FakeCore) => void): Promise<FakeCore> {
  let core: FakeCore;
  ({ app, core } = await openProject((c) => {
    c.workbench.folders.add("v2");
    c.workbench.folders.add("v2/cas");
    c.workbench.requests.set("v2/lister.yml", newRequest("Lister les commandes"));
    c.workbench.requests.set("v2/cas/e404.yml", newRequest("Erreur 404"));
    c.workbench.folderVars.set("v2", [["devise", "EUR"]]);
    setup?.(c);
  }));
  await click(app, '[role="treeitem"]', "v2");
  return core;
}

describe("Avant / Après d'un dossier (4.7-c)", () => {
  it("ajoute une requête « Avant le dossier » ; elle quitte l'arborescence (R14)", async () => {
    const core = await openFolder();
    // T12 : Avant / Après dans son onglet ; une phase vide est un bouton, qui choisit la nature.
    await click(page(), ".folder__view", "Avant / Après");
    expect(page().findAll(".hooks__phase")).toHaveLength(0);
    await click(page(), ".hooks__new", "+ Avant le dossier");
    await click(page(), '[role="menuitem"]', "Requête");
    expect(page().get(".hooks__phase").text()).toContain("une fois, au début de v2");
    expect(core.calls.find((c) => c.cmd === "hooks_add_step")?.args).toMatchObject({
      path: "v2",
      phase: "beforeAll",
      kind: "request",
    });
    expect(
      page()
        .findAll(".hooks__row")
        .map((r) => r.text()),
    ).toEqual([expect.stringContaining("Nouvelle requête")]);
    // La requête de l'étape n'est plus une ligne du référentiel.
    const rows = page()
      .findAll('[role="treeitem"]')
      .map((r) => r.text());
    expect(rows.some((r) => r.includes("Nouvelle requête"))).toBe(false);
  });
});

describe("propriétés d'un dossier (4.8-a)", () => {
  it("montre leur origine et en ajoute une, définie ici", async () => {
    const core = await openFolder();
    await click(page(), ".folder__view", "Propriétés");
    const table = page().get('[aria-label="Propriétés du dossier"]');
    expect(table.text()).toContain("devise");
    expect(table.text()).toContain("défini ici");
    expect(table.text()).toContain("environnement Local");
    await click(page(), ".props button", "+ Propriété");
    await page().get('[aria-label="Nom de la propriété"]').setValue("montant");
    await page().get('[aria-label="Valeur de la propriété"]').setValue("129.90");
    await click(page(), ".props button", "Ajouter");
    expect(core.calls.filter((c) => c.cmd === "folder_set_properties").at(-1)?.args).toMatchObject({
      path: "v2",
      properties: [
        { name: "devise", value: "EUR" },
        { name: "montant", value: "129.90" },
      ],
    });
  });
});

describe("templates (4.8-b à 4.8-d)", () => {
  it("crée un template du dossier, l'ouvre et remplace le dossier par une utilisation", async () => {
    const core = await openFolder();
    // T14 : « Créer un template de ce dossier » est dans le « ⋯ » de la barre.
    await click(page(), '.folder [aria-label="Actions du dossier v2"]');
    await click(page(), '[role="menuitem"]', "Créer un template de ce dossier");
    await flushPromises();
    const dialog = page().get(".tpl");
    expect(dialog.text()).toContain("devise");
    expect(dialog.text()).toContain("propriété du dossier");
    await click(page(), ".tpl button", "Créer le template");
    expect(core.calls.find((c) => c.cmd === "template_create")?.args).toMatchObject({
      folder: "v2",
      name: "v2",
      replace: true,
      params: [{ name: "devise", default: "EUR" }],
    });
    // Le template s'ouvre ; la barre latérale gagne la section « Templates » (R21).
    await new Promise((resolve) => setTimeout(resolve, 20));
    await flushPromises();
    expect(page().get(".template .page-bar__title").text()).toBe("v2");
    // Son onglet porte sa marque, pas celle d'un dossier (docs/plan-meme-barre.md, MB12).
    const mark = '[role="tab"][aria-selected="true"] .zone__badge';
    expect(page().get(mark).text()).toBe("◇");
    expect(page().get(".template .page-bar__crumbs").text()).toBe("Templates ›");
    expect(page().get(".template").text()).toContain("Utilisations 1");
    expect(page().find(".template .page-bar .button--primary").text()).toBe(
      "Utiliser dans un dossier…",
    );
    expect(page().find(".templates").exists()).toBe(true);
    // Le dossier d'origine est une utilisation : on n'y règle que les valeurs.
    await click(page(), '[role="treeitem"]', "v2");
    expect(page().get(".instance .fact").text()).toContain("◇ Template v2");
    expect(page().get(".instance .page-bar .button--primary").text()).toBe("▶ Exécuter");
    await page().get('[aria-label="Valeur de devise"]').setValue("USD");
    await page().get('[aria-label="Valeur de devise"]').trigger("change");
    await flushPromises();
    expect(core.calls.find((c) => c.cmd === "template_set_values")?.args).toMatchObject({
      path: "v2",
      values: { devise: "USD" },
    });
  });

  it("« Copier vers… » d'un template : une utilisation ici ou une copie, jamais Templates", async () => {
    const core = await openFolder();
    await click(page(), '.folder [aria-label="Actions du dossier v2"]');
    await click(page(), '[role="menuitem"]', "Créer un template de ce dossier");
    await flushPromises();
    await click(page(), ".tpl button", "Créer le template");
    await new Promise((resolve) => setTimeout(resolve, 20));
    await flushPromises();
    await click(page(), ".template .page-bar__more", "⋯");
    await click(page(), '[role="menuitem"]', "Copier vers…");
    await flushPromises();
    const dialog = page().get(".folder-transfer");
    const places =
      dialog
        .findAll("select")[1]
        ?.findAll("option")
        .map((o) => o.text()) ?? [];
    // L'utilisation « v2 » n'est pas une place ; « Templates » non plus.
    expect(places).toEqual(["Référentiel de tests (racine)"]);
    expect(dialog.findAll("button").map((b) => b.text())).toEqual([
      "Annuler",
      "Copier",
      "Utiliser ici",
    ]);
    await click(page(), ".folder-transfer button", "Copier");
    await flushPromises();
    expect(core.calls.find((c) => c.cmd === "transfer_folder")?.args).toMatchObject({
      kind: "fromTemplate",
      folder: "",
      mode: "copy",
    });
  });

  it("transfère un endpoint vers les templates : les valeurs cochées deviennent des paramètres (3.2-d)", async () => {
    let core;
    ({ app, core } = await openProject((c) => {
      c.workbench.requests.set(
        "commande.yml",
        newRequest("Commande simple", {
          method: "POST",
          contract: { file: "contracts/commandes.yaml", operation: "POST /orders" },
          body: {
            kind: "json",
            variants: [
              {
                title: "",
                content:
                  '{"customerId":"cus_31","items":[{"sku":"TSH","qty":2}],"coupon":"BIENVENUE"}',
                form: [],
                parts: [],
                file: "",
                contentType: "",
              },
            ],
            selected: 0,
            other: "",
          },
        }),
      );
    }));
    await click(app, '[role="treeitem"]', "Commande simple");
    // 3.2-c : le transfert part du menu ⋯ de la requête liée.
    await click(app, ".editor__menu");
    await click(app, '[role="menuitem"]', "Transférer vers les templates…");
    await flushPromises();
    const rows = app
      .findAll(".transfer-template__literal")
      .map((r) => r.text().replace(/\s+/g, ""));
    expect(rows).toEqual([
      "customerIdcus_31devientunparamètre",
      "skuTSHdevientunparamètre",
      "qty2devientunparamètre",
      "couponBIENVENUErestefixe",
    ]);
    await app.get(".transfer-template").trigger("submit");
    await flushPromises();
    expect(core.calls.find((c) => c.cmd === "template_from_request")?.args).toMatchObject({
      path: "commande.yml",
      params: ["customerId", "sku", "qty"],
    });
  });
});

describe("« Plus » (1.2-d bis)", () => {
  it("propose Templates avec sa raison d'être ; « Afficher » garde la section affichée", async () => {
    let core;
    ({ app, core } = await openProject());
    const toggle = app.get('[aria-label="Plus, 6 sections de boutique-tests"]');
    await toggle.trigger("click");
    expect(app.get(".more__list").text()).toContain("Des modèles de requêtes et de tests");
    await click(app, ".more__list button", "Afficher");
    expect(core.calls.find((c) => c.cmd === "sections_show")?.args).toMatchObject({
      section: "templates",
      shown: true,
    });
    expect(app.find(".templates").exists()).toBe(true);
    // « Mocks » (V5 lot D), « Produits et versions », « Exigences », « Campagnes » et
    // « Anomalies » (V7) restent dans « Plus ».
    expect(app.find('[aria-label="Plus, 5 sections de boutique-tests"]').exists()).toBe(true);
  });
});
