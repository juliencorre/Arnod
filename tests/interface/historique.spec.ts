/**
 * Version 1 (`docs/plan-v1.md`) : historique des envois (5.1-c bis). Chaque réponse reçue
 * rejoint l'historique de la requête, gardé sur le poste ; « Historique », dans le ⋯ de la réponse,
 * le liste, chaque envoi se déplie (corps, en-têtes, envoyé, assertions) et se compare au
 * précédent ; « Effacer » se rattrape par « Annuler ». Étude des parcours (X2) : plus d'horloge.
 */
import { clearMocks } from "@tauri-apps/api/mocks";
import { flushPromises } from "@vue/test-utils";
import { afterEach, describe, expect, it } from "vitest";

import { formatSentAt } from "@/lib/format";

import type { FakeCore } from "../fakeCore";
import { okOutcome } from "../fakeWorkbench";
import type { AppWrapper } from "../mountApp";
import { click, openProject, openResponseTab } from "../workbench/helpers";

let app: AppWrapper | undefined;

afterEach(() => {
  app?.unmount();
  app = undefined;
  clearMocks();
  document.body.innerHTML = "";
});

async function sendTwice(): Promise<{ app: AppWrapper; core: FakeCore }> {
  const opened = await openProject();
  await click(opened.app, '[role="treeitem"]', "Santé");
  const base = okOutcome();
  opened.core.workbench.nextSend = okOutcome({
    response: {
      ...base.response,
      headers: [...base.response.headers, ["Location", "/sante/1"]],
      totalMs: 38,
    },
  });
  await opened.app.get("form.editor__line").trigger("submit");
  await flushPromises();
  opened.core.workbench.nextSend = okOutcome();
  await opened.app.get("form.editor__line").trigger("submit");
  await flushPromises();
  return opened;
}

function openHistory(wrapper: AppWrapper): Promise<void> {
  return openResponseTab(wrapper, "Historique");
}

describe("historique des envois (5.1-c bis)", () => {
  it("format des heures : aujourd'hui, hier, sinon le jour", () => {
    const now = new Date(2026, 10, 27, 10, 0).getTime();
    expect(formatSentAt(new Date(2026, 10, 27, 9, 14).getTime(), now)).toBe("auj. 09:14");
    expect(formatSentAt(new Date(2026, 10, 26, 17, 20).getTime(), now)).toBe("hier 17:20");
    expect(formatSentAt(new Date(2026, 10, 4, 11, 40).getTime(), now)).toBe("4 nov. 11:40");
  });

  it("chaque envoi rejoint l'Historique, compté dans ⋯, le plus récent déplié et comparé", async () => {
    let core: FakeCore;
    ({ app, core } = await sendTwice());
    expect(core.commands().filter((c) => c === "request_send")).toHaveLength(2);
    await click(app, ".result__more");
    const entry = app.findAll('[role="menuitem"]').find((i) => i.text().startsWith("Historique"));
    expect(entry?.text()).toBe("Historique2");
    await entry?.trigger("click");
    await flushPromises();
    // La liste dit elle-même combien elle en garde : pas de compteur dans la rangée.
    expect(app.get('.result__tab[aria-selected="true"]').text()).toBe("Historique");

    expect(app.get(".history__count").text()).toBe("2 envois sur ce poste, hors Git");
    const rows = app.findAll(".history__row");
    expect(rows.map((r) => r.attributes("aria-expanded"))).toEqual(["true", "false"]);
    expect(rows[0]?.text()).toContain("200");
    expect(rows[0]?.text()).toContain("45 ms");
    expect(rows[0]?.get(".history__checks").text()).toBe("✓ 1/1");
    const compare = app.get(".history__compare").text();
    expect(compare).toMatch(
      /^Comparé à auj\. \d\d:\d\d : l'en-tête Location a disparu ; 7 ms de plus\./,
    );

    await click(app, ".history__compare .link", "Voir les différences");
    expect(core.commands()).toContain("history_diff");
    expect(app.findAll(".history__diff li").map((li) => li.text())).toEqual([
      "−Retiré : Location: /sante/1",
    ]);

    // Les parties de l'envoi déplié.
    await app.get('.history__parts input[value="headers"]').setValue(true);
    expect(app.findAll(".history__pairs .facts__row").map((r) => r.text())).toContain(
      "content-typeapplication/json",
    );
    await app.get('.history__parts input[value="checks"]').setValue(true);
    expect(app.get(".history__assertions").text()).toContain("responseTime");
  });

  it("un envoi se déplie sur place, l'autre se replie", async () => {
    ({ app } = await sendTwice());
    await openHistory(app);
    const rows = app.findAll(".history__row");
    await rows[1]?.trigger("click");
    await flushPromises();
    expect(app.findAll(".history__row").map((r) => r.attributes("aria-expanded"))).toEqual([
      "false",
      "true",
    ]);
    // Le plus ancien n'a rien à quoi se comparer.
    expect(app.find(".history__compare").exists()).toBe(false);
  });

  it("X2 : plus d'horloge près des faits ; l'Historique est gardé au retour (X9)", async () => {
    ({ app } = await sendTwice());
    expect(app.find(".history").exists()).toBe(false);
    expect(app.find('[aria-label="Historique des envois"]').exists()).toBe(false);
    await openHistory(app);
    expect(app.find(".history").exists()).toBe(true);
    expect(app.get('.result__tab[aria-selected="true"]').text()).toBe("Historique");
    // Une autre requête, puis retour : le résultat rouvre sur l'Historique.
    await click(app, '[role="treeitem"]', "Lister");
    await click(app, '[role="treeitem"]', "Santé");
    expect(app.find(".history").exists()).toBe(true);
  });

  it("« Effacer » vide l'historique, « Annuler » le remet", async () => {
    let core: FakeCore;
    ({ app, core } = await sendTwice());
    await openHistory(app);
    await click(app, ".history button", "Effacer");
    expect(app.get(".history__empty").text()).toContain("Aucun envoi gardé");
    expect(app.get(".toast__message").text()).toBe("2 envois effacés de l'historique.");
    await app.get(".toast__action").trigger("click");
    await flushPromises();
    expect(core.commands()).toContain("history_restore");
    await flushPromises();
    expect(app.findAll(".history__row")).toHaveLength(2);
  });
});
