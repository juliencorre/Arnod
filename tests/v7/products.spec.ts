/**
 * V7 lot A : produits et versions métier (docs/plan-v7.md, PV1 à PV3, écrans 6.1-a à 6.1-c),
 * sur le faux cœur : section « Produits et versions » de la barre latérale, onglet d'un produit
 * (versions ordonnées, ⋮⋮, « Renommer »), « Nouvelle version », onglet d'une version (position,
 * « Marquer livrée », ce qui s'applique) et version métier d'un test. Les règles sont testées
 * côté Rust (`core/src/recette/tests.rs`).
 */
import { clearMocks } from "@tauri-apps/api/mocks";
import { type DOMWrapper, flushPromises } from "@vue/test-utils";
import { afterEach, describe, expect, it } from "vitest";

import {
  contractLabel,
  currentVersion,
  nextNumber,
  shortDate,
  versionDates,
  versionPosition,
} from "@/lib/recette";

import type { FakeCore } from "../fakeCore";
import { boutique } from "../fakeRecette";
import { BOUTIQUE_TESTS } from "../fixtures";
import { type AppWrapper } from "../mountApp";
import { openProject } from "../workbench/helpers";

let wrapper: AppWrapper | undefined;

afterEach(() => {
  wrapper?.unmount();
  wrapper = undefined;
  clearMocks();
  document.body.innerHTML = "";
});

async function withProducts(
  seed = true,
  setup?: (core: FakeCore) => void,
): Promise<{ app: AppWrapper; core: FakeCore }> {
  const opened = await openProject((c) => {
    if (seed) c.recette.products[BOUTIQUE_TESTS] = [boutique()];
    setup?.(c);
  });
  wrapper = opened.app;
  await flushPromises();
  return opened;
}

async function clickRow(app: AppWrapper, selector: string, text: string): Promise<void> {
  const found = app.findAll(selector).find((b) => b.text().trim().startsWith(text));
  if (!found) throw new Error(`« ${text} » introuvable dans ${selector}`);
  await found.trigger("click");
  await flushPromises();
}

/** Titre de la page : le champ d'un produit, qui se renomme sur place, ou celui d'une version. */
function title(app: AppWrapper): string {
  const field = app.find<HTMLInputElement>(".product .page-bar__title input");
  return field.exists() ? field.element.value : app.get(".product .page-bar__title").text();
}

/** Une commande du « ⋯ » de la page. */
async function fromMenu(app: AppWrapper, label: string): Promise<void> {
  await app.get(".product .page-bar__more").trigger("click");
  await clickRow(app, '[role="menuitem"]', label);
}

/** Appuie sur `key`, qui retire le champ : un navigateur envoie alors `blur`, happy-dom non. */
async function pressAndRemove(input: DOMWrapper<Element>, key: string): Promise<void> {
  await input.trigger("keydown", { key });
  input.element.dispatchEvent(new FocusEvent("blur"));
  await flushPromises();
}

function rows(app: AppWrapper): string[] {
  return app.findAll(".product__table tbody tr").map((tr) => tr.find(".product__number").text());
}

describe("produits et versions : affichage (pur)", () => {
  const product = boutique();

  it("les dates disent validée, livrée ou l'échéance (6.1-a)", () => {
    const [v1, v2, , v3] = product.versions;
    expect(v1 && versionDates(v1)).toBe("livrée le 20/09");
    expect(v2 && versionDates(v2)).toBe("validée le 12/10 · livrée le 20/10");
    expect(v3 && versionDates(v3)).toBe("échéance 15/11");
    expect(shortDate("2026-12-13")).toBe("13/12");
  });

  it("un contrat se lit par son nom et sa version", () => {
    expect(contractLabel({ file: "contracts/commandes.yaml", version: "2.4.0" })).toBe(
      "commandes v2.4.0",
    );
    expect(contractLabel({ file: "contracts/paiements.wsdl", version: "" })).toBe("paiements");
  });

  it("la position se lit sur la liste (R2) et le numéro suivant est proposé", () => {
    expect(versionPosition(product, "boutique-v3")).toBe("après Lot remboursement · avant v3.1");
    expect(versionPosition(product, "boutique-v1")).toBe("avant v2");
    expect(nextNumber(product)).toBe("v3.2");
    expect(nextNumber({ id: "x", name: "X", versions: [] })).toBe("v1");
  });

  it("la version proposée d'abord est celle en cours, sinon la dernière", () => {
    expect(currentVersion(product)?.id).toBe("boutique-v3");
    const planned = product.versions.map((v) => ({ ...v, state: "planned" as const }));
    expect(currentVersion({ ...product, versions: planned })?.id).toBe(planned.at(-1)?.id);
    expect([currentVersion({ ...product, versions: [] }), currentVersion(null)]).toEqual([
      null,
      null,
    ]);
  });
});

