/**
 * Alignement sur la maquette, lot C (docs/plan-alignement-maquette.md, T5 à T9) : réponse, envoyé
 * et run. Chaque test est la preuve d'un écart `aligner: code` de docs/maquette-etat.yml.
 */
import { clearMocks } from "@tauri-apps/api/mocks";
import { flushPromises } from "@vue/test-utils";
import { afterEach, describe, expect, it } from "vitest";

import { drawnParts } from "@/lib/sent";
import { targetOf } from "@/lib/url";
import { AUTOSAVE_MS } from "@/stores/workbench";
import type { RequestDoc, Sent } from "@/types/ipc";

import { cssValue } from "./css";
import { newRequest, okOutcome } from "./fakeWorkbench";
import type { AppWrapper } from "./mountApp";
import { click, openProject, openResponseTab } from "./workbench/helpers";

let app: AppWrapper | undefined;

afterEach(() => {
  app?.unmount();
  app = undefined;
  clearMocks();
  document.body.innerHTML = "";
});

const SENT: Sent = {
  environment: "Recette",
  method: "POST",
  url: "https://recette.test/orders",
  headers: [
    ["Content-Type", "application/json"],
    ["Authorization", "Bearer ••••••••"],
  ],
  body: '{"ref":"7c1e2b04","email":"lea@example.com"}',
  drawn: [
    { name: "$randomUUID", value: "7c1e2b04", source: "request.body.ref" },
    { name: "$randomEmail", value: "lea@example.com", source: "request.body.email" },
  ],
  used: [
    { name: "baseUrl", value: "https://recette.test", source: "environment" },
    { name: "token", value: "••••••••", source: "local" },
    { name: "client.id", value: "cus_7", source: "extracted" },
  ],
  extracted: [],
  oauth2: null,
};

async function sent(over: Partial<Sent> = {}): Promise<AppWrapper> {
  const opened = await openProject((c) => {
    c.workbench.nextSend = okOutcome({ sent: { ...structuredClone(SENT), ...over } });
  });
  await click(opened.app, '[role="treeitem"]', "Lister");
  await click(opened.app, "button", "Envoyer");
  await flushPromises();
  return opened.app;
}

describe("faits de l'envoi (AM28, 5.1-b ; étude des parcours, X2)", () => {
  it("code en pastille, durée, taille, et l'environnement de l'envoi s'il diffère", async () => {
    app = await sent();
    const code = app.get(".result__code");
    expect(code.classes()).toContain("result__code--ok");
    expect(code.text()).toBe("200 OK");
    // L'envoi est parti dans « Recette », l'environnement actif est « Local » : il est écrit.
    expect(app.get(".received__sent").text()).toBe("Envoyée dans Recette");
    const file = "src/components/zones/ResultSide.vue";
    expect(cssValue(file, ".result__code", "border-radius")).toBe("var(--radius-md)");
    expect(cssValue(file, ".result__code--ok", "background")).toBe("var(--color-success-soft)");
    expect(cssValue(file, ".result__code--ko", "background")).toBe("var(--color-danger-soft)");
  });

  it("X2 : l'environnement de l'envoi n'est pas écrit quand c'est l'environnement actif", async () => {
    ({ app } = await openProject((c) => {
      c.workbench.nextSend = okOutcome({
        sent: { ...structuredClone(SENT), environment: "Local" },
      });
    }));
    await click(app, '[role="treeitem"]', "Lister");
    await click(app, "button", "Envoyer");
    await flushPromises();
    expect(app.get(".result__facts").text()).toContain("200 OK");
    expect(app.find(".received__sent").exists()).toBe(false);
  });
});

