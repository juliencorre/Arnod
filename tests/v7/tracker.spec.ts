/**
 * V7 lot E2 : outil de suivi du fabricant (docs/plan-v7.md, AN3 ; 6.4-f, 6.4-a, 6.4-c), sur le
 * faux cœur : relier Jira (correspondance des statuts, jeton jamais montré), « Créer aussi dans
 * Jira » à la création, le ticket dans l'en-tête de l'anomalie, la synchronisation après un
 * changement de statut et ce qui revient de l'outil. Les règles et les appels aux API sont testés
 * côté Rust (`core/src/recette/tracker_tests.rs`, faux serveurs GitHub, GitLab et Jira).
 */
import { clearMocks } from "@tauri-apps/api/mocks";
import { flushPromises } from "@vue/test-utils";
import { afterEach, describe, expect, it } from "vitest";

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

async function open(extra?: (core: FakeCore) => void): Promise<FakeCore> {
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
    boutiqueAnomalies(c.anomalies, BOUTIQUE_TESTS, "boutique-v3");
    extra?.(c);
  }));
  await flushPromises();
  return core;
}

function linkJira(c: FakeCore): void {
  c.anomalies.trackers[BOUTIQUE_TESTS] = {
    kind: "jira",
    host: "acme.atlassian.net",
    project: "BOUT",
    user: "recette@acme.fr",
    mapping: [],
  };
  c.anomalies.tokens["arnod-outil:jira:acme.atlassian.net"] = "jeton";
  c.anomalies.trackers[BOUTIQUE_TESTS].mapping = [
    { arnod: "created", tracker: "À faire" },
    { arnod: "acknowledged", tracker: "À faire" },
    { arnod: "inProgress", tracker: "En cours" },
    { arnod: "toVerify", tracker: "Résolu" },
    { arnod: "closed", tracker: "Fermé" },
    { arnod: "rejected", tracker: "Ne sera pas corrigé" },
  ];
}

function field(label: string): HTMLInputElement {
  const dialog = document.querySelector("#tracker-dialog");
  const target = [...(dialog?.querySelectorAll("label") ?? [])].find(
    (l) => l.textContent.trim() === label,
  );
  const input = document.getElementById(target?.htmlFor ?? "");
  if (!(input instanceof HTMLInputElement)) throw new Error(`champ « ${label} » absent`);
  return input;
}

function type(input: HTMLInputElement, value: string): void {
  input.value = value;
  input.dispatchEvent(new Event("input"));
}

function dialogButton(label: string): HTMLButtonElement {
  const button = [...document.querySelectorAll<HTMLButtonElement>("dialog[open] button")].find(
    (b) => b.textContent.trim().startsWith(label),
  );
  if (!button) throw new Error(`« ${label} » absent de la fenêtre`);
  return button;
}

/** Une entrée du « ⋯ » de la page ; `within` : de l'anomalie montrée à droite de la liste. */
async function choose(label: string, within = ""): Promise<void> {
  await page().get(`${within} .page-bar__more`).trigger("click");
  await flushPromises();
  await click(page(), `${within} .page-bar [role="menuitem"]`, label);
}

