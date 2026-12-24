/**
 * Recette courte (docs/plan-recette-courte.md) : la page des anomalies, une barre, une liste, un détail
 * (RE9, RE11, RE12 ; 6.4-b, 6.4-b bis). Une anomalie dans son onglet est dans `anomalies.spec.ts` ; les
 * règles du cœur dans `core/src/recette/anomalies_tests.rs`.
 */
import { clearMocks } from "@tauri-apps/api/mocks";
import { flushPromises } from "@vue/test-utils";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { EVENTS } from "@/lib/ipc";
import { useWindowsStore } from "@/stores/windows";
import type { Anomaly } from "@/types/ipc";

import { boutiqueAnomalies } from "../fakeAnomalies";
import type { FakeCore } from "../fakeCore";
import { boutique } from "../fakeRecette";
import { BOUTIQUE_TESTS } from "../fixtures";
import type { AppWrapper } from "../mountApp";
import { click, openProject } from "../workbench/helpers";

const RECETTE = "Recette fonctionnelle";

let app: AppWrapper;
let core: FakeCore;

beforeEach(() => {
  localStorage.clear();
});

afterEach(() => {
  app.unmount();
  clearMocks();
  document.body.innerHTML = "";
});

const store = (): Map<string, Anomaly> =>
  core.anomalies.projects[BOUTIQUE_TESTS] ?? new Map<string, Anomaly>();

/** Une copie de `from`, rangée ailleurs ou autrement. */
function add(c: FakeCore, id: string, from: string, change: Partial<Anomaly>): void {
  const list = c.anomalies.projects[BOUTIQUE_TESTS];
  const model = list?.get(from);
  if (!list || !model) throw new Error(`${from} absente`);
  list.set(id, { ...structuredClone(model), id, ...change });
}

async function open(extra?: (c: FakeCore) => void): Promise<void> {
  ({ app, core } = await openProject((c) => {
    c.recette.products[BOUTIQUE_TESTS] = [boutique()];
    c.workbench.envs.push({
      name: RECETTE,
      color: "orange",
      protected: false,
      variables: [{ name: "baseUrl", value: "https://recette.boutique.dev" }],
      locals: [],
    });
    c.workbench.active = RECETTE;
    boutiqueAnomalies(c.anomalies, BOUTIQUE_TESTS, "boutique-v3");
    extra?.(c);
  }));
  await flushPromises();
}

/** Les anomalies de Boutique v3 : ANO-0042, 0040 et 0038 ouvertes, 0035 clôturée. */
async function openV3(extra?: (c: FakeCore) => void): Promise<void> {
  await open(extra);
  await click(app, ".anoms__row", "Boutique v3");
}

const listed = (): (string | undefined)[] =>
  app.findAll(".anolist [data-item]").map((row) => row.attributes("data-item"));

/** Identifiant de l'anomalie montrée à droite. */
const sheet = (): string => app.get(".page__detail .page-bar__code").text();

async function choose(id: string): Promise<void> {
  await app.get(`.anolist [data-item="${id}"]`).trigger("click");
  await flushPromises();
}

const flat = (text: string): string => text.replace(/\s+/g, " ").trim();

/** Entrées du menu ouvert, chacune avec sa valeur ou son nombre ; ✓ : celle qui est choisie. */
function entries(selector: string): string[] {
  return app.findAll(selector).map((item) => {
    const mark = item.attributes("aria-checked") === "true" ? "✓ " : "";
    return `${mark}${item.get(".menu__label").text()} ${item.get(".menu__detail").text()}`;
  });
}

async function openFilter(group?: string): Promise<void> {
  await app.get(".list-filter__button").trigger("click");
  await flushPromises();
  if (group === undefined) return;
  await click(app, ".list-filter .menu__list > [role='menuitem']", group);
}

/** Choisit une entrée d'un sous-menu de « Filtrer ▾ ». */
async function filterBy(group: string, label: string): Promise<void> {
  await openFilter(group);
  await click(app, ".menu__list--sub [role='menuitemradio']", label);
}