describe("produits et versions : barre latérale (PV1)", () => {
  it("la section liste les produits et leurs versions dans l'ordre, avec leur état", async () => {
    const { app } = await withProducts();
    const section = app.find("section.products");
    expect(section.find(".section-head").text()).toContain("Produits et versions");
    const versions = section
      .findAll(".products__row--version")
      .map((r) => r.text().replace(/\s+/g, " "));
    expect(versions).toEqual([
      "v1 livrée",
      "v2 livrée",
      "Lot remboursement livrée",
      "v3 en cours",
      "v3.1 prévue",
    ]);
    // Le chevron replie le produit.
    await section.find(".products__chevron").trigger("click");
    expect(section.findAll(".products__row--version")).toHaveLength(0);
  });

  it("la section est proposée par « Plus » tant qu'aucun produit n'existe", async () => {
    const { app } = await withProducts(false);
    expect(app.find("section.products").exists()).toBe(false);
    const more = app.text();
    expect(more).toContain("Plus");
  });

  it("« + » nomme un produit sur place ; il s'ouvre dans un onglet", async () => {
    const { app, core } = await withProducts();
    await app.find(".products__tool").trigger("click");
    await flushPromises();
    const input = app.find(".products__new input");
    await input.setValue("Back-office");
    await input.trigger("keydown", { key: "Enter" });
    await flushPromises();
    expect(core.recette.products[BOUTIQUE_TESTS]?.map((p) => p.name)).toEqual([
      "Boutique",
      "Back-office",
    ]);
    expect(title(app)).toBe("Back-office");
    expect(app.text()).toContain("Aucune version métier");
  });

  // docs/plan-creer-en-glissant.md, CG8 : Entrée ou Échap retire le champ, et le navigateur lui
  // envoie alors `blur`, qui validait une seconde fois.
  it("CG8 : Entrée crée le produit une seule fois, sans « existe déjà »", async () => {
    const { app, core } = await withProducts();
    await app.find(".products__tool").trigger("click");
    await flushPromises();
    const input = app.find(".products__new input");
    await input.setValue("Back-office");
    await pressAndRemove(input, "Enter");
    expect(core.calls.filter((c) => c.cmd === "recette_product_create")).toHaveLength(1);
    expect(core.recette.products[BOUTIQUE_TESTS]?.map((p) => p.name)).toEqual([
      "Boutique",
      "Back-office",
    ]);
    expect(app.text()).not.toContain("existe déjà");
  });

  it("CG8 : Échap ne crée aucun produit", async () => {
    const { app, core } = await withProducts();
    await app.find(".products__tool").trigger("click");
    await flushPromises();
    const input = app.find(".products__new input");
    await input.setValue("Back-office");
    await pressAndRemove(input, "Escape");
    expect(app.find(".products__new").exists()).toBe(false);
    expect(core.recette.products[BOUTIQUE_TESTS]?.map((p) => p.name)).toEqual(["Boutique"]);
  });

  it("CG8 : quitter le champ crée le produit nommé, comme avant", async () => {
    const { app, core } = await withProducts();
    await app.find(".products__tool").trigger("click");
    await flushPromises();
    const input = app.find(".products__new input");
    await input.setValue("Back-office");
    await input.trigger("blur");
    await flushPromises();
    expect(core.recette.products[BOUTIQUE_TESTS]?.map((p) => p.name)).toEqual([
      "Boutique",
      "Back-office",
    ]);
  });

  it("un nom déjà pris est refusé par une notification", async () => {
    const { app } = await withProducts();
    await app.find(".products__tool").trigger("click");
    await flushPromises();
    const input = app.find(".products__new input");
    await input.setValue("boutique");
    await input.trigger("keydown", { key: "Enter" });
    await flushPromises();
    expect(document.body.textContent).toContain("Le produit « boutique » existe déjà.");
  });
});

