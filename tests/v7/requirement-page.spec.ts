/**
 * Page des exigences en liste et détail (docs/plan-recette-courte.md, RE8 à RE10, RE12 ; 6.2-a à
 * 6.2-a quater, 6.2-d), sur le faux cœur. L'état d'une exigence est calculé et testé côté Rust
 * (`core/src/recette/req_tests.rs`) ; sa fiche et ses fenêtres dans `requirements.spec.ts`.
 */
import { clearMocks } from "@tauri-apps/api/mocks";
import { flushPromises } from "@vue/test-utils";
import { afterEach, describe, expect, it, vi } from "vitest";

import { EVENTS } from "@/lib/ipc";
import {
  draftRows,
  editEntry,
  entryFolder,
  entryKey,
  followFolder,
  isNewKey,
  isTouched,
  newEntry,
} from "@/lib/requirementEntry";
import {
  emptyLine,
  filterChange,
  filterMenu,
  filterShowing,
  requirementGroups,
} from "@/lib/requirementList";
import type { RequirementFilter } from "@/lib/requirements";
import { useRequirementsStore } from "@/stores/requirements";
import { useWindowsStore } from "@/stores/windows";
import type { Product, RequirementDetail, RequirementRow } from "@/types/ipc";

import type { FakeCore } from "../fakeCore";
import { boutique } from "../fakeRecette";
import { boutiqueRequirementTests } from "../fakeRequirements";
import { publishedStatuses } from "../fakeStatuses";
import { BOUTIQUE_TESTS } from "../fixtures";
import type { AppWrapper } from "../mountApp";
import { drag, dragData } from "../workbench/helpers";
import {
  choose,
  click,
  listed,
  menu,
  openList,
  openRequirement,
  openRequirements,
} from "./requirementApp";

const REFUSED = "paiements/cas-erreurs/Refusé";

let app: AppWrapper;
let core: FakeCore;

afterEach(() => {
  vi.useRealTimers();
  app.unmount();
  clearMocks();
  document.body.innerHTML = "";
});

/** Ouvre « Toutes les exigences » du projet, ses tests jamais joués. */
async function open(setup?: (core: FakeCore) => void): Promise<void> {
  ({ app, core } = await openRequirements(true, (c) => {
    boutiqueRequirementTests(c.workbench);
    setup?.(c);
  }));
  await openList(app);
}

/** Un second produit, avec une exigence. */
function withCaisse(c: FakeCore): void {
  const caisse: Product = {
    id: "caisse",
    name: "Caisse",
    versions: [
      {
        id: "caisse-v1",
        number: "v1",
        label: "",
        state: "inProgress",
        due: "",
        delivered: "",
        validated: "",
        contracts: [],
      },
    ],
  };
  c.recette.products[BOUTIQUE_TESTS] = [boutique(), caisse];
  store(c).entries.set("EX-CAI-001", {
    folder: "Paiement",
    requirement: {
      format: 1,
      id: "EX-CAI-001",
      title: "Ouvrir la caisse",
      description: "",
      product: "caisse",
      type: "operations",
      criticality: "low",
      criteria: [],
      lastCriterion: 0,
      since: "caisse-v1",
      source: "",
      endpoints: [],
    },
  });
}

function store(from: FakeCore = core) {
  const found = from.requirements.projects[BOUTIQUE_TESTS];
  if (!found) throw new Error("exigences absentes");
  return found;
}

const flat = (text: string): string => text.replace(/\s+/g, " ").trim();
const row = (id: string) => app.get<HTMLButtonElement>(`.reqlist [data-item="${id}"]`);
const shown = (): string | undefined =>
  app.get(".reqlist [aria-current='true']").attributes("data-item");
/** Exigence affichée à droite. */
const sheet = (): string => app.get(".page__detail .page-bar__code").text();
const groups = (): string[] => app.findAll(".reqlist__title").map((t) => t.text());
const chips = (): string[] => app.findAll(".list-filter .filter-chip__label").map((c) => c.text());
const callsOf = (cmd: string) => core.calls.filter((c) => c.cmd === cmd);
const newButton = () => {
  const found = app.findAll(".reqtab > .page-bar button").find((b) => b.text() === "+ Exigence");
  if (!found) throw new Error("« + Exigence » introuvable");
  return found;
};

/** « + Exigence », dans la barre de la page. */
async function startNew(): Promise<void> {
  await newButton().trigger("click");
  await flushPromises();
}

