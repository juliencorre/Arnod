/**
 * V7 lot E1 : anomalies (docs/plan-v7.md, 6.4-a à 6.4-e), sur le faux cœur : « Créer une
 * anomalie » depuis une assertion en échec (préremplie), « Ajouter à ANO-… » quand une est
 * ouverte, la section et le tableau par version et environnement, le suivi (statut, commentaire)
 * et la clôture par un rejeu réussi. Les règles sont testées côté Rust
 * (`core/src/recette/anomalies_tests.rs`).
 */
import { clearMocks } from "@tauri-apps/api/mocks";
import { flushPromises } from "@vue/test-utils";
import { afterEach, describe, expect, it } from "vitest";

import { age, matches, nextStatuses, openClosed, shortDate } from "@/lib/anomalies";
import type { AnomalySummary } from "@/types/ipc";

import { boutiqueAnomalies } from "../fakeAnomalies";
import type { FakeCore } from "../fakeCore";
import { boutique } from "../fakeRecette";
import { BOUTIQUE_TESTS } from "../fixtures";
import type { AppWrapper } from "../mountApp";
import { newRequest, okOutcome } from "../fakeWorkbench";
import { click, openProject, openResponseTab } from "../workbench/helpers";

let app: AppWrapper | undefined;
const RECETTE = "Recette fonctionnelle";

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

async function open(seed: boolean, extra?: (core: FakeCore) => void): Promise<FakeCore> {
  let core: FakeCore;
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
    if (seed) boutiqueAnomalies(c.anomalies, BOUTIQUE_TESTS, "boutique-v3");
    extra?.(c);
  }));
  await flushPromises();
  return core;
}

