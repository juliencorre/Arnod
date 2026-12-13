/**
 * Corps de la réponse (`docs/plan-mvp-a-reponse.md`, écran 5.1-b bis) : format, aperçu, copier,
 * enregistrer, effacer, filtre JSONPath et vérification tirée d'un résultat, clavier compris.
 */
import { clearMocks } from "@tauri-apps/api/mocks";
import { flushPromises } from "@vue/test-utils";
import { afterEach, describe, expect, it, vi } from "vitest";

import { EVENTS } from "@/lib/ipc";
import { FILTER_DEBOUNCE_MS } from "@/stores/response";
import { AUTOSAVE_MS } from "@/stores/workbench";
import type { SendPhases, SendProgress } from "@/types/ipc";

import type { FakeCore } from "../fakeCore";
import { BOUTIQUE_TESTS } from "../fixtures";
import { okOutcome } from "../fakeWorkbench";
import type { AppWrapper } from "../mountApp";
import { click, openProject } from "./helpers";

const ORDER =
  '{"id":"ord_8F2kQ","items":[{"sku":"TSH-BLU-M","qty":2},{"sku":"MUG-NOIR","qty":1}],"total":47.82}';

let app: AppWrapper | undefined;

afterEach(() => {
  app?.unmount();
  app = undefined;
  clearMocks();
  document.body.innerHTML = "";
});

function respond(core: FakeCore, body: string, type: string, truncated = false): void {
  core.workbench.nextSend = okOutcome({
    response: {
      status: 201,
      statusText: "Created",
      headers: [["content-type", type]],
      body,
      truncated,
      sizeBytes: body.length,
      waitMs: 30,
      receiveMs: 2,
      totalMs: 32,
      timeline: {
        dnsMs: null,
        connectMs: null,
        secure: false,
        serverMs: 30,
        receiveMs: 2,
        totalMs: 32,
      },
    },
  });
}

/** Ouvre « Créer » et l'envoie ; la réponse est `body` de type `type`. */
async function sent(
  body = ORDER,
  type = "application/json",
  truncated = false,
): Promise<{ app: AppWrapper; core: FakeCore }> {
  const opened = await openProject((core) => {
    respond(core, body, type, truncated);
  });
  await click(opened.app, '[role="treeitem"]', "Créer");
  await opened.app.get(".editor__line").trigger("submit");
  await flushPromises();
  return opened;
}

async function filter(expression: string): Promise<void> {
  if (!app) throw new Error("application non montée");
  // Étude des parcours (E3) : le filtre s'ouvre par l'entonnoir de la barre du corps.
  if (!app.find(".filter__input").exists()) {
    await click(app, '.body__tool[aria-label="Filtrer en JSONPath"]');
  }
  await app.get(".filter__input").setValue(expression);
  await new Promise((resolve) => setTimeout(resolve, FILTER_DEBOUNCE_MS + 30));
  await flushPromises();
}