/** Choisit une entrée de « Filtrer ▾ », dans son sous-menu si `parent` est donné. */
async function filter(entry: string, parent?: string): Promise<void> {
  await click(app, ".list-filter button", "Filtrer");
  if (parent !== undefined) await menu(parent);
  await menu(entry);
}

async function search(text: string): Promise<void> {
  await app.get(".list-filter__search").setValue(text);
  await flushPromises();
}

async function write(title: string): Promise<void> {
  await app.get(".page__detail .req__entry").setValue(title);
  await flushPromises();
}

async function create(): Promise<void> {
  await app.get(".page__detail .req__form").trigger("submit");
  await flushPromises();
}

async function press(key: string): Promise<void> {
  document.activeElement?.dispatchEvent(
    new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }),
  );
  await flushPromises();
}

/** Menu « ⋯ » de l'exigence montrée. */
async function act(label: string): Promise<void> {
  await click(app, ".page__detail .page-bar button", "⋯");
  await menu(label);
}

/** Un test vient d'être joué : le cœur publie son résultat, la page se relit une fois au calme. */
async function played(test: string, passed: boolean): Promise<void> {
  core.workbench.statuses[`${test}/etape.yml`] = { passed, at: 3 };
  await core.emit(EVENTS.statuses, {
    projectId: BOUTIQUE_TESTS,
    statuses: publishedStatuses(core.workbench),
  });
  await vi.advanceTimersByTimeAsync(600);
  await flushPromises();
}

describe("la liste, à gauche (RE8, 6.2-a)", () => {
  it("groupées par dossier, chacune avec son état ; le titre d'un dossier ouvre sa page", async () => {
    await open();
    expect(groups()).toEqual(["Exploitation", "Paiement", "Sécurité"]);
    expect(listed(app)).toEqual([
      "EX-EXP-002",
      "EX-PAI-010",
      "EX-PAI-012",
      "EX-PAI-015",
      "EX-SEC-003",
      "EX-SEC-007",
      "EX-SEC-011",
    ]);
    // Son dossier, sous celui du groupe.
    expect(flat(row("EX-PAI-012").text())).toBe(
      "Paiement en plusieurs fois ◐Partielle EX-PAI-012 Fractionné / Échéances",
    );
    expect(flat(row("EX-SEC-011").text())).toContain("Critique ○Non couverte");
    await click(app, ".reqlist__folder", "Paiement");
    expect(app.get<HTMLInputElement>(".reqtab .page-bar__title input").element.value).toBe(
      "Paiement",
    );
    expect(groups()).toEqual(["Carte", "Fractionné", "Dans ce dossier"]);
  });

  it("montre d'abord la première ; ↑ ↓, Début et Fin choisissent, un seul arrêt de tabulation", async () => {
    await open();
    expect(shown()).toBe("EX-EXP-002");
    expect(sheet()).toBe("EX-EXP-002");
    row("EX-EXP-002").element.focus();
    await press("ArrowDown");
    await press("ArrowDown");
    expect(sheet()).toBe("EX-PAI-012");
    expect(document.activeElement).toBe(row("EX-PAI-012").element);
    await press("End");
    expect(sheet()).toBe("EX-SEC-011");
    await press("Home");
    expect(sheet()).toBe("EX-EXP-002");
    const stops = app
      .findAll(".reqlist [data-item]")
      .filter((r) => r.attributes("tabindex") === "0");
    expect(stops.map((r) => r.attributes("data-item"))).toEqual(["EX-EXP-002"]);
  });

  it("le détail : une fiche sur une colonne, ses tests, son cycle de vie avec son type", async () => {
    await open();
    await choose(app, "EX-PAI-012");
    const detail = app.get(".page__detail");
    expect(detail.get(".page-bar h3").text()).toBe("Paiement en plusieurs fois");
    expect(detail.get(".page-bar .page__chip").text()).toBe("v3 →");
    // Le fil et la phrase du type seraient de trop : la liste et le cycle de vie les disent.
    expect(detail.findAll(".page-bar__crumb")).toHaveLength(0);
    expect(detail.findAll(".page-bar .fact")).toHaveLength(1);
    expect(detail.get(".page-bar .fact").text()).toContain("◐ Partielle");
    expect(flat(detail.get(".page__rows").text())).toContain("Métier · Criticité haute");
    expect(detail.findAll(".req__table tbody tr")).toHaveLength(3);
    // Un nom de test l'ouvre dans son onglet ; un dossier, sa page.
    await click(app, ".page__detail .req__table .link", "Refusé");
    expect(app.find(".flow").exists() || app.find(".test").exists()).toBe(true);
  });

  it("un dossier qui ne range rien se montre : on peut l'ouvrir ou y ranger une exigence", async () => {
    await open((c) => store(c).folders.add("Réglementaire"));
    expect(groups()).toContain("Réglementaire");
    const group = app
      .findAll(".reqlist__group")
      .find((g) => g.find(".reqlist__title").text() === "Réglementaire");
    expect(group?.text()).toContain("Aucune exigence");
    // Une recherche ne montre que ce qu'elle trouve.
    await search("jeton");
    expect(groups()).toEqual(["Sécurité"]);
  });

  it("un projet sans exigence, puis la première", async () => {
    ({ app, core } = await openRequirements(false, (c) => {
      c.requirements.projects[BOUTIQUE_TESTS] = {
        folders: new Set(["Paiement"]),
        entries: new Map(),
        retired: new Set(),
      };
    }));
    await openList(app);
    expect(app.get(".page__detail").text()).toBe(
      "Aucune exigence : « + Exigence » crée la première.",
    );
    await startNew();
    await write("Payer par carte");
    await create();
    expect(listed(app)).toHaveLength(1);
    expect(sheet()).toBe(listed(app)[0]);
  });
});