const chips = (): string[] => app.findAll(".list-filter .filter-chip__label").map((c) => c.text());

describe("lire (RE11, 6.4-b)", () => {
  it("une barre, une liste, un détail ; la première anomalie est montrée", async () => {
    await openV3();
    const bar = app.get(".anl > .page-bar");
    expect(bar.get("h2").text()).toBe("Boutique v3");
    expect(bar.get(".fact").text()).toBe("3 ouvertes");
    // L'action principale est celle de l'anomalie choisie : la barre de la page n'en a pas.
    expect(bar.find(".button--primary").exists()).toBe(false);
    expect(app.findAll(".anl .button--primary").map((b) => b.text())).toEqual([
      "▶ Rejouer le test",
    ]);

    expect(listed()).toEqual(["ANO-0042", "ANO-0040", "ANO-0038"]);
    const rows = app.findAll(".anolist .item");
    expect(flat(rows[0]?.text() ?? "")).toMatch(
      /^En-tête Location absent à la création d'une commande Majeure ANO-0042 Créée il y a \d+ j$/,
    );
    expect(flat(rows[2]?.text() ?? "")).toContain("Mineure ANO-0038 Corrigée · à vérifier");
    expect(rows[0]?.attributes("aria-current")).toBe("true");
    expect(sheet()).toBe("ANO-0042");
    expect(app.get(".page__detail h3").text()).toBe(
      "En-tête Location absent à la création d'une commande",
    );
  });

  it("choisir une ligne montre son anomalie ; revenir à la première ne la relit pas", async () => {
    await openV3();
    await choose("ANO-0038");
    expect(sheet()).toBe("ANO-0038");
    expect(app.get(".page__detail .anosheet__step--now").text()).toBe("Corrigée · à vérifier");
    await choose("ANO-0042");
    expect(sheet()).toBe("ANO-0042");
    const read = core.calls.filter((c) => c.cmd === "recette_anomaly").map((c) => c.args.id);
    expect(read).toEqual(["ANO-0042", "ANO-0038"]);
  });

  it("« Ouvrir dans un onglet » la montre avec son fil et son statut", async () => {
    await openV3();
    await choose("ANO-0040");
    await click(app, ".page__detail .page-bar button", "⋯");
    await click(app, ".page__detail [role='menuitem']", "Ouvrir dans un onglet");
    expect(app.find(".anl").exists()).toBe(false);
    expect(app.get(".ano .page-bar__crumb").text()).toBe("Anomalies");
    expect(app.get(".ano .state-tag").text()).toBe("En correction");
  });

  it("une anomalie illisible dit pourquoi, à sa place", async () => {
    await openV3();
    store().delete("ANO-0040");
    await choose("ANO-0040");
    expect(app.get(".page__detail [role=alert]").text()).toContain("ANO-0040");
    await choose("ANO-0038");
    expect(sheet()).toBe("ANO-0038");
  });

  it("sans anomalie, la page dit d'où elles viennent", async () => {
    await openV3();
    store().clear();
    await core.emit(EVENTS.project, {
      projectId: BOUTIQUE_TESTS,
      scope: "recette",
      path: null,
      origin: "",
      renamed: [],
      removed: [],
    });
    await flushPromises();
    expect(app.find(".page__split").exists()).toBe(false);
    expect(app.get(".anl .page__body").text()).toContain(
      "Une anomalie se crée depuis une assertion en échec",
    );
  });
});