describe("produits et versions : un produit (6.1-a)", () => {
  it("montre les versions ordonnées : libellé, état, dates, contrats", async () => {
    const { app } = await withProducts();
    await clickRow(app, ".products__row--product", "Boutique");
    expect(title(app)).toBe("Boutique");
    expect(app.get(".product .page-bar").text()).toContain("5 versions métier");
    expect(rows(app)).toEqual(["v1", "v2", "Lot remboursement", "v3", "v3.1"]);
    const v2 = app.findAll(".product__table tbody tr")[1];
    expect(v2?.text()).toContain("Commande en ligne");
    expect(v2?.text()).toContain("validée le 12/10 · livrée le 20/10");
    expect(v2?.text()).toContain("commandes v2.0.0");
    expect(v2?.text()).toContain("paiements v1.0.0");
  });

  it("⋮⋮ déplace une version au clavier (R2) ; le cœur garde l'ordre", async () => {
    const { app, core } = await withProducts();
    await clickRow(app, ".products__row--product", "Boutique");
    const handle = app.findAll(".product__handle")[3];
    await handle?.trigger("keydown", { key: "ArrowUp" });
    await flushPromises();
    expect(rows(app)).toEqual(["v1", "v2", "v3", "Lot remboursement", "v3.1"]);
    expect(core.recette.products[BOUTIQUE_TESTS]?.[0]?.versions.map((v) => v.number)).toEqual([
      "v1",
      "v2",
      "v3",
      "Lot remboursement",
      "v3.1",
    ]);
    // La poignée garde le focus pour enchaîner.
    expect(document.activeElement?.getAttribute("data-id")).toBe("boutique-v3");
  });

  it("« Renommer » place le curseur dans le titre ; Entrée le valide", async () => {
    const { app, core } = await withProducts();
    await clickRow(app, ".products__row--product", "Boutique");
    await fromMenu(app, "Renommer");
    const input = app.get(".product .page-bar__title input");
    expect(document.activeElement).toBe(input.element);
    await input.setValue("Boutique en ligne");
    await input.trigger("keydown", { key: "Enter" });
    await flushPromises();
    expect(core.recette.products[BOUTIQUE_TESTS]?.[0]?.name).toBe("Boutique en ligne");
    expect(core.calls.filter((c) => c.cmd === "recette_product_rename")).toHaveLength(1);
    expect(title(app)).toBe("Boutique en ligne");
  });

  it("F2 y mène aussi ; Échap garde le nom ; un nom refusé revient à l'ancien", async () => {
    const { app, core } = await withProducts();
    await clickRow(app, ".products__row--product", "Boutique");
    const input = app.get<HTMLInputElement>(".product .page-bar__title input");
    await app.get(".product__number").trigger("keydown", { key: "F2" });
    await flushPromises();
    expect(document.activeElement).toBe(input.element);
    await input.setValue("Boutique en ligne");
    await input.trigger("keydown", { key: "Escape" });
    await flushPromises();
    expect(core.recette.products[BOUTIQUE_TESTS]?.[0]?.name).toBe("Boutique");
    expect(title(app)).toBe("Boutique");

    core.failNext("recette_product_rename", {
      kind: "nameTaken",
      message: "Le produit « Caisse » existe déjà.",
    });
    input.element.focus();
    await input.setValue("Caisse");
    await input.trigger("keydown", { key: "Enter" });
    await flushPromises();
    expect(document.body.textContent).toContain("Le produit « Caisse » existe déjà.");
    expect(title(app)).toBe("Boutique");
  });

  it("« Supprimer » retire le produit, « Annuler » le remet", async () => {
    const { app, core } = await withProducts();
    await clickRow(app, ".products__row--product", "Boutique");
    await fromMenu(app, "Supprimer");
    expect(core.recette.products[BOUTIQUE_TESTS]).toEqual([]);
    await clickRow(app, ".toast button", "Annuler");
    expect(core.recette.products[BOUTIQUE_TESTS]?.[0]?.name).toBe("Boutique");
  });
});

describe("produits et versions : nouvelle version (6.1-c, PV2)", () => {
  it("propose le numéro suivant, après la dernière, ses contrats repris ; crée à la place choisie", async () => {
    const { app, core } = await withProducts();
    await clickRow(app, ".products__row--product", "Boutique");
    await clickRow(app, ".product .page-bar button", "+ Version");
    const dialog = app.find("dialog[open]");
    expect(dialog.text()).toContain("Nouvelle version · Boutique");
    const [number, label] = dialog.findAll("input[type='text']");
    expect((number?.element as HTMLInputElement).value).toBe("v3.2");
    const [position, contracts] = dialog.findAll("select");
    expect((position?.element as HTMLSelectElement).value).toBe("boutique-v3-1");
    expect((contracts?.element as HTMLSelectElement).selectedOptions[0]?.text.trim()).toBe(
      "Reprendre ceux de v3.1",
    );
    await number?.setValue("v2.5");
    await label?.setValue("Correctifs");
    await position?.setValue("boutique-v2");
    await contracts?.setValue("version:boutique-v2");
    await dialog.find("form").trigger("submit");
    await flushPromises();
    expect(app.find("dialog[open]").exists()).toBe(false);
    expect(rows(app)).toEqual(["v1", "v2", "v2.5", "Lot remboursement", "v3", "v3.1"]);
    const created = core.recette.products[BOUTIQUE_TESTS]?.[0]?.versions[2];
    expect(created?.label).toBe("Correctifs");
    expect(created?.contracts.map((c) => c.version)).toEqual(["2.0.0", "1.0.0"]);
  });

  it("un numéro déjà pris est refusé dans la fenêtre", async () => {
    const { app } = await withProducts();
    await clickRow(app, ".products__row--product", "Boutique");
    await clickRow(app, ".product .page-bar button", "+ Version");
    const dialog = app.find("dialog[open]");
    await dialog.find("input[type='text']").setValue("V3");
    await dialog.find("form").trigger("submit");
    await flushPromises();
    expect(app.find("dialog[open] [role='alert']").text()).toBe(
      "La version « V3 » existe déjà dans Boutique.",
    );
  });
});