describe("l'exigence choisie le reste (R6, RE12)", () => {
  it("un filtre qui la cache, un autre onglet ou un test rejoué n'en changent pas", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    await open();
    const windows = useWindowsStore();
    await windows.pin(windows.activeTab?.id ?? "");
    await choose(app, "EX-PAI-012");
    await filter("Sécurité", "Type");
    expect(listed(app)).toEqual(["EX-SEC-003", "EX-SEC-007", "EX-SEC-011"]);
    expect(app.find(".reqlist [aria-current='true']").exists()).toBe(false);
    expect(sheet()).toBe("EX-PAI-012");
    // ↓ reprend depuis la première ligne montrée, seul arrêt de tabulation.
    expect(row("EX-SEC-003").attributes("tabindex")).toBe("0");

    const [zone, tab] = [windows.activeZone?.id ?? "", windows.activeTab?.id ?? ""];
    await openRequirement(app, "EX-SEC-003");
    expect(app.find(".reqlist").exists()).toBe(false);
    await windows.activate(zone, tab);
    await flushPromises();
    // Le filtre appartient à l'onglet, comme le choix.
    expect(chips()).toEqual(["Sécurité"]);
    expect(sheet()).toBe("EX-SEC-003");
    await played(REFUSED, false);
    expect(sheet()).toBe("EX-SEC-003");
  });

  it("une exigence que cite une autre se montre dans la liste, même terminée", async () => {
    await open();
    await choose(app, "EX-PAI-012");
    await filter("Métier", "Type");
    await click(app, ".page__detail .page__rows .link", "EX-PAI-008");
    expect(sheet()).toBe("EX-PAI-008");
    expect(shown()).toBe("EX-PAI-008");
    expect(chips()).toEqual(["Métier", "Terminées comprises"]);
  });

  it("un test rejoué change l'état de ce qu'il couvre, sans recharger la page", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    await open();
    await choose(app, "EX-PAI-012");
    expect(row("EX-PAI-012").text()).toContain("Partielle");
    const before = callsOf("recette_requirements").length;
    await played(REFUSED, false);
    // En échec passe devant la couverture.
    expect(flat(row("EX-PAI-012").text())).toContain("✕En échec");
    expect(app.get(".page__detail .page-bar .fact").text()).toContain("✕ En échec");
    expect(callsOf("recette_requirements").length).toBe(before + 1);
    await played(REFUSED, true);
    expect(row("EX-PAI-012").text()).toContain("Partielle");
  });

  it("supprimée, la ligne qui prend sa place se montre ; « Annuler » la remet", async () => {
    await open();
    await choose(app, "EX-PAI-015");
    await act("Supprimer");
    expect(store().entries.has("EX-PAI-015")).toBe(false);
    expect(shown()).toBe("EX-SEC-003");
    expect(sheet()).toBe("EX-SEC-003");
    await click(app, ".toast button", "Annuler");
    expect(shown()).toBe("EX-PAI-015");
  });
});

