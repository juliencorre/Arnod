/**
 * Réponse reçue (`docs/plan-mvp-a-reponse.md`, `docs/plan-requete-allegee.md` RA6, RA7 ; écran
 * 5.1-b bis) : corps, en-têtes, aperçu ; filtrer et copier dans la barre, le reste sous ⋯ (format,
 * retour à la ligne, enregistrer, effacer) ; filtre JSONPath et assertion tirée d'un résultat,
 * clavier compris ; onglets de la réponse, envoi en cours.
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
import { click, openProject, openResponseTab, responseAction, showResponsePart } from "./helpers";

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
  // Étude des parcours (E3) : le filtre s'ouvre par l'entonnoir de la barre de la réponse.
  if (!app.find(".filter__input").exists()) {
    await click(app, '.received__tool[aria-label="Filtrer en JSONPath"]');
  }
  await app.get(".filter__input").setValue(expression);
  await new Promise((resolve) => setTimeout(resolve, FILTER_DEBOUNCE_MS + 30));
  await flushPromises();
}

/** Formats du ⋯ de la réponse, tels qu'écrits ; le choisi entre crochets. */
async function formats(): Promise<string[]> {
  if (!app) throw new Error("application non montée");
  await click(app, ".received__more");
  const items = app.findAll('.received [role="menuitemradio"]').map((i) => {
    const text = i.text().replace(/^✓\s*/, "");
    return i.attributes("aria-checked") === "true" ? `[${text}]` : text;
  });
  await click(app, ".received__more");
  return items;
}

/** Libellés des parties de la réponse, et la choisie. */
function parts(): { all: string[]; chosen: string | undefined } {
  const items = app?.findAll(".received__bar .segments__item") ?? [];
  const text = (item: (typeof items)[number]) => item.text().replace(/\s+/g, " ");
  return {
    all: items.map(text),
    chosen: items.filter((i) => (i.get("input").element as HTMLInputElement).checked).map(text)[0],
  };
}