describe("produits et versions : une version (6.1-b, PV3)", () => {
  it("montre sa position, ses contrats ; « Marquer livrée » pose la date du jour", async () => {
    const { app, core } = await withProducts();
    await clickRow(app, ".products__row--version", "v3");
    expect(title(app)).toBe("v3");
    expect(app.get(".product .page-bar__crumbs").text()).toBe("Boutique ›");
    expect(app.find(".product__facts").text()).toContain("après Lot remboursement · avant v3.1");
    expect(app.find(".product__facts").text()).toContain("commandes v2.4.0");
    await clickRow(app, ".product .page-bar button", "Marquer livrée");
    const v3 = core.recette.products[BOUTIQUE_TESTS]?.[0]?.versions[3];
    expect(v3?.state).toBe("delivered");
    expect(v3?.delivered).toBe("2026-12-09");
    expect(app.get(".product .page-bar").text()).toContain("livrée");
    // Livrée, elle n'a plus d'étape suivante : revenir en arrière est sous « ⋯ ».
    expect(app.find(".product .page-bar .button--primary").exists()).toBe(false);
    await fromMenu(app, "Remettre en cours");
    expect(core.recette.products[BOUTIQUE_TESTS]?.[0]?.versions[3]?.state).toBe("inProgress");
  });

  it("ce qui s'applique : la version retenue de chaque test, et pourquoi", async () => {
    const { app } = await withProducts(true, (c) => {
      c.recette.testVersions.set("Clients", "boutique-v2");
    });
    // Nouvelle version du test, par le menu ⋯ de sa ligne.
    const { useRecetteStore } = await import("@/stores/recette");
    await useRecetteStore().newTestVersion(BOUTIQUE_TESTS, "Clients", "boutique-v3-1");
    await flushPromises();
    await clickRow(app, ".products__row--version", "v3");
    await flushPromises();
    const cells = app.findAll(".product__applied tbody td").map((td) => td.text());
    expect(cells).toEqual(["Clients", "v2v3.1", "✓ v2", "placé avant v3"]);
    await clickRow(app, ".products__row--version", "v3.1");
    await flushPromises();
    expect(title(app)).toBe("v3.1");
    expect(app.findAll(".product__applied tbody td").map((td) => td.text())).toEqual([
      "Clients",
      "v2v3.1",
      "✓ v3.1",
      "la plus récente ≤ v3.1",
    ]);
  });

  it("sans version métier sur un test, la vue le dit", async () => {
    const { app } = await withProducts();
    await clickRow(app, ".products__row--version", "v2");
    await flushPromises();
    expect(app.text()).toContain("Aucun test n'a encore de version métier");
  });
});

describe("produits et versions : version métier d'un test (Q3)", () => {
  it("le menu ⋯ d'un test pose la version ou en crée une copie sœur", async () => {
    const { app, core } = await withProducts();
    const row = app
      .findAll('li[role="presentation"]')
      .find((li) => li.get('[role="treeitem"]').text().includes("Clients"));
    if (!row) throw new Error("ligne du test introuvable");
    await row.get(".row__more").trigger("click");
    await flushPromises();
    const items = [...document.querySelectorAll("[role='menuitem']")].map((m) => m.textContent);
    expect(items.some((t) => t.includes("Version métier"))).toBe(true);
    expect(items.some((t) => t.includes("Nouvelle version du test"))).toBe(true);
    const { useRecetteStore } = await import("@/stores/recette");
    await useRecetteStore().setTestVersion(BOUTIQUE_TESTS, "Clients", "boutique-v2");
    expect(core.recette.testVersions.get("Clients")).toBe("boutique-v2");
    const path = await useRecetteStore().newTestVersion(BOUTIQUE_TESTS, "Clients", "boutique-v3");
    expect(path).toBe("Clients (v3)");
    expect(core.workbench.folders.has("Clients (v3)")).toBe(true);
  });
});