describe("filtrer (RE9, R8, 6.2-a quater)", () => {
  it("un critère posé se lit au-dessus de la liste et s'y retire ; le curseur revient au bouton", async () => {
    await open();
    await filter("Sécurité", "Type");
    await filter("Afficher les terminées");
    expect(chips()).toEqual(["Sécurité", "Terminées comprises"]);
    // Rouvert, le menu dit ce qui est choisi, et combien chaque type en montrerait.
    await click(app, ".list-filter button", "Filtrer");
    await menu("Type");
    const types = app
      .findAll(".menu__list--sub [role='menuitemradio']")
      .map((m) => [flat(m.text()), m.attributes("aria-checked")]);
    expect(types).toEqual([
      ["Métier4", "false"],
      ["✓Sécurité3", "true"],
      ["Exploitation1", "false"],
      ["Réglementaire0", "false"],
    ]);
    await press("Escape");
    await press("Escape");
    await app.get(".filter-chip__remove").trigger("click");
    await flushPromises();
    expect(chips()).toEqual(["Terminées comprises"]);
    expect(document.activeElement).toBe(app.get(".list-filter__button").element);
    expect(listed(app)).toContain("EX-PAI-008");
  });

  it("un seul produit ne se choisit pas ; à plusieurs, la page montre d'abord le premier", async () => {
    await open(withCaisse);
    expect(chips()).toEqual(["Boutique"]);
    expect(listed(app)).not.toContain("EX-CAI-001");
    expect(app.get(".reqtab > .page-bar .fact").text()).toBe(
      "8 exigences dont 7 en vigueur · 2 couvertes",
    );
    await filter("Tous les produits", "Produit");
    expect(chips()).toEqual([]);
    expect(listed(app)).toContain("EX-CAI-001");
    // Un dossier montre tout ce qu'il range.
    await click(app, ".reqlist__folder", "Paiement");
    expect(chips()).toEqual([]);
    expect(listed(app)).toContain("EX-CAI-001");
  });

  it("une liste vide dit quel critère la vide, et combien de terminées sont masquées", async () => {
    await open();
    await search("commandes");
    expect(sheet()).toBe("EX-SEC-007");
    await search("3 fois au plus");
    expect(listed(app)).toEqual([]);
    expect(app.get(".page__list [role=status]").text()).toBe(
      "Aucune exigence en vigueur ne contient « 3 fois au plus ». 1 terminée est masquée.",
    );
    // Le détail garde ce qu'il montrait, au lieu de se vider à chaque lettre.
    expect(sheet()).toBe("EX-SEC-007");
  });

  it("un dossier qui n'a que des terminées ne montre rien à droite", async () => {
    await open((c) => {
      store(c).entries.delete("EX-PAI-012");
    });
    await click(app, ".reqs [aria-label='Déplier Paiement']", "");
    await click(app, ".reqs__row--folder", "Fractionné");
    expect(app.get(".page__list [role=status]").text()).toBe(
      "Aucune exigence en vigueur. 1 terminée est masquée.",
    );
    expect(app.get(".page__detail").text()).toBe("Aucune exigence sélectionnée.");
  });

  it("un dossier renommé garde le filtre et l'exigence choisie de sa page", async () => {
    await open();
    await click(app, ".reqlist__folder", "Paiement");
    await filter("Afficher les terminées");
    await choose(app, "EX-PAI-008");
    const title = app.get<HTMLInputElement>(".reqtab > .page-bar .page-bar__title input");
    await title.setValue("Encaissement");
    await title.trigger("blur");
    await flushPromises();
    expect(
      app.get<HTMLInputElement>(".reqtab > .page-bar .page-bar__title input").element.value,
    ).toBe("Encaissement");
    expect(chips()).toEqual(["Terminées comprises"]);
    expect(shown()).toBe("EX-PAI-008");
    expect(sheet()).toBe("EX-PAI-008");
  });

  it("un dossier renommé d'ailleurs emmène aussi la page de ce qu'il range", async () => {
    await open();
    await click(app, ".reqlist__folder", "Paiement");
    await click(app, ".reqlist__folder", "Fractionné");
    await useRequirementsStore().renameFolder(BOUTIQUE_TESTS, "Paiement", "Encaissement");
    await flushPromises();
    expect(useWindowsStore().activeTab?.content).toMatchObject({
      kind: "requirements",
      folder: "Encaissement/Fractionné",
    });
  });
});

