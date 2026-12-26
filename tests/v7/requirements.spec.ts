/**
 * V7 lot B1 : exigences (docs/plan-v7.md, EX1, EX2 ; écrans 6.2-a à 6.2-b quater), sur le faux
 * cœur : section « Exigences » de la barre latérale, référentiel filtré, dossier ouvert, nouvelle
 * exigence, une exigence, « Modifier » (correction ou fin et remplaçante), « Supprimer » d'une
 * exigence couverte. Les règles sont testées côté Rust (`core/src/recette/req_tests.rs`).
 */
import { clearMocks } from "@tauri-apps/api/mocks";
import { flushPromises } from "@vue/test-utils";
import { afterEach, describe, expect, it, vi } from "vitest";

import {
  criterionLabels,
  criticalUncovered,
  draftOf,
  filterRows,
  folderLabel,
  summary,
  versionRange,
} from "@/lib/requirements";
import type { RequirementRow } from "@/types/ipc";

import type { FakeCore } from "../fakeCore";
import { boutique } from "../fakeRecette";
import { boutiqueRequirements } from "../fakeRequirements";
import { BOUTIQUE_TESTS } from "../fixtures";
import { type AppWrapper } from "../mountApp";
import { openProject } from "../workbench/helpers";

let wrapper: AppWrapper | undefined;

afterEach(() => {
  wrapper?.unmount();
  wrapper = undefined;
  clearMocks();
  document.body.innerHTML = "";
  vi.useRealTimers();
});