describe("corps de la réponse (5.1-b bis)", () => {
  it("met en forme le JSON détecté, numéroté, et change de format (R1, R2)", async () => {
    let core;
    ({ app, core } = await sent());
    const select = app.get<HTMLSelectElement>('select[aria-label="Format du corps"]');
    expect(select.element.value).toBe("json");
    expect(app.findAll(".code__line").length).toBeGreaterThan(3);
    expect(app.get(".code").text()).toContain('"sku": "TSH-BLU-M"');

    await select.setValue("text");
    await flushPromises();
    const render = core.calls.filter((c) => c.cmd === "response_render").at(-1);
    expect(render?.args.format).toBe("text");
    expect(app.findAll(".code__line")).toHaveLength(1);
    // L'aperçu ne rend qu'un corps HTML.
    expect(app.get(".body__bar [role='switch']").attributes("disabled")).toBeDefined();
  });

  it("montre un HTML en aperçu, sans script (R4)", async () => {
    ({ app } = await sent(
      "<html><head><script>alert(1)</script></head><body><h1>Panne</h1><p>Réessayez.</p></body></html>",
      "text/html",
    ));
    expect(app.get<HTMLSelectElement>('select[aria-label="Format du corps"]').element.value).toBe(
      "html",
    );
    await app.get(".body__bar [role='switch']").trigger("click");
    await flushPromises();
    const preview = app.get(".preview");
    expect(preview.get("h1").text()).toBe("Panne");
    expect(preview.find("script").exists()).toBe(false);
    expect(preview.text()).not.toContain("alert");
  });

  it("filtre en JSONPath et surligne les valeurs ; Entrée passe au suivant (R5)", async () => {
    let core;
    ({ app, core } = await sent());
    await filter("$.items[*].sku");
    expect(core.calls.find((c) => c.cmd === "response_filter")?.args).toMatchObject({
      expression: "$.items[*].sku",
    });
    expect(app.get(".filter__count").text()).toBe("2 résultats");
    const marks = app.findAll(".tok--match");
    expect(marks.map((m) => m.text())).toEqual(['"TSH-BLU-M"', '"MUG-NOIR"']);
    expect(app.get(".tok--current").text()).toBe('"TSH-BLU-M"');
    expect(app.get(".filter__target").text()).toBe("sur body.items[0].sku");

    await app.get(".filter__input").trigger("keydown", { key: "Enter" });
    expect(app.get(".tok--current").text()).toBe('"MUG-NOIR"');
    expect(app.get(".filter__position").text()).toBe("2/2");
    await app.get(".filter__input").trigger("keydown", { key: "Enter", shiftKey: true });
    expect(app.get(".filter__position").text()).toBe("1/2");

    // Échap vide le filtre, puis le ferme et rend le focus à l'entonnoir.
    await app.get(".filter__input").trigger("keydown", { key: "Escape" });
    await new Promise((resolve) => setTimeout(resolve, FILTER_DEBOUNCE_MS + 30));
    await flushPromises();
    expect(app.findAll(".tok--match")).toHaveLength(0);
    expect(app.find(".filter__input").exists()).toBe(true);
    await app.get(".filter__input").trigger("keydown", { key: "Escape" });
    await flushPromises();
    expect(app.find(".filter").exists()).toBe(false);
    const funnel = app.get('.body__tool[aria-label="Filtrer en JSONPath"]');
    expect(document.activeElement).toBe(funnel.element);
    expect(funnel.attributes("aria-pressed")).toBe("false");
  });

  it("E3, X3 : le filtre est derrière l'entonnoir, sans ligne d'aide permanente", async () => {
    ({ app } = await sent());
    expect(app.find(".filter").exists()).toBe(false);
    const funnel = app.get('.body__tool[aria-label="Filtrer en JSONPath"]');
    expect(funnel.attributes("title")).toBe("Filtrer en JSONPath (Ctrl+F)");
    await funnel.trigger("click");
    await flushPromises();
    expect(funnel.attributes("aria-pressed")).toBe("true");
    expect(document.activeElement).toBe(app.get(".filter__input").element);
    // Le filtre est sous la barre, avant le corps ; pas de texte d'aide.
    const body = app.get(".response .body").element;
    const order = Array.from(body.children).map((c) => c.className.split(" ")[0]);
    expect(order.indexOf("filter")).toBeLessThan(order.indexOf("body__view"));
    expect(app.find(".filter__hint").exists()).toBe(false);
    await filter("$.items[*].sku");
    expect(app.find(".filter__hint").exists()).toBe(false);
    // × vide et ferme le filtre.
    await click(app, ".filter__close");
    expect(app.find(".filter").exists()).toBe(false);
    expect(app.findAll(".tok--match")).toHaveLength(0);
  });

  it("explique une expression invalide en français (R7)", async () => {
    ({ app } = await sent());
    await filter("items[0]");
    expect(app.get(".filter [role='alert']").text()).toContain("commence par $");
    expect(app.get(".filter__input").attributes("aria-invalid")).toBe("true");
    await filter("$.items[0");
    expect(app.get(".filter [role='alert']").text()).toContain("Crochet « [ » non fermé");
  });

  it("un résultat devient une assertion de la requête (R6)", async () => {
    let core;
    ({ app, core } = await sent());
    await filter("$.items[*].sku");
    await app.get(".filter__input").trigger("keydown", { key: "Enter" });
    // L'assertion ajoutée se lit dans l'infobulle de « + Assertion » (X3).
    const add = app.findAll(".filter__actions button").find((b) => b.text() === "+ Assertion");
    expect(add?.attributes("title")).toContain('body.items[1].sku égal à "MUG-NOIR"');
    await click(app, ".filter__actions button", "+ Assertion");
    expect(app.get(".toast").text()).toContain("Assertion ajoutée");

    await new Promise((resolve) => setTimeout(resolve, AUTOSAVE_MS + 50));
    await flushPromises();
    const saved = core.workbench.requests.get("Clients/creer.yml");
    expect(saved?.assertions.at(-1)).toMatchObject({
      target: "body.items[1].sku",
      operator: "equals",
      value: "MUG-NOIR",
    });

    // Une deuxième fois : déjà présente, rien n'est ajouté.
    const count = saved?.assertions.length;
    await click(app, ".filter__actions button", "+ Assertion");
    await new Promise((resolve) => setTimeout(resolve, AUTOSAVE_MS + 50));
    await flushPromises();
    expect(core.workbench.requests.get("Clients/creer.yml")?.assertions.length).toBe(count);
  });

  it("un résultat devient une variable de la requête (lot E, 4.2-b bis)", async () => {
    let core;
    ({ app, core } = await sent());
    await filter("$.items[*].sku");
    await click(app, ".filter__actions button", "Extraire dans une variable");
    expect(app.get(".toast").text()).toContain("Variable « sku » extraite de body.items[0].sku");
    await new Promise((resolve) => setTimeout(resolve, AUTOSAVE_MS + 50));
    await flushPromises();
    expect(core.workbench.requests.get("Clients/creer.yml")?.extractions).toEqual([
      { name: "sku", source: "body.items[0].sku", enabled: true, scope: "runtime" },
    ]);
  });

  it("Ctrl+F ouvre le filtre depuis le corps", async () => {
    ({ app } = await sent());
    await app.get(".code").trigger("keydown", { key: "f", ctrlKey: true });
    await flushPromises();
    expect(document.activeElement).toBe(app.get(".filter__input").element);
  });

  it("copie le corps et signale un corps tronqué (R10)", async () => {
    const writeText = vi.fn(() => Promise.resolve());
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    ({ app } = await sent(ORDER, "application/json", true));
    // L'éditeur d'un POST s'ouvre sur son corps (X9) : le corps de la réponse est sous `.response`.
    expect(app.get(".response .body").text()).toContain("Le corps dépasse 5 Mo");
    await click(app, 'button[aria-label="Copier le corps"]');
    expect(writeText).toHaveBeenCalledWith(ORDER);
    expect(document.body.textContent).toContain("Corps copié (tronqué à 5 Mo).");
  });

  it("enregistre le corps dans un fichier choisi par le cœur (R8)", async () => {
    let core;
    ({ app, core } = await sent());
    await click(app, 'button[aria-label="Enregistrer le corps dans un fichier…"]');
    expect(core.calls.find((c) => c.cmd === "response_save")?.args).toEqual({
      body: ORDER,
      name: "Créer",
      format: "json",
      truncated: false,
    });
    expect(document.body.textContent).toContain("Corps enregistré dans");

    // Annulé dans le sélecteur : rien n'est signalé.
    core.response.savePath = null;
    await click(app, 'button[aria-label="Enregistrer le corps dans un fichier…"]');
    expect(core.calls.filter((c) => c.cmd === "response_save")).toHaveLength(2);
  });

  it("efface la réponse affichée (R9)", async () => {
    let core;
    ({ app, core } = await sent());
    await click(app, 'button[aria-label="Effacer la réponse"]');
    expect(core.calls.find((c) => c.cmd === "response_clear")?.args).toMatchObject({
      path: "Clients/creer.yml",
    });
    expect(app.get(".response").text()).toContain("Envoyez la requête pour voir la réponse.");
    expect(app.find(".response .body").exists()).toBe(false);
    // E3, X11 : « Annuler » dans la notification rétablit la réponse effacée.
    expect(app.get(".toast__message").text()).toBe("Réponse effacée.");
    await click(app, ".toast__action", "Annuler");
    await flushPromises();
    expect(core.calls.find((c) => c.cmd === "response_clear_undo")?.args).toEqual({
      token: "efface-1",
    });
    expect(app.get(".result__code").text()).toBe("201 Created");
    expect(app.get(".response .code").text()).toContain('"sku": "TSH-BLU-M"');
  });

  it("le retour à la ligne ne change ni les données ni les numéros de ligne", async () => {
    ({ app } = await sent());
    const code = app.get(".code");
    const toggle = app.get('[aria-label="Retour à la ligne automatique"]');
    const before = code.text();
    expect(toggle.attributes("aria-pressed")).toBe("true");
    expect(code.classes()).toContain("code--wrap");
    await toggle.trigger("click");
    expect(toggle.attributes("aria-pressed")).toBe("false");
    expect(code.classes()).not.toContain("code--wrap");
    expect(code.text()).toBe(before);
  });

  it("les actions du corps se jouent au clavier", async () => {
    ({ app } = await sent());
    const tools = app.findAll(".body__tool");
    expect(tools.map((t) => t.attributes("aria-label"))).toEqual([
      "Retour à la ligne automatique",
      "Filtrer en JSONPath",
      "Copier le corps",
      "Enregistrer le corps dans un fichier…",
      "Effacer la réponse",
    ]);
    for (const tool of tools) expect(tool.element.tagName).toBe("BUTTON");
    expect(app.get(".code").attributes("tabindex")).toBe("0");
  });
});