describe("onglet Envoyé (AM29, 5.1-h)", () => {
  it("URL résolue, en-têtes, corps, puis variables avec leur source, sans aide permanente", async () => {
    app = await sent();
    await openResponseTab(app, "Envoyé");
    expect(app.get(".sent__line").text()).toBe("POST https://recette.test/orders");
    expect(app.findAll(".sent__headers .facts__row").map((r) => r.text())).toEqual([
      "Content-Typeapplication/json",
      "AuthorizationBearer ••••••••",
    ]);
    // Chaque section dit ce qu'elle liste ; une section sans rien n'est pas montrée.
    expect(app.findAll(".sent__title").map((t) => t.text())).toEqual([
      "URL résolue",
      "En-têtes",
      "Corps envoyé",
      "Valeurs tirées à cet envoi",
      "Variables utilisées",
    ]);
    expect(
      app.findAll('[aria-label="Variables utilisées"] .sent__origin').map((o) => o.text()),
    ).toEqual(["Recette", "locale", "extraite"]);
    expect(app.findAll(".sent__body .sent__drawn").map((m) => m.text())).toEqual([
      "7c1e2b04",
      "lea@example.com",
    ]);
  });

  it("une requête sans en-tête à elle n'a pas de section « En-têtes »", async () => {
    app = await sent({ headers: [] });
    await openResponseTab(app, "Envoyé");
    expect(app.findAll(".sent__title").map((t) => t.text())).not.toContain("En-têtes");
    expect(app.find(".sent__headers").exists()).toBe(false);
  });

  it("le découpage retrouve chaque valeur tirée, la plus longue d'abord", () => {
    expect(
      drawnParts("a-12-123-b", [
        { name: "$n", value: "12", source: null },
        { name: "$m", value: "123", source: null },
      ]),
    ).toEqual([
      { text: "a-", drawn: null },
      { text: "12", drawn: "$n" },
      { text: "-", drawn: null },
      { text: "123", drawn: "$m" },
      { text: "-b", drawn: null },
    ]);
  });
});