describe("corps de la réponse (5.1-b bis)", () => {
  it("met en forme le JSON détecté, numéroté, et change de format par ⋯ (R1, R2)", async () => {
    let core;
    ({ app, core } = await sent());
    expect(parts()).toEqual({ all: ["Corps", "En-têtes 1"], chosen: "Corps" });
    expect(await formats()).toEqual(["[JSONdétecté]", "XML", "HTML", "Texte brut"]);
    expect(app.findAll(".code__line").length).toBeGreaterThan(3);
    expect(app.get(".code").text()).toContain('"sku": "TSH-BLU-M"');

    await responseAction(app, "Texte brut");
    const render = core.calls.filter((c) => c.cmd === "response_render").at(-1);
    expect(render?.args.format).toBe("text");
    expect(app.findAll(".code__line")).toHaveLength(1);
    expect(await formats()).toEqual(["JSONdétecté", "XML", "HTML", "[Texte brut]"]);
    // L'aperçu ne rend qu'un corps HTML : la partie n'existe pas pour les autres.
    expect(parts().all).toEqual(["Corps", "En-têtes 1"]);
  });

  it("montre un HTML en aperçu, sans script (R4)", async () => {
    ({ app } = await sent(
      "<html><head><script>alert(1)</script></head><body><h1>Panne</h1><p>Réessayez.</p></body></html>",
      "text/html",
    ));
    expect(await formats()).toContain("[HTMLdétecté]");
    expect(parts().all).toEqual(["Corps", "En-têtes 1", "Aperçu"]);
    await showResponsePart(app, "Aperçu");
    const preview = app.get(".preview");
    expect(preview.get("h1").text()).toBe("Panne");
    expect(preview.find("script").exists()).toBe(false);
    expect(preview.text()).not.toContain("alert");
    // Le filtre lit du JSON : pas d'entonnoir ici.
    expect(app.find('[aria-label="Filtrer en JSONPath"]').exists()).toBe(false);
    await showResponsePart(app, "Corps");
    expect(app.find(".preview").exists()).toBe(false);
    expect(app.get(".response .code").text()).toContain("<h1>");
  });

  it("un filtre gardé d'un corps JSON ne passe pas devant l'aperçu d'une page (R4)", async () => {
    let core;
    ({ app, core } = await sent());
    await filter("$.items[*].sku");
    // Le même envoi rend une page d'erreur : « Corps » garde le filtre, l'aperçu n'en a pas.
    respond(core, "<h1>Panne</h1>", "text/html");
    await app.get(".editor__line").trigger("submit");
    await flushPromises();
    expect(app.find(".response .filter").exists()).toBe(true);
    await showResponsePart(app, "Aperçu");
    expect(app.get(".preview").text()).toBe("Panne");
    expect(app.find(".response .filter").exists()).toBe(false);
    await showResponsePart(app, "Corps");
    expect((app.get(".filter__input").element as HTMLInputElement).value).toBe("$.items[*].sku");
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
    expect(app.get(".filter__target").text()).toBe("body.items[0].sku");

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
    const funnel = app.get('.received__tool[aria-label="Filtrer en JSONPath"]');
    expect(document.activeElement).toBe(funnel.element);
    expect(funnel.attributes("aria-pressed")).toBe("false");
  });

  it("E3, X3 : le filtre est derrière l'entonnoir, sans ligne d'aide permanente", async () => {
    ({ app } = await sent());
    expect(app.find(".filter").exists()).toBe(false);
    const funnel = app.get('.received__tool[aria-label="Filtrer en JSONPath"]');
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
    await responseAction(app, "Enregistrer le corps dans un fichier…");
    expect(core.calls.find((c) => c.cmd === "response_save")?.args).toEqual({
      body: ORDER,
      name: "Créer",
      format: "json",
      truncated: false,
    });
    expect(document.body.textContent).toContain("Corps enregistré dans");

    // Annulé dans le sélecteur : rien n'est signalé.
    core.response.savePath = null;
    await responseAction(app, "Enregistrer le corps dans un fichier…");
    expect(core.calls.filter((c) => c.cmd === "response_save")).toHaveLength(2);
  });

  it("efface la réponse affichée (R9)", async () => {
    let core;
    ({ app, core } = await sent());
    await responseAction(app, "Effacer la réponse");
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
    const before = code.text();
    const checked = async (): Promise<string | undefined> => {
      if (!app) return undefined;
      await click(app, ".received__more");
      const item = app.findAll('.received [role="menuitemcheckbox"]')[0];
      const state = item?.attributes("aria-checked");
      await click(app, ".received__more");
      return state;
    };
    expect(await checked()).toBe("true");
    expect(code.classes()).toContain("code--wrap");
    await responseAction(app, "Retour à la ligne");
    expect(await checked()).toBe("false");
    expect(code.classes()).not.toContain("code--wrap");
    expect(code.text()).toBe(before);
  });

  it("R4 : filtrer et copier dans la barre, le reste sous ⋯ ; tout se joue au clavier", async () => {
    ({ app } = await sent());
    const tools = app.findAll(".received__tools button");
    expect(tools.map((t) => t.attributes("aria-label"))).toEqual([
      "Filtrer en JSONPath",
      "Copier le corps",
      "Plus d'actions sur la réponse",
    ]);
    for (const tool of tools) expect(tool.element.tagName).toBe("BUTTON");
    expect(app.get(".code").attributes("tabindex")).toBe("0");
    await click(app, ".received__more");
    expect(app.findAll('.received [role^="menuitem"]').map((i) => i.text())).toEqual([
      "✓JSONdétecté",
      "XML",
      "HTML",
      "Texte brut",
      "✓Retour à la ligne",
      "Enregistrer le corps dans un fichier…",
      "Effacer la réponse",
    ]);
  });

  it("sous « En-têtes », ⋯ ne garde que ce qui y vaut", async () => {
    ({ app } = await sent());
    await showResponsePart(app, "En-têtes");
    expect(app.findAll(".received__headers .facts__row").map((r) => r.text())).toEqual([
      "content-typeapplication/json",
    ]);
    expect(app.findAll(".received__tools button").map((t) => t.attributes("aria-label"))).toEqual([
      "Plus d'actions sur la réponse",
    ]);
    await click(app, ".received__more");
    expect(app.findAll('.received [role^="menuitem"]').map((i) => i.text())).toEqual([
      "Enregistrer le corps dans un fichier…",
      "Effacer la réponse",
    ]);
  });
});