describe("écrire à droite de la liste (RE10, R7, 6.2-a ter)", () => {
  it("choisir une autre ligne garde la saisie ; la sienne le dit, l'onglet aussi", async () => {
    await open();
    await startNew();
    await write("Prévenir avant chaque prélèvement");
    const key = shown() ?? "";
    expect(flat(row(key).text())).toMatch(/^Prévenir avant chaque prélèvement EX-\S+ brouillon$/);
    // Un seul bouton plein : « Créer l'exigence ».
    expect(app.findAll(".reqtab .button--primary").map((b) => b.text())).toEqual([
      "Créer l'exigence",
    ]);
    await choose(app, "EX-PAI-010");
    expect(sheet()).toBe("EX-PAI-010");
    expect(app.get(".zone__tab--active .zone__dirty").attributes("aria-label")).toBe("modifiée");
    expect(newButton().classes()).toContain("button--primary");
    await choose(app, key);
    expect(app.get<HTMLInputElement>(".page__detail .req__entry").element.value).toBe(
      "Prévenir avant chaque prélèvement",
    );
    // « + Exigence » y ramène aussi, au lieu d'en commencer une seconde.
    await choose(app, "EX-PAI-010");
    await startNew();
    expect(shown()).toBe(key);
    expect(document.activeElement).toBe(app.get(".req__entry").element);
  });

  it("laissée sans rien écrire, elle disparaît ; « Annuler » revient à la ligne d'avant", async () => {
    await open();
    await choose(app, "EX-PAI-012");
    await startNew();
    await choose(app, "EX-PAI-010");
    expect(listed(app).filter((id) => id?.startsWith("+"))).toEqual([]);

    await choose(app, "EX-PAI-012");
    await startNew();
    await write("À oublier");
    await click(app, ".page__detail .page-bar button", "Annuler");
    expect(shown()).toBe("EX-PAI-012");
    expect(sheet()).toBe("EX-PAI-012");
    expect(listed(app).filter((id) => id?.startsWith("+"))).toEqual([]);
    expect(callsOf("recette_requirement_create")).toHaveLength(0);
  });

  it("« Modifier » garde aussi ce qui est commencé, et rien n'est écrit avant « Enregistrer »", async () => {
    await open();
    await choose(app, "EX-PAI-012");
    await click(app, ".page__detail .page-bar button", "Modifier");
    expect(document.activeElement).toBe(app.get(".req__entry").element);
    await write("Payer en plusieurs fois");
    await choose(app, "EX-PAI-010");
    expect(flat(row("EX-PAI-012").text())).toContain("Payer en plusieurs fois");
    expect(row("EX-PAI-012").text()).toContain("brouillon");
    expect(store().entries.get("EX-PAI-012")?.requirement.title).toBe("Paiement en plusieurs fois");
    await choose(app, "EX-PAI-012");
    await create();
    expect(store().entries.get("EX-PAI-012")?.requirement.title).toBe("Payer en plusieurs fois");
    expect(row("EX-PAI-012").text()).not.toContain("brouillon");
    expect(document.activeElement).toBe(app.get(".req__edit").element);
  });

  it("créée, elle se voit : seuls les critères qui la cacheraient se retirent", async () => {
    await open();
    await search("commandes");
    await filter("Sécurité", "Type");
    await startNew();
    await write("Annuler ses commandes");
    await create();
    const id = shown() ?? "";
    expect(store().entries.get(id)?.requirement.title).toBe("Annuler ses commandes");
    // Le type (Métier) la cachait, pas la recherche.
    expect(chips()).toEqual([]);
    expect(app.get<HTMLInputElement>(".list-filter__search").element.value).toBe("commandes");
    expect(listed(app)).toContain(id);
  });

  it("rangée ailleurs que dans le dossier de la page, elle a son onglet", async () => {
    await open();
    await click(app, ".reqlist__folder", "Paiement");
    await startNew();
    await write("Chiffrer les cartes");
    const folder = app
      .findAll<HTMLSelectElement>(".req__form select")
      .find((s) => s.text().includes("Sécurité / Accès"));
    if (!folder) throw new Error("dossier introuvable");
    const option = folder.findAll("option").find((o) => o.text() === "Sécurité / Accès");
    await folder.setValue(option?.attributes("value"));
    await flushPromises();
    await create();
    // Son onglet : pas de liste à côté.
    expect(app.find(".reqlist").exists()).toBe(false);
    expect(app.get(".req .page-bar__title").text()).toBe("Chiffrer les cartes");
    expect(app.findAll(".req .page-bar__crumb").map((c) => c.text())).toEqual(["Accès"]);
  });

  it("une remplaçante, créée depuis la liste, s'y montre à son tour", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    await open();
    await choose(app, "EX-PAI-012");
    await click(app, ".page__detail .page-bar button", "Modifier");
    await app.findAll(".reqform__criterion input")[1]?.setValue("Commande de 150 € minimum");
    await vi.advanceTimersByTimeAsync(300);
    await flushPromises();
    await app.get(".req__meaning input[value='replace']").setValue(true);
    await click(app, ".page__detail .page-bar button", "Terminer et remplacer");
    expect(store().entries.get("EX-PAI-012")?.requirement.until).toBe("boutique-v3");
    expect(shown()).toBe("EX-PAI-016");
    expect(sheet()).toBe("EX-PAI-016");
    expect(listed(app)).not.toContain("EX-PAI-012");
  });
});