describe("clavier (R6)", () => {
  it("la liste n'a qu'un arrêt de tabulation ; ↑ ↓, Début et Fin choisissent", async () => {
    await openV3();
    const stops = () =>
      app
        .findAll(".anolist [data-item]")
        .filter((row) => row.attributes("tabindex") === "0")
        .map((row) => row.attributes("data-item"));
    const press = async (key: string) => {
      await app.get(`.anolist [data-item="${stops()[0] ?? ""}"]`).trigger("keydown", { key });
      await flushPromises();
    };
    expect(stops()).toEqual(["ANO-0042"]);
    await press("ArrowDown");
    expect(sheet()).toBe("ANO-0040");
    expect(document.activeElement?.getAttribute("data-item")).toBe("ANO-0040");
    await press("End");
    expect(stops()).toEqual(["ANO-0038"]);
    await press("ArrowDown");
    expect(sheet()).toBe("ANO-0038");
    await press("Home");
    expect(sheet()).toBe("ANO-0042");
  });
});

describe("traiter l'anomalie choisie (RE11)", () => {
  it("rejetée, elle quitte les ouvertes ; le détail la garde", async () => {
    await openV3();
    await choose("ANO-0040");
    await click(app, ".page__detail .page-bar button", "Changer le statut");
    await click(app, ".page__detail [role='menuitem']", "Rejetée");
    expect(store().get("ANO-0040")?.status).toBe("rejected");
    expect(listed()).toEqual(["ANO-0042", "ANO-0038"]);
    expect(sheet()).toBe("ANO-0040");
    expect(app.get(".page__detail .anosheet__step--now").text()).toBe("Rejetée");
    expect(app.get(".anl > .page-bar .fact").text()).toBe("2 ouvertes");
    // Plus rien à rejouer : aucun bouton plein.
    expect(app.find(".anl .button--primary").exists()).toBe(false);
  });

  it("agir dans l'anomalie montrée la choisit", async () => {
    await openV3();
    await click(app, ".page__detail .page-bar button", "Changer le statut");
    await app.get(".page__detail .follow__comment").trigger("focusin");
    await click(app, ".page__detail [role='menuitem']", "Rejetée");
    expect(listed()).toEqual(["ANO-0040", "ANO-0038"]);
    expect(sheet()).toBe("ANO-0042");
  });

  it("un commentaire en cours survit au choix d'une autre ligne, puis part avec le statut (R7)", async () => {
    await openV3();
    await app.get(".follow__comment").setValue("Reproduit en 3.0.3.");
    await choose("ANO-0040");
    expect(app.get<HTMLTextAreaElement>(".follow__comment").element.value).toBe("");
    await choose("ANO-0042");
    expect(app.get<HTMLTextAreaElement>(".follow__comment").element.value).toBe(
      "Reproduit en 3.0.3.",
    );
    await click(app, ".page__detail .page-bar button", "Changer le statut");
    await click(app, ".page__detail [role='menuitem']", "Prise en compte");
    expect(store().get("ANO-0042")?.history.at(-1)).toMatchObject({
      status: "acknowledged",
      text: "Reproduit en 3.0.3.",
    });
    expect(flat(app.get(".follow__event").text())).toMatch(/^Prise en compte.*« Reproduit en/);
    expect(app.get<HTMLTextAreaElement>(".follow__comment").element.value).toBe("");
  });

  it("un commentaire refusé reste dans le champ", async () => {
    await openV3();
    await app.get(".follow__comment").setValue("Reproduit en 3.0.3.");
    core.failNext("recette_anomaly_comment", { kind: "io", message: "Disque plein." });
    await click(app, ".follow__send", "Commenter");
    expect(app.get(".toast").text()).toContain("Disque plein.");
    expect(app.get<HTMLTextAreaElement>(".follow__comment").element.value).toBe(
      "Reproduit en 3.0.3.",
    );
  });

  it("un rejeu réussi propose la clôture sur place ; clôturée, elle quitte les ouvertes", async () => {
    await openV3((c) => {
      c.anomalies.replayPasses = true;
    });
    await choose("ANO-0038");
    await click(app, ".page__detail .page-bar button", "▶ Rejouer le test");
    const closing = app.get("dialog[open] .closing");
    expect(closing.text()).toContain("✓ Rejeu réussi");
    await closing.trigger("submit");
    await flushPromises();
    expect(store().get("ANO-0038")?.status).toBe("closed");
    expect(listed()).toEqual(["ANO-0042", "ANO-0040"]);
    expect(sheet()).toBe("ANO-0038");
    expect(app.get(".page__detail .anosheet__step--now").text()).toBe("Clôturée");
  });

  it("un rejeu en échec se lit sur place", async () => {
    await openV3((c) => {
      c.anomalies.replayPasses = false;
    });
    await choose("ANO-0038");
    await click(app, ".page__detail .page-bar button", "▶ Rejouer le test");
    expect(app.get(".page__detail .anosheet__failed").text()).toContain("la clôture est refusée");
    await click(app, ".anosheet__failed button", "Réouvrir en correction");
    expect(store().get("ANO-0038")?.status).toBe("inProgress");
    expect(app.find(".anosheet__failed").exists()).toBe(false);
  });
});