describe("écran du run (AM30, 5.2-e et 5.2-f)", () => {
  it("fil d'Ariane, date de fin, « Relancer les échecs » plein et « Ouvrir le test »", async () => {
    let core;
    ({ app, core } = await openProject((c) => {
      c.workbench.runStatus.set("Clients/creer.yml", "failed");
    }));
    const row = app
      .findAll('li[role="presentation"]')
      .find((li) => li.get('[role="treeitem"]').text().includes("Clients"));
    await row?.get(".row__more").trigger("click");
    await flushPromises();
    await click(app, '[role="menuitem"]', "Exécuter le test");
    const run = app.get(".run");
    expect(run.get(".page-bar__crumbs").text()).toBe("Clients ›");
    expect(run.get(".page-bar__title").text()).toBe("Run #1");
    expect(run.get(".run__meta").text()).toMatch(/ · (aujourd'hui \d\d:\d\d|\d+ \S+ \d\d:\d\d)$/);
    const retry = run.findAll("button").find((b) => b.text() === "Relancer les échecs");
    expect(retry?.classes()).toContain("button--primary");
    await click(app, ".run__open-test", "Ouvrir le test");
    expect(core.calls.filter((c) => c.cmd === "layout_open_selection").at(-1)?.args).toMatchObject({
      content: { kind: "test", path: "Clients" },
    });
  });
});

describe("confirmation d'un environnement protégé (AM31, 3.3-c)", () => {
  it("« Envoyer vers <env> ? », la requête et l'hôte, bouton plein ; 🔒 sur la pastille", async () => {
    ({ app } = await openProject((c) => {
      const env = c.workbench.envs[0];
      if (env) {
        env.name = "Pré-production";
        env.protected = true;
        env.variables = [{ name: "baseUrl", value: "https://preprod.boutique.dev" }];
      }
      c.workbench.active = "Pré-production";
      c.workbench.requests.set(
        "Clients/creer.yml",
        newRequest("Créer", { method: "POST", url: "{{baseUrl}}/orders" }),
      );
      c.workbench.nextSend = { kind: "protectedEnvironment", message: "Environnement protégé." };
    }));
    expect(
      app
        .get('[aria-label="Environnement de boutique-tests : Pré-production (protégé)"]')
        .find("svg")
        .exists(),
    ).toBe(true);
    await click(app, '[role="treeitem"]', "Créer");
    await app.get(".editor__line").trigger("submit");
    await flushPromises();
    const dialog = app.get("dialog[open]");
    expect(dialog.get(".dialog__title").text()).toBe("Envoyer vers Pré-production ?");
    expect(dialog.get(".confirm__text").text().replace(/\s+/g, " ")).toBe(
      "Cet environnement est protégé. POST /orders peut modifier des données sur preprod.boutique.dev.",
    );
    const send = dialog.findAll("button").find((b) => b.text() === "Envoyer vers Pré-production");
    expect(send?.classes()).toContain("button--primary");
  });
});

describe("assertion ou extraction depuis une valeur du corps (AM32, E4, 4.2-b bis)", () => {
  it("un clic sur une valeur propose « Extraire dans une variable », puis la marque « → nom »", async () => {
    ({ app } = await openProject((c) => {
      const body = '{"id":"cus_7","items":[{"sku":"A1"}]}';
      const outcome = okOutcome();
      outcome.response = {
        ...outcome.response,
        headers: [["content-type", "application/json"]],
        body,
        sizeBytes: body.length,
      };
      c.workbench.nextSend = outcome;
    }));
    await click(app, '[role="treeitem"]', "Créer");
    await app.get(".editor__line").trigger("submit");
    await flushPromises();
    const value = app.get('.code [data-path="$.id"]');
    await value.trigger("click");
    await flushPromises();
    const pick = app.get('.value-menu[role="dialog"]');
    // « + Assertion » d'abord, qui reçoit le focus, avec l'égalité tirée par le cœur.
    const assertion = pick.get(".value-menu__item");
    expect(document.activeElement).toBe(assertion.element);
    expect(assertion.text().replace(/\s+/g, " ")).toBe("+ Assertion égal à « cus_7 »");
    // Le nom proposé vient de la place de la valeur ; il se modifie avant « Extraire ».
    const name = pick.get<HTMLInputElement>(".value-menu__name");
    expect(name.element.value).toBe("id");
    await name.setValue("client.id");
    await pick.get("form").trigger("submit");
    await flushPromises();
    expect(app.get(".toast").text()).toContain("Variable « client.id » extraite de body.id");
    expect(app.find(".value-menu").exists()).toBe(false);
    expect(app.get(".tok__extracted").text()).toBe("→ client.id");
    // Une clé ne se propose pas : seules les valeurs portent leur chemin.
    expect(app.findAll(".code .tok--key[data-path]")).toHaveLength(0);
  });

  it("E4 : « + Assertion » ajoute l'égalité sur la valeur cliquée ; Échap ferme sans rien ajouter", async () => {
    let core;
    ({ app, core } = await openProject((c) => {
      const body = '{"id":"cus_7","items":[{"sku":"A1"}]}';
      const outcome = okOutcome();
      outcome.response = {
        ...outcome.response,
        headers: [["content-type", "application/json"]],
        body,
        sizeBytes: body.length,
      };
      c.workbench.nextSend = outcome;
    }));
    await click(app, '[role="treeitem"]', "Créer");
    await app.get(".editor__line").trigger("submit");
    await flushPromises();
    // Échap ferme la proposition et rend le focus au corps.
    await app.get('.code [data-path="$.items[0].sku"]').trigger("click");
    await flushPromises();
    await app.get(".value-menu").trigger("keydown", { key: "Escape" });
    expect(app.find(".value-menu").exists()).toBe(false);
    expect(document.activeElement).toBe(app.get(".code").element);
    // « + Assertion » : l'égalité rejoint les assertions de la requête, enregistrée.
    await app.get('.code [data-path="$.items[0].sku"]').trigger("click");
    await flushPromises();
    await app.get(".value-menu__item").trigger("click");
    await flushPromises();
    expect(app.get(".toast").text()).toContain("Assertion ajoutée sur body.items[0].sku");
    await new Promise((resolve) => setTimeout(resolve, AUTOSAVE_MS + 50));
    await flushPromises();
    const saved = core.calls.filter((c) => c.cmd === "request_save").at(-1)?.args.request as
      RequestDoc | undefined;
    expect(saved?.assertions.at(-1)).toMatchObject({
      target: "body.items[0].sku",
      operator: "equals",
      value: "A1",
    });
  });
});

describe("cible d'une requête pour la confirmation (AM31)", () => {
  it("remplace les variables connues, espaces compris, et lit l'hôte", () => {
    expect(targetOf("{{ baseUrl }}/orders?x=1", { baseUrl: "https://preprod.test" })).toEqual({
      path: "/orders?x=1",
      host: "preprod.test",
    });
    expect(targetOf("{{inconnue}}/orders", {})).toEqual({
      path: "{{inconnue}}/orders",
      host: null,
    });
  });
});