describe("agir sur l'exigence montrée (R9)", () => {
  it("« Dupliquer » montre la copie dans la liste ; « Ouvrir dans un onglet » lui en donne un", async () => {
    await open();
    await choose(app, "EX-PAI-015");
    await act("Dupliquer");
    expect(shown()).toBe("EX-PAI-016");
    expect(app.get(".page__detail .page-bar__title").text()).toBe("Remboursement partiel (copie)");
    await act("Ouvrir dans un onglet");
    expect(app.find(".reqlist").exists()).toBe(false);
    expect(app.get(".req .page-bar__code").text()).toBe("EX-PAI-016");
    // Dans son onglet, « Modifier » est au bord ; l'entrée n'a plus lieu d'être.
    await click(app, ".req .page-bar button", "⋯");
    expect(app.findAll("[role='menuitem']").map((m) => m.text())).not.toContain(
      "Ouvrir dans un onglet",
    );
  });

  it("une exigence que l'on ne peut plus lire le dit à sa place, sans vider la liste", async () => {
    await open();
    // Son fichier vient d'être retiré du dossier, sans que la page l'ait encore appris.
    store().entries.delete("EX-PAI-010");
    await choose(app, "EX-PAI-010");
    expect(app.get(".page__detail [role='alert']").text()).toContain("EX-PAI-010");
    expect(shown()).toBe("EX-PAI-010");
    await choose(app, "EX-PAI-012");
    expect(sheet()).toBe("EX-PAI-012");
  });

  it("deux choix à la suite : le détail suit le dernier, même si le premier se lit plus tard", async () => {
    await open();
    const release = core.holdNext("recette_requirement");
    await choose(app, "EX-PAI-010");
    // Tant qu'elle n'est pas lue, la précédente reste affichée.
    expect(shown()).toBe("EX-PAI-010");
    expect(sheet()).toBe("EX-EXP-002");
    await choose(app, "EX-PAI-012");
    expect(sheet()).toBe("EX-PAI-012");
    release();
    await flushPromises();
    expect(sheet()).toBe("EX-PAI-012");
  });
});

describe("ranger en glissant (RE8)", () => {
  const groupOf = (title: string): Element | undefined =>
    app.findAll(".reqlist__group").find((g) => g.find(".reqlist__title").text() === title)?.element;

  it("une ligne déposée sur un autre dossier y est rangée ; « Annuler » la remet", async () => {
    await open();
    const data = dragData();
    await drag(row("EX-PAI-012").element, "dragstart", data);
    expect(await drag(groupOf("Sécurité"), "dragover", data)).toBe(true);
    expect(app.get(".reqlist__group--over .reqlist__title").text()).toBe("Sécurité");
    await drag(groupOf("Sécurité"), "drop", data);
    await drag(row("EX-PAI-012").element, "dragend", data);
    expect(store().entries.get("EX-PAI-012")?.folder).toBe("Sécurité");
    expect(app.find(".reqlist__group--over").exists()).toBe(false);
    expect(app.get(".toast").text()).toContain("EX-PAI-012 rangée dans « Sécurité »");
    await click(app, ".toast button", "Annuler");
    expect(store().entries.get("EX-PAI-012")?.folder).toBe("Paiement/Fractionné/Échéances");
  });

  it("un dépôt qui ne changerait rien, ou la remonterait d'un niveau, se refuse au survol", async () => {
    await open();
    const data = dragData();
    // Rangée dans « Paiement / Fractionné / Échéances » : son groupe la contient déjà.
    await drag(row("EX-PAI-012").element, "dragstart", data);
    expect(await drag(groupOf("Paiement"), "dragover", data)).toBe(false);
    expect(await drag(groupOf("Paiement"), "drop", data)).toBe(false);
    await drag(row("EX-PAI-012").element, "dragend", data);
    expect(callsOf("recette_requirement_move")).toHaveLength(0);
    // Ce qui n'est pas une exigence n'a rien à y faire.
    const file = dragData();
    file.setData("text/plain", "EX-PAI-012");
    expect(await drag(groupOf("Sécurité"), "dragover", file)).toBe(false);
  });

  it("une exigence que l'on écrit ne se glisse pas : elle n'est pas encore créée", async () => {
    await open();
    await startNew();
    expect(row(shown() ?? "").attributes("draggable")).toBe("false");
    expect(row("EX-PAI-010").attributes("draggable")).toBe("true");
  });
});