describe("filtrer (RE9, R8, 6.4-b bis)", () => {
  const spread = (c: FakeCore) => {
    add(c, "ANO-0021", "ANO-0035", { version: "boutique-v2", title: "Frais de port en double" });
    add(c, "ANO-0044", "ANO-0040", { environment: "Local", title: "Panier vidé" });
  };

  it("version, environnement et statut dans un seul menu, avec leurs nombres", async () => {
    await openV3(spread);
    expect(chips()).toEqual(["Ouvertes"]);
    await openFilter();
    expect(entries(".list-filter .menu__list > [role^='menuitem']")).toEqual([
      "Version v3",
      "Environnement Tous",
      "Statut Ouvertes",
    ]);
    await click(app, ".list-filter .menu__list > [role='menuitem']", "Statut");
    expect(entries(".menu__list--sub [role='menuitemradio']")).toEqual([
      "✓ Ouvertes 4",
      "Créées 1",
      "Prises en compte 0",
      "En correction 2",
      "À vérifier 1",
      "Clôturées 1",
      "Toutes 5",
    ]);
  });

  it("un critère posé se lit et se retire au-dessus de la liste", async () => {
    await openV3(spread);
    await filterBy("Environnement", RECETTE);
    expect(chips()).toEqual(["Ouvertes", RECETTE]);
    expect(listed()).toEqual(["ANO-0042", "ANO-0040", "ANO-0038"]);
    await app.get("[aria-label='Retirer Ouvertes du filtre']").trigger("click");
    await flushPromises();
    expect(chips()).toEqual([RECETTE]);
    expect(listed()).toEqual(["ANO-0042", "ANO-0040", "ANO-0038", "ANO-0035"]);
    await filterBy("Statut", "En correction");
    expect(chips()).toEqual(["En correction", RECETTE]);
    expect(listed()).toEqual(["ANO-0040"]);
    await filterBy("Environnement", "Tous les environnements");
    expect(listed()).toEqual(["ANO-0044", "ANO-0040"]);
  });

  it("ouverte depuis un environnement de la barre latérale, elle le filtre d'emblée", async () => {
    await open(spread);
    await app.get(".anoms [aria-label='Déplier Boutique v3']").trigger("click");
    await click(app, ".anoms__row--env", "Local");
    expect(chips()).toEqual(["Ouvertes", "Local"]);
    expect(listed()).toEqual(["ANO-0044"]);
    // La barre dit combien la version en a, quels que soient les critères.
    expect(app.get(".anl > .page-bar .fact").text()).toBe("4 ouvertes");
  });

  it("une autre version garde les critères, sauf un environnement qu'elle n'a pas", async () => {
    await openV3(spread);
    await filterBy("Statut", "Toutes");
    await filterBy("Environnement", RECETTE);
    await openFilter("Version");
    expect(entries(".menu__list--sub [role='menuitemradio']")).toEqual([
      "✓ v3 4",
      "v2 1",
      "Toutes les versions 5",
    ]);
    await click(app, ".menu__list--sub [role='menuitemradio']", "v2");
    expect(app.get(".anl > .page-bar h2").text()).toBe("Boutique v2");
    expect(chips()).toEqual([RECETTE]);
    expect(listed()).toEqual(["ANO-0021"]);

    await filterBy("Version", "v3");
    await filterBy("Environnement", "Local");
    await filterBy("Version", "v2");
    expect(chips()).toEqual([]);
    expect(listed()).toEqual(["ANO-0021"]);
  });

  it("toutes les versions : chaque ligne dit la sienne", async () => {
    await openV3(spread);
    await filterBy("Statut", "Toutes");
    await filterBy("Version", "Toutes les versions");
    expect(app.get(".anl > .page-bar h2").text()).toBe("Anomalies");
    const notes = app.findAll(".anolist .item__note").map((n) => n.text());
    expect(notes[0]).toBe("v3 · En correction");
    expect(notes.at(-1)).toBe("v2 · Clôturée");
  });

  it("une liste vide dit quels critères la vident ; le détail garde ce qu'il montrait", async () => {
    await openV3(spread);
    await choose("ANO-0040");
    await filterBy("Statut", "Prises en compte");
    expect(listed()).toEqual([]);
    expect(app.get(".page__list [role=status]").text()).toBe(
      "Aucune anomalie prise en compte de Boutique v3. 5 autres sont masquées.",
    );
    expect(sheet()).toBe("ANO-0040");
    await filterBy("Version", "v2");
    await filterBy("Statut", "Ouvertes");
    expect(app.get(".page__list [role=status]").text()).toBe(
      "Aucune anomalie ouverte de Boutique v2. 1 clôturée est masquée.",
    );
    // Rien n'a encore été montré dans cette page.
    expect(app.get(".page__detail").text()).toBe("Aucune anomalie sélectionnée.");
  });

  it("une seule version, un seul environnement : ils ne se choisissent pas", async () => {
    await openV3();
    await openFilter();
    expect(entries(".list-filter .menu__list > [role^='menuitem']")).toEqual(["Statut Ouvertes"]);
  });
});