describe("relier l'outil du fabricant (6.4-f, AN3)", () => {
  it("relie Jira avec la correspondance proposée ; le jeton va au coffre, pas au projet", async () => {
    const core = await open((c) => {
      c.anomalies.badToken = "périmé";
    });
    await click(page(), ".anoms__row", "Toutes les anomalies");
    await choose("Relier l'outil du fabricant");
    const form = document.querySelector<HTMLFormElement>("#tracker-dialog");
    expect(form?.textContent).toContain("non relié");
    const rows = [...(form?.querySelectorAll(".trk__map tbody tr") ?? [])].map((r) =>
      [r.querySelector("th")?.textContent.trim(), r.querySelector("input")?.value].join(" ⇄ "),
    );
    expect(rows).toEqual([
      "Créée ⇄ À faire",
      "Prise en compte ⇄ À faire",
      "En correction ⇄ En cours",
      "Corrigée · à vérifier ⇄ Résolu",
      "Clôturée ⇄ Fermé",
      "Rejetée ⇄ Ne sera pas corrigé",
    ]);
    type(field("Adresse"), "https://acme.atlassian.net/");
    type(field("Projet"), "bout");
    type(field("Compte"), "recette@acme.fr");
    type(field("Jeton"), "périmé");
    dialogButton("Relier").click();
    await flushPromises();
    expect(document.querySelector("#tracker-dialog [role=alert]")?.textContent).toContain(
      "refuse le jeton",
    );

    type(field("Jeton"), "jeton-valide");
    dialogButton("Relier").click();
    await flushPromises();
    expect(core.anomalies.trackers[BOUTIQUE_TESTS]).toMatchObject({
      kind: "jira",
      host: "acme.atlassian.net",
      project: "BOUT",
    });
    expect(JSON.stringify(core.anomalies.trackers[BOUTIQUE_TESTS])).not.toContain("jeton");
    expect(document.querySelector("dialog[open] #tracker-dialog")).toBeNull();
    // Relié, le « ⋯ » dit où.
    await page().get(".page-bar__more").trigger("click");
    expect(page().get('.page-bar [role="menuitem"]').text()).toContain(
      "Jira · acme.atlassian.net · projet BOUT",
    );
  });

  it("en GitHub, le dépôt s'écrit « équipe/projet »", async () => {
    await open();
    await click(page(), ".anoms__row", "Toutes les anomalies");
    await choose("Relier l'outil du fabricant");
    const github = [...document.querySelectorAll<HTMLInputElement>("#tracker-dialog input")].find(
      (i) => i.type === "radio" && i.value === "github",
    );
    github?.dispatchEvent(new Event("change"));
    await flushPromises();
    expect(field("Adresse").value).toBe("github.com");
    type(field("Dépôt"), "boutique");
    type(field("Jeton"), "jeton");
    dialogButton("Relier").click();
    await flushPromises();
    expect(document.querySelector("#tracker-dialog [role=alert]")?.textContent).toContain(
      "équipe/projet",
    );
  });
});

describe("ticket d'une anomalie (6.4-a, 6.4-c, AN3)", () => {
  it("« Créer aussi dans Jira » crée le ticket avec l'anomalie", async () => {
    const core = await open((c) => {
      linkJira(c);
      c.workbench.requests.set(
        "Clients/creer.yml",
        newRequest("Créer", {
          method: "POST",
          url: "{{baseUrl}}/orders",
          assertions: [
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
    await click(page(), ".check__link", "Créer une anomalie");
    const form = document.querySelector("#anomaly-dialog");
    expect(form?.textContent).toContain("Ticket chez le fabricant");
    expect(form?.textContent).toContain("Créer aussi dans Jira · BOUT");
    dialogButton("Créer l'anomalie").click();
    await flushPromises();
    const created = [...(core.anomalies.projects[BOUTIQUE_TESTS]?.values() ?? [])].find(
      (a) => a.ticket,
    );
    expect(created?.ticket).toMatchObject({ key: "BOUT-1287", status: "À faire" });
    expect(document.body.textContent).toContain("ticket BOUT-1287");
  });

  it("montre le ticket, synchronise après un statut et reprend ce que dit l'outil", async () => {
    const core = await open((c) => {
      linkJira(c);
    });
    await click(page(), ".anoms__row", "Toutes les anomalies");
    await click(page(), ".anl .item", "ANO-0042");
    await choose("Créer le ticket dans Jira", ".page__detail");
    expect(page().get(".anosheet__ticket").text()).toContain("BOUT-1287");
    expect(page().get(".anosheet__ticket").text()).toContain("Jira · À faire · synchronisé");

    // Un statut changé dans Arnod part vers le ticket.
    await click(page(), ".page-bar button", "Changer le statut");
    await click(page(), '[role="menuitem"]', "En correction");
    await flushPromises();
    const a = core.anomalies.projects[BOUTIQUE_TESTS]?.get("ANO-0042");
    expect(a?.ticket?.status).toBe("En cours");
    expect(a?.ticket?.seen).toBe(a?.history.length);
    expect(core.calls.filter((c) => c.cmd === "recette_anomaly_sync")).toHaveLength(1);

    // Le fabricant résout et commente : « Synchroniser » le reprend.
    core.anomalies.remote["BOUT-1287"] = {
      status: "Fermé",
      comments: [{ author: "Léa", body: "Corrigé en 3.0.4." }],
    };
    await choose("Synchroniser", ".page__detail");
    expect(page().get(".anosheet__step--now").text()).toBe("Corrigée · à vérifier");
    expect(page().get(".follow__history").text()).toContain("Léa (fabricant)");
    expect(page().get(".anosheet__ticket").text()).toContain("Fermé");
  });
});