describe("couverture d'une version (RE8, 6.2-d)", () => {
  it("un second onglet de la page ; revenir à la liste retrouve l'exigence choisie", async () => {
    await open();
    await choose(app, "EX-SEC-007");
    await click(app, ".reqtab__mode", "Couverture");
    expect(app.find(".reqlist").exists()).toBe(false);
    expect(app.get<HTMLSelectElement>(".reqtab__version").element.selectedOptions[0]?.text).toBe(
      "Boutique v3",
    );
    await click(app, ".reqtab__mode", "Liste");
    expect(sheet()).toBe("EX-SEC-007");
    // « + Exigence » mène à la liste, où l'on écrit.
    await click(app, ".reqtab__mode", "Couverture");
    await startNew();
    expect(document.activeElement).toBe(app.get(".page__detail .req__entry").element);
  });
});

describe("onglet d'une exigence (R9)", () => {
  it("la même saisie se retrouve de la liste à l'onglet", async () => {
    await open();
    await openRequirement(app, "EX-PAI-012");
    await click(app, ".req .page-bar button", "Modifier");
    await app.get(".req__entry").setValue("Payer en plusieurs fois");
    await openList(app);
    expect(row("EX-PAI-012").text()).toContain("brouillon");
    await choose(app, "EX-PAI-012");
    expect(app.get<HTMLInputElement>(".page__detail .req__entry").element.value).toBe(
      "Payer en plusieurs fois",
    );
  });
});

describe("lignes et filtre (lib/requirementList)", () => {
  const line = (
    id: string,
    folder: string,
    over: Partial<RequirementRow> = {},
  ): RequirementRow => ({
    id,
    title: id,
    folder,
    product: "boutique",
    type: "business",
    criticality: "high",
    since: "boutique-v1",
    until: null,
    tests: 1,
    status: "covered",
    failed: false,
    ...over,
  });
  const all: RequirementFilter = { product: null, text: "", type: null, showEnded: false };

  it("un groupe par dossier de la page, puis ce qu'elle range elle-même", () => {
    const rows = [
      line("B", "Paiement/Carte"),
      line("A", "Paiement"),
      line("C", "Paiement/Carte/X"),
    ];
    const of = (page: string, list = rows) =>
      requirementGroups({ page, rows: list, drafts: [], empty: [] }).map((g) => [
        g.title,
        g.opens,
        g.items.map((i) => `${i.id} ${i.note}`.trim()),
      ]);
    expect(of("")).toEqual([["Paiement", true, ["A", "B Carte", "C Carte / X"]]]);
    expect(of("Paiement")).toEqual([
      ["Carte", true, ["B", "C X"]],
      ["Dans ce dossier", false, ["A"]],
    ]);
    // Un seul groupe, celui de la page : pas de titre.
    expect(of("Paiement", [line("A", "Paiement")])).toEqual([["", false, ["A"]]]);
    expect(of("", [line("A", ""), line("B", "Paiement")]).at(-1)?.[0]).toBe("Sans dossier");
  });

  it("une nouvelle exigence ouvre son groupe ; une modification garde sa ligne", () => {
    const [created, modified] = requirementGroups({
      page: "",
      rows: [line("EX-1", "Sécurité")],
      drafts: [
        { key: "+", id: null, code: "EX-2", title: "", folder: "Accès" },
        { key: "EX-1", id: "EX-1", code: "EX-1", title: "Autre", folder: "Sécurité" },
      ],
      empty: [],
    });
    expect(created?.items[0]).toMatchObject({
      id: "+",
      title: "Nouvelle exigence",
      note: "brouillon",
      mark: null,
      folder: null,
    });
    expect(modified?.items[0]).toMatchObject({
      id: "EX-1",
      title: "Autre",
      note: "brouillon",
      folder: "Sécurité",
    });
  });

  it("chaque entrée du menu dit ce qu'elle montrerait, l'autre critère gardé", () => {
    const rows = [
      line("A", "", { type: "security" }),
      line("B", "", { product: "caisse" }),
      line("C", "", { status: "ended", type: "security" }),
    ];
    const products = [boutique(), { id: "caisse", name: "Caisse", versions: [] }];
    const [product, type] = filterMenu(rows, { ...all, type: "security" }, products);
    expect(product?.detail).toBe("Tous");
    expect(product?.children?.map((c) => [c.label, c.detail])).toEqual([
      ["Boutique", "1"],
      ["Caisse", "0"],
      ["Tous les produits", "1"],
    ]);
    expect(type?.detail).toBe("Sécurité");
    expect(filterMenu(rows, all, [])[0]?.label).toBe("Type");
    // Choisir de nouveau un type le retire.
    expect(filterChange("type:security", { ...all, type: "security" })).toEqual({ type: null });
    expect(filterChange("product:", { ...all, product: "caisse" })).toEqual({ product: null });
  });

  it("une liste vide cite ses critères, et ce que montrerait le reste", () => {
    const rows = [line("A", "", { status: "ended" }), line("B", "", { status: "ended" })];
    expect(emptyLine(rows, all, "Boutique")).toBe(
      "Aucune exigence en vigueur de Boutique. 2 terminées sont masquées.",
    );
    expect(emptyLine([], { ...all, type: "security", text: " jeton " }, null)).toBe(
      "Aucune exigence de type Sécurité ne contient « jeton ».",
    );
  });

  it("le filtre ne perd que les critères qui cachent l'exigence à montrer", () => {
    const strict: RequirementFilter = {
      product: "boutique",
      text: "carte",
      type: "security",
      showEnded: false,
    };
    expect(filterShowing(line("A", "", { title: "Payer par carte" }), strict)).toEqual({
      ...strict,
      type: null,
    });
    expect(filterShowing(line("A", "", { product: "caisse", status: "ended" }), strict)).toEqual({
      product: null,
      text: "",
      type: null,
      showEnded: true,
    });
  });
});