describe("retrouver sa place (RE12, R6)", () => {
  it("le choix et le filtre appartiennent à l'onglet", async () => {
    await openV3();
    await filterBy("Statut", "Toutes");
    await choose("ANO-0035");
    const tab = useWindowsStore().activeTab;
    expect(core.calls.filter((c) => c.cmd === "layout_show_step").at(-1)?.args).toMatchObject({
      tab: tab?.id,
      step: { kind: "other", id: "ANO-0035" },
    });
    // Un autre onglet, puis retour.
    await useWindowsStore().pin(tab?.id ?? "");
    await click(app, '[role="treeitem"]', "Lister");
    expect(app.find(".anl").exists()).toBe(false);
    const windows = useWindowsStore();
    await windows.activate(windows.activeZone?.id ?? "", tab?.id ?? "");
    await flushPromises();
    expect(chips()).toEqual([]);
    expect(sheet()).toBe("ANO-0035");
  });

  it("une anomalie créée ailleurs se range en tête sans prendre la place de celle qu'on lit", async () => {
    await openV3();
    expect(sheet()).toBe("ANO-0042");
    add(core, "ANO-0043", "ANO-0040", { title: "Panier vidé" });
    await core.emit(EVENTS.project, {
      projectId: BOUTIQUE_TESTS,
      scope: "recette",
      path: null,
      origin: "",
      renamed: [],
      removed: [],
    });
    await flushPromises();
    expect(listed()).toEqual(["ANO-0043", "ANO-0042", "ANO-0040", "ANO-0038"]);
    expect(sheet()).toBe("ANO-0042");
    // Elle seule se relit : les autres le seront quand la page les montrera.
    expect(core.calls.filter((c) => c.cmd === "recette_anomaly").map((c) => c.args.id)).toEqual([
      "ANO-0042",
      "ANO-0042",
    ]);
  });
});