describe("onglets du résultat (5.1-b ; étude des parcours, X2)", () => {
  it("X2 : une rangée, Corps … Historique puis « Plus ▾ » et les icônes ; compteurs en pastille (DE7)", async () => {
    ({ app } = await sent());
    const tabs = app.findAll(".result__tab").map((t) => t.text().replace(/\s+/g, " "));
    expect(tabs).toEqual(["Corps", "En-têtes", "Assertions 1", "Envoyé", "Historique"]);
    expect(app.findAll(".result__badge").map((b) => b.text())).toEqual(["1"]);
    // Une seule rangée : plus de « Réponse | Réponses attendues » ni d'horloge.
    expect(app.findAll('[role="tablist"][aria-label="Résultat"]')).toHaveLength(1);
    expect(app.find(".side__tab").exists()).toBe(false);
    expect(app.find('[aria-label="Historique des envois"]').exists()).toBe(false);
    // « Plus ▾ » puis les icônes de l'onglet, au bout de la même rangée.
    const bar = app.get(".result__bar");
    expect(bar.find(".result__more").exists()).toBe(true);
    expect(bar.find('[aria-label="Ouvrir le résultat dans une fenêtre"]').exists()).toBe(true);
    await click(app, ".result__more");
    expect(app.findAll('[role="menu"] [role^="menuitem"]').map((i) => i.text())).toEqual([
      "Chronologie",
      "Garder comme réponse attendue",
    ]);
  });

  it("X9 : l'onglet du résultat est gardé pour la requête au retour sur son onglet", async () => {
    ({ app } = await sent());
    await click(app, ".result__tab", "En-têtes");
    await click(app, '[role="treeitem"]', "Santé");
    await click(app, '[role="treeitem"]', "Créer");
    const selected = app
      .findAll(".result__tab")
      .find((t) => t.attributes("aria-selected") === "true");
    expect(selected?.text()).toBe("En-têtes");
  });

  it("5.1-a : pendant l'envoi, le temps écoulé sur la ligne d'état, la rangée reste", async () => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval", "Date"] });
    try {
      ({ app } = await openProject((c) => {
        respond(c, ORDER, "application/json");
      }));
      await click(app, '[role="treeitem"]', "Créer");
      const workbench = (await import("@/stores/workbench")).useWorkbenchStore();
      const editor = Object.values(workbench.editors)[0];
      if (!editor) throw new Error("éditeur absent");
      editor.sending = true;
      await flushPromises();
      expect(app.get(".result__sending").text()).toBe("Envoi en cours…");
      expect(app.get(".result__elapsed").text()).toBe("0,0 s");
      vi.advanceTimersByTime(800);
      await flushPromises();
      expect(app.get(".result__elapsed").text()).toBe("0,8 s");
      expect(app.findAll(".result__tab").length).toBeGreaterThan(3);
      expect(app.get(".response").text()).toContain("Envoi en cours…");
      editor.sending = false;
      await flushPromises();
      expect(app.find(".result__elapsed").exists()).toBe(false);
    } finally {
      vi.useRealTimers();
    }
  });

  it("5.1-a, E1 : la Chronologie se remplit en direct, phase par phase", async () => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval", "Date"] });
    try {
      let core;
      ({ app, core } = await openProject((c) => {
        respond(c, ORDER, "application/json");
      }));
      await click(app, '[role="treeitem"]', "Créer");
      const workbench = (await import("@/stores/workbench")).useWorkbenchStore();
      const editor = Object.values(workbench.editors)[0];
      if (!editor) throw new Error("éditeur absent");
      editor.sending = true;
      await flushPromises();
      await click(app, ".result__more");
      await click(app, '[role="menuitemradio"]', "Chronologie");
      const rows = () =>
        app
          ?.findAll(".timeline__row")
          .map((r) => [r.get(".timeline__label").text(), r.get(".timeline__ms").text()]);
      const progress = (phases: Partial<SendPhases>) =>
        core.emit(EVENTS.sendProgress, {
          projectId: BOUTIQUE_TESTS,
          path: "Clients/creer.yml",
          progress: {
            connecting: false,
            dnsMs: null,
            connectMs: null,
            firstByteMs: null,
            secure: true,
            ...phases,
          },
        } satisfies SendProgress);
      await progress({ connecting: true });
      await flushPromises();
      expect(rows()).toEqual([["Connexion et TLS", "en cours…"]]);
      vi.advanceTimersByTime(300);
      await progress({ connecting: true, dnsMs: 2, connectMs: 23 });
      await flushPromises();
      expect(rows()).toEqual([
        ["DNS", "2 ms"],
        ["Connexion et TLS", "23 ms"],
        ["Attente du serveur", "en cours…"],
      ]);
      await progress({ connecting: true, dnsMs: 2, connectMs: 23, firstByteMs: 250 });
      vi.advanceTimersByTime(100);
      await flushPromises();
      expect(rows()).toEqual([
        ["DNS", "2 ms"],
        ["Connexion et TLS", "23 ms"],
        ["Attente du serveur", "225 ms"],
        ["Réception", "en cours…"],
      ]);
      expect(app.get(".timeline__total").text()).toBe("Écoulé0,4 s");
      // Un autre envoi repart d'une chronologie vide.
      editor.sending = false;
      await flushPromises();
      editor.sending = true;
      await flushPromises();
      expect(rows()).toEqual([["Attente du serveur", "en cours…"]]);
    } finally {
      vi.useRealTimers();
    }
  });

  it("la liste des assertions ne s'affiche que sous son onglet", async () => {
    ({ app } = await sent());
    expect(app.find(".checks__list").exists()).toBe(false);
    await click(app, ".result__tab", "En-têtes");
    expect(app.find(".checks__list").exists()).toBe(false);
    await click(app, ".result__tab", "Envoyé");
    expect(app.find(".checks__list").exists()).toBe(false);
    await click(app, ".result__tab", "Assertions");
    expect(app.find(".checks__list").exists()).toBe(true);
  });

  it("un cookie reçu ajoute sa note sous les en-têtes, sans la liste des assertions", async () => {
    ({ app } = await openProject((core) => {
      respond(core, ORDER, "application/json");
      const outcome = core.workbench.nextSend;
      if ("kind" in outcome) throw new Error("envoi réussi attendu");
      outcome.response.headers.push(["set-cookie", "session=abc; HttpOnly"]);
    }));
    await click(app, '[role="treeitem"]', "Créer");
    await app.get(".editor__line").trigger("submit");
    await flushPromises();
    await click(app, ".result__tab", "En-têtes");
    expect(app.get(".response").text()).toContain("Les cookies reçus rejoignent");
    expect(app.find(".checks__list").exists()).toBe(false);
  });
});