describe("saisies en cours (lib/requirementEntry)", () => {
  const detail: Pick<RequirementDetail, "requirement" | "folder"> = {
    folder: "Paiement/Carte",
    requirement: {
      format: 1,
      id: "EX-1",
      title: "Payer",
      description: "",
      product: "boutique",
      type: "business",
      criticality: "high",
      criteria: [],
      lastCriterion: 0,
      since: "boutique-v1",
      source: "",
      endpoints: [],
    },
  };

  it("une nouvelle s'identifie par son dossier, une autre par son identifiant", () => {
    expect(entryKey(null, "Paiement")).toBe("+Paiement");
    expect(entryKey("EX-1", "Paiement")).toBe("EX-1");
    expect([isNewKey("+"), isNewKey("EX-1")]).toEqual([true, false]);
    expect(entryFolder("+Paiement/Carte")).toBe("Paiement/Carte");
  });

  it("une modification commence sans rien à garder ; la liste ne montre que ce qui a changé", () => {
    const entry = editEntry(detail as RequirementDetail);
    expect(isTouched(entry)).toBe(false);
    expect(draftRows([{ key: "EX-1", entry }])).toEqual([]);
    entry.draft.title = " Payer vite ";
    expect(isTouched(entry)).toBe(true);
    expect(draftRows([{ key: "EX-1", entry }])).toEqual([
      { key: "EX-1", id: "EX-1", code: "EX-1", title: "Payer vite", folder: "Paiement/Carte" },
    ]);
    // Une nouvelle se montre dès qu'on la commence.
    expect(draftRows([{ key: "+", entry: newEntry("") }])).toHaveLength(1);
  });

  it("un dossier renommé emmène ses saisies, sans qu'elles paraissent modifiées", () => {
    const moved = (folder: string): string => folder.replace("Paiement", "Règlement");
    const untouched = followFolder(editEntry(detail as RequirementDetail), moved);
    expect(untouched.draft.folder).toBe("Règlement/Carte");
    expect(isTouched(untouched)).toBe(false);
    const started = newEntry("Paiement");
    started.draft.title = "Prévenir";
    const followed = followFolder(started, moved);
    expect([followed.folder, followed.draft.folder]).toEqual(["Règlement", "Règlement"]);
    expect(isTouched(followed)).toBe(true);
  });
});
