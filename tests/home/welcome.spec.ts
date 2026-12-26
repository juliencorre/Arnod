import { clearMocks } from "@tauri-apps/api/mocks";
import { flushPromises } from "@vue/test-utils";
import { afterEach, describe, expect, it } from "vitest";

import { cssValue } from "../css";
import { INBOX, installFakeCore } from "../fakeCore";
import { boutiqueSnapshot, firstRunSnapshot } from "../fixtures";
import { type AppWrapper, mountApp } from "../mountApp";

/** Accueil toutes natures, catalogue des étapes et Non classés (docs/plan-accueil-non-classes.md). */
let app: AppWrapper | undefined;

afterEach(() => {
  app?.unmount();
  app = undefined;
  clearMocks();
  document.body.innerHTML = "";
});

const URL_PRODUCTS = "https://api.boutique.dev/products";

function tryInput(wrapper: AppWrapper) {
  return wrapper.get<HTMLInputElement>(".try__input");
}

async function type(wrapper: AppWrapper, text: string): Promise<void> {
  await tryInput(wrapper).setValue(text);
  await flushPromises();
}

/** Choix de la méthode dans le formulaire REST, et la méthode choisie. */
const METHOD = '.nature-form [role="radiogroup"][aria-label="Méthode"]';

function chosenMethod(wrapper: AppWrapper): string | undefined {
  return wrapper
    .findAll<HTMLInputElement>(`${METHOD} input`)
    .map((input) => input.element)
    .find((input) => input.checked)?.value;
}

/** Ouvre « Auto ▾ » au clavier (↓ sur le bouton) ; rend les entrées du menu des natures. */
async function openNatures(wrapper: AppWrapper) {
  const trigger = wrapper.get(".try__nature");
  (trigger.element as HTMLButtonElement).focus();
  await trigger.trigger("keydown", { key: "ArrowDown" });
  await flushPromises();
  return wrapper.findAll('[role="menuitemradio"]');
}