async function withRequirements(seed = true): Promise<{ app: AppWrapper; core: FakeCore }> {
  const opened = await openProject((c) => {
    c.recette.products[BOUTIQUE_TESTS] = [boutique()];
    if (seed) boutiqueRequirements(c.requirements, BOUTIQUE_TESTS);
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

async function menu(label: string): Promise<void> {
  const item = [...document.querySelectorAll<HTMLElement>("[role='menuitem']")].find((m) =>
    m.textContent.trim().startsWith(label),
  );
  if (!item) throw new Error(`entrée « ${label} » introuvable`);
  item.click();
  await flushPromises();
}

function ids(app: AppWrapper): string[] {
  return app.findAll(".reqtab__row .reqtab__id").map((b) => b.text());
}

function requirements(core: FakeCore) {
  return core.requirements.projects[BOUTIQUE_TESTS]?.entries;
}

async function openRequirement(app: AppWrapper, id: string): Promise<void> {
  await click(app, ".reqs__row--all", "Toutes les exigences");
  await click(app, ".reqtab__id", id);
}

describe("exigences : affichage (pur)", () => {
  const product = boutique();
  const row = (over: Partial<RequirementRow>): RequirementRow => ({
    id: "EX-PAI-010",
    title: "Payer par carte",
    folder: "Paiement/Carte",
    product: "boutique",
    type: "business",
    criticality: "high",
    since: "boutique-v1",
    until: null,
    tests: 1,
    status: "covered",
    ...over,
  });

  it("dossiers et versions se lisent en clair", () => {
    expect(folderLabel("Paiement/Fractionné")).toBe("Paiement / Fractionné");
    expect(folderLabel("")).toBe("Exigences");
    expect(versionRange(product, { since: "boutique-v3", until: null })).toBe("v3 →");
    expect(versionRange(product, { since: "boutique-v1", until: "boutique-v2" })).toBe("v1 → v2");
  });

  it("le filtre cumule produit, type, texte sans accents ; les terminées sur demande", () => {
    const list = [
      row({}),
      row({
        id: "EX-SEC-003",
        title: "Jeton obligatoire",
        type: "security",
        tests: 0,
        status: "uncovered",
        criticality: "critical",
      }),
      row({ id: "EX-PAI-008", title: "Paiement en 3 fois", status: "ended", until: "boutique-v2" }),
    ];
    const base = { product: "boutique", text: "", type: null, showEnded: false };
    expect(filterRows(list, base).map((r) => r.id)).toEqual(["EX-PAI-010", "EX-SEC-003"]);
    expect(filterRows(list, { ...base, showEnded: true })).toHaveLength(3);
    expect(filterRows(list, { ...base, type: "security" }).map((r) => r.id)).toEqual([
      "EX-SEC-003",
    ]);
    expect(filterRows(list, { ...base, text: "jeton OBLIG" })).toHaveLength(1);
    expect(filterRows(list, { ...base, text: "securite" })).toHaveLength(0);
    expect(summary(list)).toBe("3 exigences dont 2 en vigueur · 1 couverte");
    expect(criticalUncovered(list)).toBe("1 critique sans test");
    expect(criticalUncovered(list.slice(0, 1))).toBe("");
  });

  it("un critère nouveau montre l'identifiant qu'il prendra (R5)", () => {
    const draft = draftOf(null, "");
    draft.criteria = [
      { id: null, text: "a" },
      { id: null, text: "b" },
    ];
    expect(criterionLabels(null, draft)).toEqual(["C1", "C2"]);
    const requirement = {
      format: 1,
      id: "EX-PAI-012",
      title: "X",
      description: "",
      product: "boutique",
      type: "business" as const,
      criticality: "high" as const,
      criteria: [{ id: "C1", text: "a" }],
      lastCriterion: 4,
      since: "boutique-v3",
      source: "",
      endpoints: [],
    };
    const edit = draftOf(requirement, "");
    edit.criteria.push({ id: null, text: "c" });
    expect(criterionLabels(requirement, edit)).toEqual(["C1", "C5"]);
  });
});

describe("exigences : barre latérale et référentiel (6.2-a, EX1)", () => {
  it("la section montre les dossiers ; « Toutes les exigences » ouvre la liste filtrée", async () => {
    const { app } = await withRequirements();
    const section = app.find("section.reqs");
    expect(section.find(".section-head").text()).toContain("Exigences");
    expect(section.findAll(".reqs__row--folder").map((r) => r.text())).toEqual([
      "Exploitation",
      "Paiement",
      "Sécurité",
    ]);
    await section.find(".reqs__chevron").trigger("click");
    await flushPromises();
    expect(section.findAll(".reqs__row--requirement").map((r) => r.text())).toContain(
      "EX-EXP-002Réponse en moins de 500 ms",
    );
    await click(app, ".reqs__row--all", "Toutes les exigences");
    expect(app.find(".reqtab .page-bar__title").text()).toBe("Exigences");
    expect(app.findAll(".reqtab .fact").map((f) => f.text())).toEqual([
      "8 exigences dont 7 en vigueur · 2 couvertes",
      "1 critique sans test",
    ]);
    // Un seul produit : rien à choisir.
    expect(app.find(".reqtab [aria-label='Produit']").exists()).toBe(false);
    // Une terminée n'est montrée que sur demande, grisée.
    expect(ids(app)).not.toContain("EX-PAI-008");
    await app.find(".reqtab__check input").setValue(true);
    expect(ids(app)).toContain("EX-PAI-008");
    const ended = app.findAll(".reqtab__row").find((r) => r.text().includes("EX-PAI-008"));
    expect(ended?.classes()).toContain("reqtab__row--ended");
    expect(ended?.text()).toContain("v1 → v2");
    expect(ended?.text()).toContain("Terminée");
    // Filtres : type et texte.
    await click(app, ".reqtab__types label", "Sécurité");
    expect(ids(app)).toEqual(["EX-SEC-003", "EX-SEC-007", "EX-SEC-011"]);
    await app.find(".reqtab__search").setValue("commandes");
    expect(ids(app)).toEqual(["EX-SEC-007"]);
    const partial = app.find(".reqtab__row");
    expect(partial.text()).toContain("◐ Partielle");
    expect(partial.text()).toContain("Sécurité / Accès");
  });

  it("la section est proposée par « Plus » tant qu'il n'y a ni exigence ni dossier", async () => {
    const { app } = await withRequirements(false);
    expect(app.find("section.reqs").exists()).toBe(false);
  });

  it("« Nouveau dossier » nomme un dossier sur place", async () => {
    const { app, core } = await withRequirements();
    await click(app, ".reqs__row--all", "Toutes les exigences");
    await click(app, ".reqtab .page-bar button", "⋯");
    await menu("Nouveau dossier");
    const input = app.find(".reqtab__new input");
    expect(document.activeElement).toBe(input.element);
    await input.setValue("Réglementaire");
    await input.trigger("keydown", { key: "Enter" });
    await flushPromises();
    expect(core.requirements.projects[BOUTIQUE_TESTS]?.folders.has("Réglementaire")).toBe(true);
  });
});

describe("exigences : un dossier (6.2-a bis)", () => {
  it("montre ses sous-dossiers et ses exigences ; il se renomme dans la barre (F2)", async () => {
    const { app, core } = await withRequirements();
    await click(app, ".reqs__row--folder", "Paiement");
    await click(app, ".reqtab__link--folder", "Fractionné");
    const title = app.get<HTMLInputElement>(".reqtab .page-bar__title input");
    expect(title.element.value).toBe("Fractionné");
    expect(app.findAll(".reqtab .page-bar__crumb").map((c) => c.text())).toEqual([
      "Exigences",
      "Paiement",
    ]);
    expect(app.find(".reqtab .page-bar").text()).toContain(
      "1 sous-dossier · 1 exigence dont 0 en vigueur",
    );
    expect(app.find(".reqtab__folder").text()).toContain("Échéances");
    expect(app.find(".reqtab__folder").text()).toContain("1 exigence · 0/1 couvertes");
    expect(ids(app)).toEqual(["EX-PAI-008"]);
    await app.find(".reqtab").trigger("keydown", { key: "F2" });
    await flushPromises();
    expect(document.activeElement).toBe(title.element);
    await title.setValue("En plusieurs fois");
    await title.trigger("blur");
    await flushPromises();
    const folders = core.requirements.projects[BOUTIQUE_TESTS]?.folders;
    expect(folders?.has("Paiement/En plusieurs fois/Échéances")).toBe(true);
    expect(requirements(core)?.get("EX-PAI-012")?.folder).toBe(
      "Paiement/En plusieurs fois/Échéances",
    );
    // L'onglet suit le dossier renommé.
    expect(app.get<HTMLInputElement>(".reqtab .page-bar__title input").element.value).toBe(
      "En plusieurs fois",
    );
  });

  it("« Supprimer » un dossier range ses exigences dans le parent ; « Annuler » remet tout", async () => {
    const { app, core } = await withRequirements();
    await click(app, ".reqs__row--folder", "Sécurité");
    await click(app, ".reqtab__link--folder", "Accès");
    await click(app, ".reqtab .page-bar button", "⋯");
    await menu("Supprimer");
    const dialog = app.find("dialog[open]");
    expect(dialog.text()).toContain("Supprimer le dossier « Accès » ?");
    expect(dialog.find("[aria-selected='true']").text()).toContain("Sécurité");
    await dialog.find("form").trigger("submit");
    await flushPromises();
    expect(requirements(core)?.get("EX-SEC-003")?.folder).toBe("Sécurité");
    await click(app, ".toast button", "Annuler");
    expect(requirements(core)?.get("EX-SEC-003")?.folder).toBe("Sécurité/Accès");
  });
});

describe("exigences : nouvelle exigence (6.2-a ter)", () => {
  it("identifiant proposé d'après les voisins, version en cours ; crée et ouvre", async () => {
    const { app, core } = await withRequirements();
    await click(app, ".reqs__row--folder", "Paiement");
    await click(app, ".reqtab .page-bar button", "+ Exigence");
    expect(app.find(".req .state-tag").text()).toBe("Nouvelle");
    // Le curseur attend l'intitulé, dans la barre.
    expect(document.activeElement).toBe(app.get(".req__entry").element);
    const id = app.find(".req__form input.req__mono");
    expect((id.element as HTMLInputElement).value).toBe("EX-PAI-016");
    const selects = app.findAll(".req__form .req__field select");
    expect((selects[1]?.element as HTMLSelectElement).selectedOptions[0]?.text).toBe("v3");
    await app.find(".req__entry").setValue("Prévenir avant chaque prélèvement");
    const criteria = app.findAll(".reqform__criterion input");
    await criteria[0]?.setValue("E-mail trois jours avant");
    await click(app, ".reqform button", "+ Critère");
    await app.findAll(".reqform__criterion input")[1]?.setValue("Montant et date indiqués");
    expect(app.findAll(".reqform__cid").map((c) => c.text())).toEqual(["C1", "C2"]);
    await app.find(".req__form").trigger("submit");
    await flushPromises();
    const created = requirements(core)?.get("EX-PAI-016");
    expect(created?.folder).toBe("Paiement");
    expect(created?.requirement.since).toBe("boutique-v3");
    expect(created?.requirement.criteria.map((c) => c.id)).toEqual(["C1", "C2"]);
    // La fiche cède la place à l'exigence créée.
    expect(app.find(".req .page-bar__code").text()).toBe("EX-PAI-016");
    expect(app.find(".req__form").exists()).toBe(false);
  });

  it("un identifiant déjà pris est refusé dans la fiche", async () => {
    const { app } = await withRequirements();
    await click(app, ".reqs__row--folder", "Paiement");
    await click(app, ".reqtab .page-bar button", "+ Exigence");
    await app.find(".req__form input.req__mono").setValue("EX-PAI-012");
    await app.find(".req__entry").setValue("Doublon");
    await app.find(".req__form").trigger("submit");
    await flushPromises();
    expect(app.find(".req__form [role='alert']").text()).toBe(
      "EX-PAI-012 existe déjà dans ce projet.",
    );
  });
});

describe("exigences : une exigence (6.2-b à b quater, EX2)", () => {
  it("critères et leurs tests, cycle de vie, exigence remplacée, tests qui la couvrent", async () => {
    const { app } = await withRequirements();
    await openRequirement(app, "EX-PAI-012");
    expect(app.find(".req .page-bar__code").text()).toBe("EX-PAI-012");
    expect(app.find(".req .page-bar__title").text()).toBe("Paiement en plusieurs fois");
    expect(app.findAll(".req .page-bar__crumb").map((c) => c.text())).toEqual(["Échéances"]);
    const bar = app.find(".req .page-bar").text();
    expect(bar).toContain("v3 →");
    expect(bar).toContain("Métier · Criticité haute");
    expect(bar).toContain("◐ Partielle");
    expect(app.text()).toContain("3 sur 4 couverts");
    const criteria = app.findAll(".req__criteria li").map((li) => li.text());
    expect(criteria[3]).toContain("Aucun test");
    expect(app.find(".req__facts").text()).toContain("Paiement / Fractionné / Échéances");
    expect(app.find(".req__facts").text()).toContain("EX-PAI-008 Paiement en 3 fois au plus");
    expect(app.findAll(".req__table tbody tr")).toHaveLength(3);
    expect(app.text()).toContain("Source : SFD Paiement · §4.2");
  });

  it("modifier l'intitulé est une correction, sans question", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const { app, core } = await withRequirements();
    await openRequirement(app, "EX-PAI-012");
    await click(app, ".req .page-bar button", "Modifier");
    await app.find(".req__entry").setValue("Payer en plusieurs fois");
    await vi.advanceTimersByTimeAsync(300);
    await flushPromises();
    expect(app.find(".req__meaning").exists()).toBe(false);
    await app.find(".req__form").trigger("submit");
    await flushPromises();
    expect(requirements(core)?.get("EX-PAI-012")?.requirement.title).toBe(
      "Payer en plusieurs fois",
    );
    expect(app.find(".req .page-bar__title").text()).toBe("Payer en plusieurs fois");
    // Le formulaire fermé, le focus revient sur « Modifier ».
    expect(document.activeElement).toBe(app.get(".req__edit").element);
  });

  it("un critère qui change : Arnod demande ; « la règle change » termine et remplace", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const { app, core } = await withRequirements();
    await openRequirement(app, "EX-PAI-012");
    await click(app, ".req .page-bar button", "Modifier");
    await app.findAll(".reqform__criterion input")[1]?.setValue("Commande de 150 € minimum");
    await vi.advanceTimersByTimeAsync(300);
    await flushPromises();
    const meaning = app.find(".req__meaning");
    expect(meaning.text()).toContain("Le sens de l'exigence change-t-il ?");
    expect(meaning.text()).toContain("C2");
    expect(meaning.find("ins").text()).toBe("Commande de 150 € minimum");
    // Sans réponse, rien n'est enregistré.
    await app.find(".req__form").trigger("submit");
    await flushPromises();
    expect(app.find(".req__form [role='alert']").text()).toContain("Dites d'abord");
    await meaning.find("input[value='replace']").setValue(true);
    expect(app.find(".req__replace").text()).toContain("à partir de v3.1");
    expect((app.find(".req__replace input").element as HTMLInputElement).value).toBe("EX-PAI-016");
    await click(app, ".req .page-bar button", "Terminer et remplacer");
    const old = requirements(core)?.get("EX-PAI-012")?.requirement;
    expect(old?.until).toBe("boutique-v3");
    expect(old?.criteria[1]?.text).toContain("100 €");
    const next = requirements(core)?.get("EX-PAI-016")?.requirement;
    expect(next?.since).toBe("boutique-v3-1");
    expect(next?.replaces).toBe("EX-PAI-012");
    expect(app.find(".req .page-bar__code").text()).toBe("EX-PAI-016");
  });

  it("supprimer une exigence couverte propose de la terminer (recommandé)", async () => {
    const { app, core } = await withRequirements();
    await openRequirement(app, "EX-PAI-012");
    await click(app, ".req .page-bar button", "⋯");
    await menu("Supprimer");
    const dialog = app.find("dialog[open]");
    expect(dialog.text()).toContain("Supprimer EX-PAI-012 ?");
    expect(dialog.text()).toContain("couverte par 3 tests");
    expect(dialog.find("[type='submit']").text()).toBe("Terminer en v3");
    await dialog.find("form").trigger("submit");
    await flushPromises();
    expect(requirements(core)?.get("EX-PAI-012")?.requirement.until).toBe("boutique-v3");
  });

  it("« Supprimer définitivement » retire fichier et liens ; « Annuler » remet tout", async () => {
    const { app, core } = await withRequirements();
    await openRequirement(app, "EX-PAI-012");
    await click(app, ".req .page-bar button", "⋯");
    await menu("Supprimer");
    const dialog = app.find("dialog[open]");
    await dialog.find("input[value='delete']").setValue(true);
    expect(dialog.find("[type='submit']").text()).toBe("Supprimer définitivement");
    await dialog.find("form").trigger("submit");
    await flushPromises();
    expect(requirements(core)?.has("EX-PAI-012")).toBe(false);
    expect(core.requirements.links[BOUTIQUE_TESTS]?.get("paiements/Échéancier")).toEqual([]);
    await click(app, ".toast button", "Annuler");
    expect(requirements(core)?.has("EX-PAI-012")).toBe(true);
    expect(core.requirements.links[BOUTIQUE_TESTS]?.get("paiements/Échéancier")).toEqual([
      "exig:EX-PAI-012#C3",
    ]);
  });

  it("une exigence sans test se supprime avec « Annuler » ; dupliquer prend l'identifiant suivant", async () => {
    const { app, core } = await withRequirements();
    await openRequirement(app, "EX-PAI-015");
    await click(app, ".req .page-bar button", "⋯");
    await menu("Dupliquer");
    expect(requirements(core)?.get("EX-PAI-016")?.requirement.title).toBe(
      "Remboursement partiel (copie)",
    );
    expect(app.find(".req .page-bar__code").text()).toBe("EX-PAI-016");
    await click(app, ".req .page-bar button", "⋯");
    await menu("Supprimer");
    expect(app.find("dialog[open]").exists()).toBe(false);
    expect(requirements(core)?.has("EX-PAI-016")).toBe(false);
    expect(core.requirements.projects[BOUTIQUE_TESTS]?.retired.has("EX-PAI-016")).toBe(true);
  });

  it("« Déplacer vers… » range l'exigence dans le dossier choisi", async () => {
    const { app, core } = await withRequirements();
    await openRequirement(app, "EX-PAI-015");
    await click(app, ".req .page-bar button", "⋯");
    await menu("Déplacer vers");
    const dialog = app.find("dialog[open]");
    const option = dialog
      .findAll("[role='option']")
      .find((o) => o.text().includes("Paiement / Carte"));
    await option?.trigger("click");
    await dialog.find("form").trigger("submit");
    await flushPromises();
    expect(requirements(core)?.get("EX-PAI-015")?.folder).toBe("Paiement/Carte");
  });
});