describe("onglets de la réponse (5.1-b ; RA6)", () => {
  it("R3 : Réponse, Assertions, Variables, puis ⋯ ; code, durée et taille au bout de la rangée", async () => {
    ({ app } = await sent());
    const tabs = app.findAll(".result__tab").map((t) => t.text().replace(/\s+/g, " "));
    expect(tabs).toEqual(["Réponse", "Assertions ✓ 11 réussie", "Variables"]);
    // Compteur en pastille (DE7), sa phrase pour un lecteur d'écran.
    expect(app.findAll(".result__tab .tab-row__count").map((b) => b.text())).toEqual(["✓ 1"]);
    expect(app.findAll('[role="tablist"][aria-label="Réponse"]')).toHaveLength(1);
    const bar = app.get(".result__bar");
    const facts = bar.get(".result__facts");
    expect(facts.text().replace(/\s+/g, " ")).toBe("201 Created32 ms97 o");
    expect(facts.attributes("title")).toBe("201 Created · 32 ms · 97 o");
    // R4 : les vues moins lues, garder la réponse, puis sa place.
    await click(app, ".result__more");
    expect(app.findAll('[role="menu"] [role^="menuitem"]').map((i) => i.text())).toEqual([
      "Envoyé",
      "Chronologie",
      "Historique1",
      "Garder comme réponse attendue",
      "Mettre la réponse dessousCtrl+J",
      "Ouvrir la réponse dans une fenêtre",
    ]);
  });

  it("une vue choisie dans ⋯ rejoint la rangée, le focus dessus, et la quitte avec un autre onglet", async () => {
    ({ app } = await sent());
    await openResponseTab(app, "Envoyé");
    const labels = () => app?.findAll(".result__tab").map((t) => t.text().split(" ")[0]);
    expect(labels()).toEqual(["Réponse", "Assertions", "Variables", "Envoyé"]);
    const chosen = app.get('.result__tab[aria-selected="true"]');
    expect(chosen.text()).toBe("Envoyé");
    expect(document.activeElement).toBe(chosen.element);
    await openResponseTab(app, "Réponse");
    expect(labels()).toEqual(["Réponse", "Assertions", "Variables"]);
  });

  it("X9 : l'onglet de la réponse est gardé pour la requête au retour sur son onglet", async () => {
    ({ app } = await sent());
    await openResponseTab(app, "Chronologie");
    await click(app, '[role="treeitem"]', "Santé");
    expect(app.get('.result__tab[aria-selected="true"]').text()).toBe("Réponse");
    await click(app, '[role="treeitem"]', "Créer");
    expect(app.get('.result__tab[aria-selected="true"]').text()).toBe("Chronologie");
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
      // R6 : la rangée ne change pas pendant l'envoi ; « Réponse » montre où en est l'envoi.
      expect(app.findAll(".result__tab").map((t) => t.text().split(" ")[0])).toEqual([
        "Réponse",
        "Assertions",
        "Variables",
      ]);
      expect(app.get(".response .timeline__total").text()).toBe("Écoulé0,8 s");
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
      await openResponseTab(app, "Chronologie");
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
    expect(app.find(".assertions__list").exists()).toBe(false);
    await showResponsePart(app, "En-têtes");
    expect(app.find(".assertions__list").exists()).toBe(false);
    await openResponseTab(app, "Envoyé");
    expect(app.find(".assertions__list").exists()).toBe(false);
    await openResponseTab(app, "Assertions");
    expect(app.find(".assertions__list").exists()).toBe(true);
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
    await showResponsePart(app, "En-têtes");
    expect(app.get(".response").text()).toContain("Les cookies reçus rejoignent");
    expect(app.get(".received__kept").text()).toBe("gardé");
    expect(app.find(".assertions__list").exists()).toBe(false);
  });
});