describe("accueil (A1 à A5)", () => {
  it("A1 : bienvenue, entrée unique, natures du catalogue, créer et importer", async () => {
    installFakeCore(firstRunSnapshot());
    app = await mountApp();

    expect(app.get("main h1").text()).toBe("Bienvenue dans Arnod");
    expect(app.get(".try__title").text()).toBe("Essayer une étape");
    // 2.1-a, D1, X3 : accroche réduite, texte indicatif court, pas de rangée « Ou choisissez ».
    expect(app.get(".first-run__lead").text()).toBe(
      "Envoyez une requête, vérifiez sa réponse et enchaînez les étapes dans un test.",
    );
    expect(app.get(".try__auto").text()).toBe("Auto");
    expect(app.get(".try__nature").attributes("aria-label")).toBe("Nature de l'étape : Auto");
    expect(tryInput(app).attributes("placeholder")).toBe("Une adresse ou une commande cURL…");
    expect(app.find(".try__chips").exists()).toBe(false);
    expect(app.get(".try__head").text()).toContain("Parcourir le catalogue…");
    expect(app.get("main").text()).not.toContain("Un projet = un dossier");
    expect(app.get(".first-run__card").text()).not.toContain("Rangement");
    // X3 : l'aide « Sans projet… » est derrière « ? », ouverte au clavier comme à la souris.
    const help = app.get(".try .help__button");
    const about = app.get(`#${help.attributes("aria-controls") ?? ""}`);
    expect([
      help.attributes("aria-expanded"),
      (about.element as HTMLElement).style.display,
    ]).toEqual(["false", "none"]);
    await help.trigger("click");
    expect([
      help.attributes("aria-expanded"),
      (about.element as HTMLElement).style.display,
    ]).toEqual(["true", ""]);
    expect(about.text()).toContain("Sans projet, l'essai est gardé dans « Non classés »");
    await help.trigger("click");
    expect(app.find(".first-run__card").exists()).toBe(true);
    expect(app.find(".first-run__import").exists()).toBe(true);
    expect(app.find(".nature-form").exists()).toBe(false);
    // ER5 : le focus arrive sur l'entrée « Essayer une étape », en tête de l'accueil.
    expect(document.activeElement).toBe(tryInput(app).element);
    // DE9 : un seul bouton plein, « Essayer » ; champ et boutons à la hauteur des contrôles.
    expect(app.findAll("main .button--primary").map((b) => b.text())).toEqual(["Essayer"]);
    expect(cssValue("src/components/home/TryStep.vue", ".try__box", "height")).toBe(
      "var(--control-lg)",
    );
    expect(cssValue("src/components/home/TryStep.vue", ".try__row > .button", "min-height")).toBe(
      "var(--control-lg)",
    );
  });

  it("ouvre le formulaire sur demande, puis l’annule et rend le focus au bouton", async () => {
    const core = installFakeCore(firstRunSnapshot());
    app = await mountApp();
    const create = app.get(".first-run__create");
    for (const escape of [true, false]) {
      expect(create.attributes("aria-expanded")).toBe("false");
      expect(app.find(".first-run__card form").exists()).toBe(false);
      await create.trigger("click");
      const field = app.get<HTMLInputElement>(".first-run__card input");
      expect(create.attributes("aria-expanded")).toBe("true");
      expect(document.activeElement).toBe(field.element);
      expect(field.element.value).toBe("");
      await field.setValue("boutique");
      if (escape) await field.trigger("keydown", { key: "Escape" });
      else await app.get('.first-run__card .actions button[type="button"]').trigger("click");
      await flushPromises();
      expect(document.activeElement).toBe(create.element);
      expect(app.find(".first-run__card form").exists()).toBe(false);
      expect(app.get("main .button--primary").text()).toBe("Essayer");
    }
    expect(core.commands()).not.toContain("project_create");
  });

  it("2.1-a (D1) : la barre latérale vide propose « + Ouvrir un projet »", async () => {
    const core = installFakeCore(firstRunSnapshot());
    app = await mountApp();
    const aside = app.get("aside");
    expect(aside.text()).toContain("Aucun projet pour l'instant.");
    const open = aside.findAll("button").find((b) => b.text().includes("Ouvrir un projet"));
    await open?.trigger("click");
    await flushPromises();
    expect(core.commands()).toContain("project_pick_folder");
  });

  it("A2 : une adresse collée est reconnue REST ; le formulaire prend la place", async () => {
    const core = installFakeCore(firstRunSnapshot());
    app = await mountApp();

    await type(app, URL_PRODUCTS);

    expect(core.calls.find((c) => c.cmd === "steps_detect")?.args).toEqual({ input: URL_PRODUCTS });
    expect(app.get(".try__nature .pill").text()).toBe("REST");
    expect(app.get(".try__nature").attributes("aria-label")).toBe(
      "Nature de l'étape : REST, reconnue",
    );
    expect(app.get('.try [aria-live="polite"]').text()).toBe("Reconnu : une requête HTTP.");
    // La pastille dit la nature : ni note ni titre ne la répètent, l'origine est derrière « ? ».
    expect(app.find(".try__note").exists()).toBe(false);
    expect(app.get(".try .help__text").text()).toMatch(/REST est intégrée à Arnod \(moteur http, /);
    // Reconnue, pas choisie : « Auto » reste coché dans le menu des natures.
    expect((await openNatures(app)).map((i) => [i.text(), i.attributes("aria-checked")])).toEqual([
      ["✓AutoReconnue d'après la saisie", "true"],
      ["RESTUne requête HTTP", "false"],
      // V6 lot B2 : Batch s'essaie sur ce poste.
      ["BatchUn traitement lancé par une commande", "false"],
      // V6 lot E : Kafka, du catalogue (module embarqué).
      ["KafkaPublier ou lire un message", "false"],
      // V6 lot B : SQL, du catalogue, s'essaie aussi (module embarqué).
      ["SQLUne requête sur une base de données", "false"],
      // V6 lot F : gRPC, du catalogue (module embarqué).
      ["gRPCUn appel unaire d'un service gRPC", "false"],
      ["SFTPDéposer ou lire un fichier", "false"],
    ]);
    await app.get('[role="menu"]').trigger("keydown", { key: "Escape" });
    await flushPromises();
    expect(app.get(".first-run__compact").text()).toContain("⇩ Importer l'existant…");
    expect(chosenMethod(app)).toBe("GET");
    // Un GET n'a que ses en-têtes en plusieurs lignes, sans corps.
    expect(app.findAll("textarea")).toHaveLength(1);
    expect(app.find(".first-run__card").exists()).toBe(false);
    expect(app.get(".first-run__compact").text()).toContain("Pas encore de projet ?");
    // MB8 : le même mot pour toutes les natures, avant comme après la reconnaissance.
    expect(app.get('.try__row button[type="submit"]').text()).toBe("Essayer");
  });

  it("A2 : la méthode en tête passe dans le formulaire", async () => {
    installFakeCore(firstRunSnapshot());
    app = await mountApp();

    await type(app, `post ${URL_PRODUCTS}`);

    expect(tryInput(app).element.value).toBe(URL_PRODUCTS);
    expect(chosenMethod(app)).toBe("POST");
    expect(app.findAll(".nature-form__label").map((l) => l.text())).toEqual([
      "Méthode",
      "En-têtes",
      "Type du corps",
      "Corps",
    ]);
  });

  it("A3 : choisir la nature dans « Auto ▾ » ouvre le formulaire ; la méthode montre le corps", async () => {
    installFakeCore(firstRunSnapshot());
    app = await mountApp();
    const rest = (await openNatures(app)).find((i) => i.text().startsWith("REST"));
    if (!rest) throw new Error("nature REST absente du menu");
    await rest.trigger("click");
    await flushPromises();

    expect(app.get(".try__nature").attributes("aria-label")).toBe("Nature de l'étape : REST");
    expect(document.activeElement).toBe(tryInput(app).element);
    expect(tryInput(app).attributes("placeholder")).toBe("https://…");
    expect(app.get('.try [aria-live="polite"]').text()).toBe(
      "Nature choisie : le formulaire s'ouvre en dessous.",
    );
    // Des boutons radio natifs, un seul groupe : les flèches viennent du navigateur.
    const names = app.findAll<HTMLInputElement>(`${METHOD} input`).map((i) => i.element.name);
    expect(new Set(names).size).toBe(1);
    expect(chosenMethod(app)).toBe("GET");
    await app.get(`${METHOD} input[value="POST"]`).setValue(true);
    expect(chosenMethod(app)).toBe("POST");
    expect(app.findAll("textarea")).toHaveLength(2);
    await app.get(`${METHOD} input[value="GET"]`).setValue(true);
    expect(chosenMethod(app)).toBe("GET");
    expect(app.findAll("textarea")).toHaveLength(1);
  });

  it("A4 : Échap vide l'entrée et rend les cartes", async () => {
    installFakeCore(firstRunSnapshot());
    app = await mountApp();
    await type(app, URL_PRODUCTS);

    await tryInput(app).trigger("keydown", { key: "Escape" });
    await flushPromises();

    expect(tryInput(app).element.value).toBe("");
    expect(app.find(".nature-form").exists()).toBe(false);
    expect(app.find(".first-run__card").exists()).toBe(true);
  });

  it("A5 : « Envoyer » garde l'essai dans « Non classés » et l'ouvre", async () => {
    const core = installFakeCore(firstRunSnapshot());
    app = await mountApp();
    await type(app, URL_PRODUCTS);

    await app.get(".try__form").trigger("submit");
    await flushPromises();

    const sent = core.calls.find((c) => c.cmd === "trial_send")?.args;
    expect(sent).toMatchObject({ nature: "rest", subject: URL_PRODUCTS, values: {} });
    expect(typeof sent?.execId).toBe("string");
    expect(core.calls.find((c) => c.cmd === "layout_open_selection")?.args).toEqual({
      content: { kind: "request", projectId: INBOX, path: "api.boutique.dev/essai-1.yml" },
    });
    expect(app.get(".toast__message").text()).toBe("✓ Essai gardé dans « Non classés »");
    expect(app.get("aside").text()).toContain("Non classés");
    // Liée à l'opération du contrat déduit, sans version à montrer.
    expect(app.get(".editor__contract").text()).toBe("api.boutique.dev · GET /products");
    expect(app.find(".editor__version").exists()).toBe(false);
  });

  it("RC8 : l'essai paraît sous le contrat déduit, à son opération, hors du référentiel", async () => {
    installFakeCore(firstRunSnapshot());
    app = await mountApp();
    await type(app, URL_PRODUCTS);
    await app.get(".try__form").trigger("submit");
    await flushPromises();

    // La requête active est révélée : contrat et ressource dépliés, opération mise en évidence.
    const aside = app.get("aside");
    expect(
      aside.get('[aria-label="Replier le contrat api.boutique.dev"]').attributes("aria-expanded"),
    ).toBe("true");
    expect(aside.findAll(".crow__resource .crow__name").map((n) => n.text())).toEqual([
      "/products",
    ]);
    expect(aside.get(".crow--selected").attributes("class")).toContain("crow--operation");
    expect(
      aside.find('[aria-label="GET /products"], [aria-label^="GET /products,"]').exists(),
    ).toBe(true);
    expect(aside.findAll('[role="treeitem"]')).toHaveLength(0);
  });

  it("A5 : un envoi en échec garde l'accueil et dit pourquoi", async () => {
    const core = installFakeCore(firstRunSnapshot());
    core.failNext("trial_send", {
      kind: "network",
      message: "Impossible de joindre api.boutique.dev. Vérifiez l'adresse et la connexion.",
    });
    app = await mountApp();
    await type(app, URL_PRODUCTS);

    await app.get(".try__form").trigger("submit");
    await flushPromises();

    const alert = app.get(".try__error");
    expect(alert.attributes("role")).toBe("alert");
    expect(alert.text()).toBe(
      "Impossible de joindre api.boutique.dev. Vérifiez l'adresse et la connexion.",
    );
    expect(tryInput(app).attributes("aria-invalid")).toBe("true");
    expect(app.get("main h1").text()).toBe("Bienvenue dans Arnod");
    expect(core.snapshot().projects).toEqual([]);
  });

  it("A5 : une saisie non reconnue n'envoie rien", async () => {
    const core = installFakeCore(firstRunSnapshot());
    app = await mountApp();
    await type(app, "api.boutique.dev/products");

    await app.get(".try__form").trigger("submit");
    await flushPromises();

    expect(app.get(".try__error").text()).toBe(
      "Arnod ne reconnaît pas cette saisie : collez une adresse http(s)://, ou choisissez une nature.",
    );
    expect(core.commands()).not.toContain("trial_send");
  });
});

describe("catalogue des étapes (K1, K2)", () => {
  it("liste les natures, montre la fiche et revient", async () => {
    installFakeCore(firstRunSnapshot());
    app = await mountApp();

    const browse = app.findAll("button").find((b) => b.text() === "Parcourir le catalogue…");
    await browse?.trigger("click");
    await flushPromises();

    expect(app.get("main h1").text()).toBe("Catalogue des étapes");
    expect(app.get(".catalog__source").text()).toBe("arnod-steps · 2026.11.07");
    const cells = app.findAll("tbody tr:first-child > *").map((cell) => cell.text());
    expect(cells).toEqual(["RESTUne requête HTTP", "Appels", "intégré", "Arnod", "1.0.0", ""]);
    await app.get(".catalog__name").trigger("click");
    const detail = app.get(".detail");
    expect(detail.get("h2").text()).toBe("REST · Une requête HTTP");
    // AM11 (4.4-d) : les champs sont sous « Formulaire de l'étape ».
    expect(detail.findAll(".detail__section").map((h) => h.text())).toEqual([
      "Ce qu'elle demande",
      "Formulaire de l'étape",
      "Ce qu'Arnod reconnaît",
    ]);
    expect(detail.text()).toContain("Méthode");
    expect(detail.text()).toContain("GET, POST, PUT, PATCH, DELETE, HEAD, OPTIONS");
    expect(detail.text()).toContain(
      "Une adresse http:// ou https://, éventuellement précédée de la méthode (POST https://…).",
    );
    const back = app.get(".catalog .page-bar__crumb");
    expect(back.text()).toBe("Accueil");
    await back.trigger("click");
    await flushPromises();
    expect(app.get("main h1").text()).toBe("Bienvenue dans Arnod");
  });
});

describe("Non classés dans « Tous les projets » (N2, N3)", () => {
  it("en tête, avec son icône, hors workspaces ; l'entrée d'essai reste là", async () => {
    const snapshot = boutiqueSnapshot();
    snapshot.lastWorkspaceId = null;
    snapshot.inboxProjectId = INBOX;
    snapshot.projects.unshift({
      id: INBOX,
      name: "Non classés",
      path: "/home/julien/arnod/Non classés",
      status: "ok",
      workspaceIds: [],
    });
    installFakeCore(snapshot);
    app = await mountApp();

    const first = app.get("main tbody tr");
    expect(first.get(".all__project").text()).toBe("Non classés");
    expect(first.find("th svg").exists()).toBe(true);
    expect(first.attributes("draggable")).toBe("false");
    expect(first.text()).toContain("Hors workspaces");
    expect(first.text()).not.toContain("Ajouter à…");
    expect(first.text()).toContain("Oublier");
    expect(app.find(".all__try .try__input").exists()).toBe(true);
  });
});