/** « Créer » de « Clients » échoue sur `headers.Location` (6.4-a) ; ses assertions sont ouvertes. */
async function sendFailing(seed = false, products = [boutique()]): Promise<FakeCore> {
  const core = await open(seed, (c) => {
    c.recette.products[BOUTIQUE_TESTS] = products;
    const base = newRequest("Créer", { method: "POST" });
    c.workbench.requests.set(
      "Clients/creer.yml",
      newRequest("Créer", {
        method: "POST",
        url: "{{baseUrl}}/orders",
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
    const sent = okOutcome();
    c.workbench.nextSend = okOutcome({
      passed: false,
      sent: sent.sent ? { ...sent.sent, environment: RECETTE } : null,
      assertions: [
        ...sent.assertions,
        {
          id: "location",
          target: "headers.Location",
          passed: false,
          message: "En-tête Location absent de la réponse.",
          actual: null,
          ignored: false,
        },
      ],
    });
  });
  await click(page(), '[role="treeitem"]', "Créer");
  await page().get(".editor__line").trigger("submit");
  await flushPromises();
  await openResponseTab(page(), "Assertions");
  return core;
}

function dialogButton(label: string): HTMLButtonElement {
  const button = [...document.querySelectorAll<HTMLButtonElement>("dialog[open] button")].find(
    (b) => b.textContent.trim().startsWith(label),
  );
  if (!button) throw new Error(`« ${label} » absent de la fenêtre`);
  return button;
}

/** Choisit une option de l'un des deux filtres du tableau, par sa valeur. */
async function pick(label: string, value: string): Promise<void> {
  await page().get(`.anl [aria-label="${label}"] input[value="${value}"]`).setValue(true);
  await flushPromises();
}

async function openAnomalyTab(id: string): Promise<void> {
  await click(page(), ".anoms__row", "Toutes les anomalies");
  await pick("Statut des anomalies", "all");
  await click(page(), ".anl__id", id);
}

/** Boutons pleins de la page montrée. */
function filled(): string[] {
  return page()
    .findAll(".page .button--primary")
    .map((b) => b.text());
}

describe("anomalies : affichage (pur)", () => {
  it("ne propose jamais « Clôturée » ; une anomalie fermée ne se rouvre qu'en correction", () => {
    expect(nextStatuses("created")).toEqual(["acknowledged", "inProgress", "toVerify", "rejected"]);
    expect(nextStatuses("toVerify")).not.toContain("closed");
    expect(nextStatuses("closed")).toEqual(["inProgress"]);
    expect(nextStatuses("rejected")).toEqual(["inProgress"]);
  });

  it("filtre, compte et date comme 6.4-b", () => {
    const a = { status: "acknowledged" } as AnomalySummary;
    expect(matches(a, "open")).toBe(true);
    expect(matches(a, "created")).toBe(true);
    expect(matches({ ...a, status: "rejected" }, "closed")).toBe(true);
    expect(openClosed(4, 3)).toBe("4 ouvertes · 3 clôturées");
    expect(openClosed(0, 0)).toBe("0 ouverte");
    expect(openClosed(1, 1)).toBe("1 ouverte · 1 clôturée");
    const now = Date.UTC(2026, 10, 6, 12, 5);
    expect(age("2026-11-06T10:05", now)).toBe("2 h");
    expect(age("2026-11-02T10:05", now)).toBe("4 j");
    expect(age("2026-11-06T12:00", now)).toBe("5 min");
    expect(shortDate("2026-11-06T10:05")).toMatch(/^06\/11 \d\d:05$/);
  });
});

describe("créer une anomalie (6.4-a, a bis, AN1)", () => {
  it("« Créer une anomalie » ouvre la fenêtre préremplie, puis crée ANO-0001", async () => {
    const core = await sendFailing();
    await click(page(), ".check__link", "Créer une anomalie");
    expect(core.calls.find((c) => c.cmd === "recette_anomaly_proposal")?.args).toMatchObject({
      path: "Clients/creer.yml",
    });
    const form = document.querySelector<HTMLFormElement>("#anomaly-dialog");
    expect(form).not.toBeNull();
    const title = form?.querySelector<HTMLInputElement>("input[type=text]");
    expect(title?.value).toBe("En-tête Location absent de la réponse");
    expect(form?.querySelector<HTMLSelectElement>("select")?.value).toBe("boutique-v3");
    expect(form?.textContent).toContain(RECETTE);
    expect(form?.textContent).toContain("headers.Location");
    expect(form?.textContent).toContain("📎 réponse complète");

    dialogButton("Créer l'anomalie").click();
    await flushPromises();
    const created = core.anomalies.projects[BOUTIQUE_TESTS]?.get("ANO-0001");
    expect(created?.status).toBe("created");
    expect(created?.environment).toBe(RECETTE);
    expect(created?.version).toBe("boutique-v3");
    expect(document.querySelector("dialog[open] #anomaly-dialog")).toBeNull();
    expect(document.body.textContent).toContain("Anomalie ANO-0001 créée");

    // 6.4-a bis : l'échec est déjà signalé, « Ajouter à ANO-0001 » remplace la création.
    expect(page().text()).toContain("Déjà signalé : ANO-0001");
    await click(page(), ".check__link", "Ajouter à ANO-0001");
    const history = core.anomalies.projects[BOUTIQUE_TESTS]?.get("ANO-0001")?.history ?? [];
    expect(history.map((e) => e.kind)).toEqual(["created", "occurrence"]);
  });

  it("refuse une anomalie sans titre et le dit dans la fenêtre", async () => {
    await sendFailing();
    await click(page(), ".check__link", "Créer une anomalie");
    const title = document.querySelector<HTMLInputElement>("#anomaly-dialog input[type=text]");
    if (!title) throw new Error("titre absent");
    title.value = "  ";
    title.dispatchEvent(new Event("input"));
    dialogButton("Créer l'anomalie").click();
    await flushPromises();
    expect(document.querySelector("#anomaly-dialog [role=alert]")?.textContent).toContain(
      "Donnez un titre",
    );
  });
});

describe("signaler sans produit (6.4-a, docs/plan-creer-en-glissant.md, CG9)", () => {
  /** Champ de la fenêtre, par son libellé. */
  function field(label: string): HTMLInputElement {
    const form = document.querySelector("#anomaly-dialog");
    const found = [...(form?.querySelectorAll("label") ?? [])].find(
      (l) => l.textContent.trim() === label,
    );
    const input = found ? document.getElementById(found.htmlFor) : null;
    if (!(input instanceof HTMLInputElement)) throw new Error(`champ « ${label} » absent`);
    return input;
  }

  async function type(label: string, value: string): Promise<void> {
    const input = field(label);
    input.value = value;
    input.dispatchEvent(new Event("input"));
    await flushPromises();
  }

  it("la fenêtre demande le produit et sa version, et les crée avec l'anomalie", async () => {
    const core = await sendFailing(false, []);
    expect(page().find("section.products").exists()).toBe(false);
    await click(page(), ".check__link", "Créer une anomalie");
    expect(document.querySelector("#anomaly-dialog")?.textContent).not.toContain("Aucun produit");
    expect(field("Produit").value).toBe("");
    expect(field("Version").value).toBe("v1");
    await type("Produit", "Boutique");
    dialogButton("Créer l'anomalie").click();
    await flushPromises();

    expect(core.recette.products[BOUTIQUE_TESTS]).toMatchObject([
      { name: "Boutique", versions: [{ number: "v1" }] },
    ]);
    expect(core.anomalies.projects[BOUTIQUE_TESTS]?.get("ANO-0001")).toMatchObject({
      product: "boutique",
      version: "boutique-v1",
    });
    expect(document.body.textContent).toContain("Anomalie ANO-0001 créée");
    // La barre latérale les montre aussitôt.
    expect(page().get("section.products").text()).toContain("Boutique");
    expect(page().get("section.anoms").text()).toContain("Boutique v1");
  });

  it("sans nom de produit, la fenêtre dit quoi donner, garde la saisie et ne crée rien", async () => {
    const core = await sendFailing(false, []);
    await click(page(), ".check__link", "Créer une anomalie");
    await type("Version", "v3");
    dialogButton("Créer l'anomalie").click();
    await flushPromises();
    expect(document.querySelector("#anomaly-dialog [role=alert]")?.textContent).toContain(
      "Donnez un nom de produit.",
    );
    expect(field("Version").value).toBe("v3");
    expect(core.recette.products[BOUTIQUE_TESTS]).toEqual([]);
    expect(core.anomalies.projects[BOUTIQUE_TESTS]?.size ?? 0).toBe(0);
  });

  it("un produit sans version est proposé ; sa première version s'y ajoute", async () => {
    const core = await sendFailing(false, [{ id: "boutique", name: "Boutique", versions: [] }]);
    await click(page(), ".check__link", "Créer une anomalie");
    expect(field("Produit").value).toBe("Boutique");
    dialogButton("Créer l'anomalie").click();
    await flushPromises();
    expect(core.recette.products[BOUTIQUE_TESTS]).toMatchObject([
      { id: "boutique", versions: [{ id: "boutique-v1", number: "v1" }] },
    ]);
    expect(core.anomalies.projects[BOUTIQUE_TESTS]?.get("ANO-0001")?.version).toBe("boutique-v1");
  });

  it("une version existe : la liste reste, rien n'est à saisir", async () => {
    const core = await sendFailing();
    await click(page(), ".check__link", "Créer une anomalie");
    expect(() => field("Produit")).toThrow();
    expect(document.querySelector("#anomaly-dialog select")).not.toBeNull();
    dialogButton("Créer l'anomalie").click();
    await flushPromises();
    expect(core.calls.find((c) => c.cmd === "recette_anomaly_create")?.args).toMatchObject({
      place: null,
    });
  });
});

describe("suivre les anomalies (6.4-b, AN2)", () => {
  it("la section range par version ; le tableau filtre par statut et par environnement", async () => {
    await open(true);
    const section = page().get('section[aria-label="Anomalies de boutique-tests"]');
    expect(section.text()).toContain("Boutique v3");
    await click(page(), ".anoms__row", "Boutique v3");
    const tab = page().get(".anl");
    expect(tab.get(".page-bar h2").text()).toBe("Boutique v3");
    expect(tab.get(".page-bar .fact").text()).toBe("3 ouvertes");
    expect(tab.text()).toContain("3 ouvertes · 1 clôturée");
    const filters = tab
      .findAll('[aria-label="Statut des anomalies"] label')
      .map((f) => f.text().replace(/\s+/g, " "));
    expect(filters).toEqual([
      "Ouvertes 3",
      "Créées 1",
      "En correction 1",
      "À vérifier 1",
      "Clôturées 1",
      "Toutes",
    ]);
    expect(tab.findAll("tbody tr").map((r) => r.get(".anl__id").text())).toEqual([
      "ANO-0042",
      "ANO-0040",
      "ANO-0038",
    ]);
    await pick("Statut des anomalies", "closed");
    expect(page().findAll(".anl tbody tr")).toHaveLength(1);
    expect(page().get(".anl tbody").text()).toContain("Clôturée");
    // Un environnement sans anomalie : le tableau le dit ; « Tous » les rend.
    await pick("Environnement", "Local");
    expect(page().find(".anl tbody").exists()).toBe(false);
    expect(page().get(".anl .page__body").text()).toContain("Aucune anomalie ici.");
    expect(page().get(".page-bar .fact").text()).toBe("aucune ouverte");
    await pick("Environnement", "");
    expect(page().findAll(".anl tbody tr")).toHaveLength(1);
    // Le cycle est derrière « ? » ; « Anomalies › » ramène à toutes les versions.
    expect(page().get(".page-bar .help__text").text()).toContain("Créée → Prise en compte");
    await click(page(), ".page-bar__crumb", "Anomalies");
    expect(page().get(".page-bar h2").text()).toBe("Anomalies");
  });

  it("change le statut avec le commentaire saisi, puis commente (6.4-c)", async () => {
    const core = await open(true);
    await openAnomalyTab("ANO-0042");
    const tab = page().get(".ano");
    expect(tab.get(".page-bar").text()).toContain("ANO-0042");
    expect(tab.get(".page-bar .state-tag").text()).toBe("Créée");
    expect(tab.get(".page__facts").text()).toContain(RECETTE);
    expect(filled()).toEqual(["▶ Rejouer le test"]);
    expect(tab.get(".ano__step--now").text()).toBe("Créée");
    expect(tab.text()).toContain("POST /orders");
    // « Commenter » n'est là que lorsqu'il y a de quoi.
    expect(page().find(".ano__send").exists()).toBe(false);
    await tab.get(".ano__comment").setValue("Reproduit chez le fabricant.");
    await click(page(), ".page-bar button", "Changer le statut");
    const items = page().findAll('[role="menuitem"]');
    expect(items.map((i) => i.text())).not.toContain("Clôturée");
    await click(page(), '[role="menuitem"]', "Prise en compte");
    const a = core.anomalies.projects[BOUTIQUE_TESTS]?.get("ANO-0042");
    expect(a?.status).toBe("acknowledged");
    expect(a?.history.at(-1)?.text).toBe("Reproduit chez le fabricant.");
    expect(page().get(".ano__step--now").text()).toBe("Prise en compte");

    await page().get(".ano__comment").setValue("Livraison prévue en 3.0.4.");
    await click(page(), ".ano__send", "Commenter");
    expect(page().get(".ano__history").text()).toContain("« Livraison prévue en 3.0.4. »");
  });
});

describe("clôturer par rejeu (6.4-d, 6.4-e, R7)", () => {
  it("un rejeu réussi ouvre la clôture ; « Clôturer l'anomalie » la ferme", async () => {
    const core = await open(true, (c) => {
      c.anomalies.replayPasses = true;
    });
    await openAnomalyTab("ANO-0038");
    expect(page().find(".closing").exists()).toBe(false);
    await click(page(), ".page-bar button", "▶ Rejouer le test");
    expect(core.calls.find((c) => c.cmd === "recette_anomaly_replay")?.args).toMatchObject({
      id: "ANO-0038",
    });
    const panel = page().get("dialog[open] .closing");
    expect(panel.text()).toContain("✓ Rejeu réussi");
    // Remise à plus tard, la clôture reste l'action principale ; le rejeu passe sous « ⋯ ».
    dialogButton("Annuler").click();
    await flushPromises();
    expect(page().find("dialog[open]").exists()).toBe(false);
    expect(filled()).toContain("Clôturer…");
    await page().get(".page-bar__more").trigger("click");
    await flushPromises();
    expect(
      page()
        .findAll('.page-bar [role="menuitem"]')
        .map((i) => i.text()),
    ).toContain("Rejouer le test");
    await click(page(), ".page-bar button", "Clôturer…");
    await panel.get("input[type=text]").setValue("3.0.4");
    await panel.get("textarea").setValue("Le contrôleur ajoute l'en-tête.");
    await panel.trigger("submit");
    await flushPromises();
    const a = core.anomalies.projects[BOUTIQUE_TESTS]?.get("ANO-0038");
    expect(a?.status).toBe("closed");
    expect(a?.resolution).toMatchObject({ kind: "fixed", fixedIn: "3.0.4", cause: "code" });
    expect(page().get(".ano__step--now").text()).toBe("Clôturée");
    expect(page().find(".closing").exists()).toBe(false);
    expect(filled()).toEqual([]);
    expect(page().get(".ano__resolved").text()).toContain("Corrigée en 3.0.4");
  });

  it("un rejeu en échec refuse la clôture et propose « Réouvrir en correction »", async () => {
    const core = await open(true, (c) => {
      c.anomalies.replayPasses = false;
    });
    await openAnomalyTab("ANO-0038");
    await click(page(), ".page-bar button", "▶ Rejouer le test");
    const failed = page().get(".ano__failed");
    expect(failed.text()).toContain("✗ Rejeu en échec");
    expect(failed.text()).toContain("la clôture est refusée");
    expect(page().find(".closing").exists()).toBe(false);
    await click(page(), ".ano__failed button", "Réouvrir en correction");
    expect(core.anomalies.projects[BOUTIQUE_TESTS]?.get("ANO-0038")?.status).toBe("inProgress");
    expect(page().find(".ano__failed").exists()).toBe(false);
  });
});
