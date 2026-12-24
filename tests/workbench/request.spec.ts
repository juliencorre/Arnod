import { clearMocks } from "@tauri-apps/api/mocks";
import { type DOMWrapper, flushPromises } from "@vue/test-utils";
import { afterEach, describe, expect, it } from "vitest";

import { AUTOSAVE_MS } from "@/stores/workbench";

import type { FakeCore } from "../fakeCore";
import { BOUTIQUE_TESTS } from "../fixtures";
import { newRequest, okOutcome } from "../fakeWorkbench";
import type { AppWrapper } from "../mountApp";
import type { RequestDoc } from "@/types/ipc";
import { click, openEditorTab, openProject, openResponseTab, plainClients } from "./helpers";

let app: AppWrapper | undefined;

/** Variantes du corps, celle qui est choisie entre crochets. */
function variants(within: AppWrapper): string[] {
  return within.findAll(".body__variants .segments__item").map((item) => {
    const chosen = item.get<HTMLInputElement>("input").element.checked;
    return chosen ? `[${item.text()}]` : item.text();
  });
}

/** Laisse passer l'enregistrement automatique (EP1). */
async function waitAutosave(): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, AUTOSAVE_MS + 50));
  await flushPromises();
}

afterEach(() => {
  app?.unmount();
  app = undefined;
  clearMocks();
  document.body.innerHTML = "";
});

describe("éditer et envoyer une requête", () => {
  it("envoie la requête dans l'environnement actif et affiche la réponse", async () => {
    let core;
    ({ app, core } = await openProject());
    await click(app, '[role="treeitem"]', "Lister");
    await app.get(".editor__url").setValue("{{baseUrl}}/clients?x=1");
    await app.get(".editor__line").trigger("submit");
    await flushPromises();

    const send = core.calls.find((c) => c.cmd === "request_send");
    expect(send?.args).toMatchObject({ environment: "Local", confirmed: false });
    expect((send?.args.request as { url: string }).url).toBe("{{baseUrl}}/clients?x=1");
    // La requête modifiée est enregistrée avant l'envoi.
    expect(core.commands().indexOf("request_save")).toBeLessThan(
      core.commands().indexOf("request_send"),
    );
    expect(app.get(".result__facts").text()).toContain("200 OK");
    const verdict = app.get(".result__tab .tab-row__count--ok");
    expect(verdict.text()).toBe("✓ 1");
    expect(app.get(".response .code").text()).toContain('"name": "Alice"');
  });

  it("affiche l'erreur de variable inconnue sans réponse", async () => {
    ({ app } = await openProject((core) => {
      core.workbench.nextSend = {
        kind: "unknownVariable",
        message: "Variable « baseUrl » absente de l'environnement Local.",
      };
    }));
    await click(app, '[role="treeitem"]', "Santé");
    await app.get(".editor__line").trigger("submit");
    await flushPromises();
    expect(app.get(".response [role='alert']").text()).toContain("Variable « baseUrl »");
  });

  it("demande confirmation dans un environnement protégé, puis renvoie confirmé", async () => {
    let core;
    ({ app, core } = await openProject((c) => {
      c.workbench.nextSend = { kind: "protectedEnvironment", message: "Environnement protégé." };
    }));
    await click(app, '[role="treeitem"]', "Créer");
    await app.get(".editor__line").trigger("submit");
    await flushPromises();
    expect(app.find("dialog[open]").exists()).toBe(true);

    core.workbench.nextSend = okOutcome();
    await click(app, "dialog[open] button", "Envoyer vers Local");
    const sends = core.calls.filter((c) => c.cmd === "request_send");
    expect(sends.map((s) => s.args.confirmed)).toEqual([false, true]);
    expect(app.get(".result__facts").text()).toContain("200 OK");
  });

  it("propose des assertions d'après la réponse", async () => {
    ({ app } = await openProject());
    await click(app, '[role="treeitem"]', "Santé");
    await app.get(".editor__line").trigger("submit");
    await flushPromises();
    await openResponseTab(app, "Assertions");
    expect(app.findAll(".assertion")).toHaveLength(1);
    await click(app, ".assertions button", "Proposer des assertions");
    expect(app.findAll(".assertion")).toHaveLength(2);

    // Une vérification déjà présente n'est pas proposée deux fois.
    await click(app, ".assertions button", "Proposer des assertions");
    expect(app.findAll(".assertion")).toHaveLength(2);
  });

  it("paramètres de requête décrits, paramètres de chemin tirés de l'adresse (EP2)", async () => {
    let core;
    ({ app, core } = await openProject());
    await click(app, '[role="treeitem"]', "Santé");
    await openEditorTab(app, "Paramètres");
    // X3 : « Paramètres de chemin » n'est montré que si l'adresse en contient.
    expect(app.get(".editor__panel").text()).not.toContain("Paramètres de chemin");
    // R5 : la ligne prête reçoit le nom ; une autre attend dessous.
    await app.get('[aria-label="Nom, nouvelle ligne"]').setValue("notify");
    await app.get('[aria-label="Valeur, ligne 1"]').setValue("true");
    expect(app.find('[aria-label="Nom, nouvelle ligne"]').exists()).toBe(true);
    // La description n'a sa ligne qu'une fois demandée, le curseur dedans.
    expect(app.find(".pairs__description").exists()).toBe(false);
    await click(app, '[aria-label="Décrire notify"]');
    const description = app.get('[aria-label="Description, ligne 1"]');
    expect(document.activeElement).toBe(description.element);
    await description.setValue("Envoie l'e-mail");

    await app.get(".editor__url").setValue("{{baseUrl}}/orders/:id");
    expect(app.get(".editor__panel").text()).toContain("Paramètres de chemin");
    expect(app.get(".path-param__name").text()).toContain("id");
    await app.get('[aria-label="Valeur de id"]').setValue("ord_1042");

    await openResponseTab(app, "Assertions");
    await app.get(`[aria-label="Activer l'assertion 1"]`).setValue(false);
    expect(app.get(".assertion").classes()).toContain("assertion--off");

    await waitAutosave();
    const saved = core.workbench.requests.get("sante.yml");
    expect(saved?.params).toEqual([
      { name: "id", value: "ord_1042", enabled: true, kind: "path", description: "" },
      {
        name: "notify",
        value: "true",
        enabled: true,
        kind: "query",
        description: "Envoie l'e-mail",
      },
    ]);
    expect(saved?.assertions[0]?.enabled).toBe(false);
  });

  it("propose les opérateurs d'OpenCollection et masque la valeur inutile", async () => {
    ({ app } = await openProject());
    await click(app, '[role="treeitem"]', "Santé");
    await openResponseTab(app, "Assertions");
    const select = app.get(`[aria-label="Opérateur de l'assertion 1"]`);
    expect(select.findAll("option")).toHaveLength(28);
    await select.setValue("isArray");
    expect(app.find(`[aria-label="Valeur de l'assertion 1"]`).exists()).toBe(false);
    await select.setValue("between");
    expect(app.find(`[aria-label="Valeur de l'assertion 1"]`).exists()).toBe(true);
  });

  it("signale ce que le fichier garde sans qu'Arnod le gère", async () => {
    ({ app } = await openProject((core) => {
      const request = newRequest("Jeton", { preserved: ["scripts", "variables de requête"] });
      request.auth = { ...request.auth, type: "other", other: "oauth2" };
      request.body = { ...request.body, kind: "other", other: "multipart-form" };
      core.workbench.requests.set("jeton.yml", request);
    }));
    await click(app, '[role="treeitem"]', "Jeton");
    expect(app.get(".editor__preserved").text()).toContain("scripts, variables de requête");
    await openEditorTab(app, "Auth");
    expect(app.get(".editor__panel").text()).toContain("« oauth2 » conservée");
    await openEditorTab(app, "Corps");
    expect(app.get(".editor__panel").text()).toContain("« multipart-form » conservé");
    expect(app.find(".body__content").exists()).toBe(false);
  });

  it("enregistre seul, 600 ms après la dernière modification (EP1)", async () => {
    let core;
    ({ app, core } = await openProject());
    await click(app, '[role="treeitem"]', "Santé");
    // Q4 : tout s'enregistre seul, sans mot ; seul un échec s'écrit.
    const state = app.get(".editor__state");
    expect(state.attributes("data-save")).toBe("saved");
    await app.get(".editor__method").setValue("DELETE");
    await app.get(".editor__url").setValue("{{baseUrl}}/sante");
    expect(state.attributes("data-save")).toBe("pending");
    expect(state.text()).toBe("");
    const saves = () =>
      core.calls.filter(
        (c) =>
          c.cmd === "request_save" && (c.args.request as RequestDoc).url === "{{baseUrl}}/sante",
      );
    expect(saves()).toHaveLength(0);
    await waitAutosave();
    const saved = core.workbench.requests.get("sante.yml");
    expect(saved?.method).toBe("DELETE");
    expect(saved?.url).toBe("{{baseUrl}}/sante");
    expect(state.attributes("data-save")).toBe("saved");
    expect(state.text()).toBe("");
    expect(saves()).toHaveLength(1);
  });

  it("Q4 : un enregistrement en échec s'écrit, avec « Réessayer »", async () => {
    let core: FakeCore;
    ({ app, core } = await openProject());
    await click(app, '[role="treeitem"]', "Santé");
    core.failNext("request_save", { kind: "io", message: "Disque plein." });
    await app.get(".editor__url").setValue("{{baseUrl}}/sante");
    await waitAutosave();
    const state = app.get(".editor__state");
    expect(state.attributes("data-save")).toBe("error");
    expect(state.text().replace(/\s+/g, " ")).toBe("Non enregistré Réessayer");
    expect(state.get(".editor__notice--error").attributes("title")).toBe("Disque plein.");
    await click(app, ".editor__state button", "Réessayer");
    expect(state.attributes("data-save")).toBe("saved");
    expect(state.text()).toBe("");
    expect(core.workbench.requests.get("sante.yml")?.url).toBe("{{baseUrl}}/sante");
  });

  it("X1 : le nom est le titre, renommé par « Renommer » à Entrée, jamais pendant la frappe", async () => {
    let core;
    ({ app, core } = await openProject(plainClients));
    await click(app, '[role="treeitem"]', "Lister");
    // Le dossier précède le titre ; plus de champ « Nom ».
    expect(app.get(".editor__title").text()).toContain("Clients");
    expect(app.find(".meta__input").exists()).toBe(false);
    const title = app.get('input[aria-label="Nom de la requête"]');
    expect((title.element as HTMLInputElement).value).toBe("Lister");
    (title.element as HTMLInputElement).focus();
    await title.setValue("Lister les clients");
    await waitAutosave();
    expect(core.commands()).not.toContain("tree_rename");
    expect(
      core.calls.some(
        (c) =>
          c.cmd === "request_save" && (c.args.request as RequestDoc).name === "Lister les clients",
      ),
    ).toBe(false);
    await title.trigger("keydown", { key: "Enter" });
    await flushPromises();
    expect(core.calls.filter((c) => c.cmd === "tree_rename").map((c) => c.args)).toEqual([
      { project: BOUTIQUE_TESTS, path: "Clients/lister.yml", name: "Lister les clients" },
    ]);
    expect(core.workbench.requests.get("Clients/lister.yml")?.name).toBe("Lister les clients");
  });

  it("X1 : un renommage refusé rend le nom d'origine et le dit", async () => {
    let core: FakeCore;
    ({ app, core } = await openProject(plainClients));
    await click(app, '[role="treeitem"]', "Lister");
    core.failNext("tree_rename", {
      kind: "nameTaken",
      message: "Une requête « Créer » existe déjà.",
    });
    const title = app.get('input[aria-label="Nom de la requête"]');
    await title.setValue("Créer");
    await title.trigger("blur");
    await flushPromises();
    expect((title.element as HTMLInputElement).value).toBe("Lister");
    expect(document.body.textContent).toContain("Une requête « Créer » existe déjà.");
  });

  it("description par le menu ⋯, étiquettes dans la ligne de titre, au clavier (EP1, X1)", async () => {
    let core;
    ({ app, core } = await openProject());
    await click(app, '[role="treeitem"]', "Santé");
    // Sans description, aucune ligne : « Ajouter une description » est dans le menu ⋯.
    expect(app.find(".editor__description").exists()).toBe(false);
    const menu = app.get(".editor__menu");
    await menu.trigger("keydown", { key: "ArrowDown" });
    await flushPromises();
    const items = app.findAll('[role="menuitem"]').map((i) => i.text());
    expect(items).toEqual([
      "Copier en cURLCtrl+Maj+C",
      "Ajouter une description",
      "Renommer",
      "Dupliquer",
      "Copier ou déplacer…",
      "Déplacer vers▸",
      "Supprimer",
    ]);
    await app
      .findAll('[role="menuitem"]')
      .find((i) => i.text() === "Ajouter une description")
      ?.trigger("click");
    await flushPromises();
    const description = app.get(".editor__description");
    expect(document.activeElement).toBe(description.element);
    await description.setValue("Vérifie que le service répond.");
    await description.trigger("keydown", { key: "Enter" });
    // Étiquettes : un « + » compact dans la ligne de titre, les propositions de 4.9-a.
    const add = app.get('.editor__title [aria-label="Ajouter une étiquette"]');
    await add.trigger("click");
    await flushPromises();
    const input = app.get(".tag__input");
    expect(document.activeElement).toBe(input.element);
    await input.setValue("lecture");
    await input.trigger("keydown", { key: "Enter" });
    await click(app, ".tag__add");
    await app.get(".tag__input").setValue("lent");
    await app.get(".tag__input").trigger("keydown", { key: "Escape" });
    expect(app.findAll(".tag").map((t) => t.text().replace("×", "").trim())).toEqual(["lecture"]);
    await click(app, '[aria-label="Retirer l\'étiquette lecture"]');
    await click(app, ".tag__add");
    await app.get(".tag__input").setValue("critique");
    await app.get(".tag__input").trigger("keydown", { key: "Enter" });
    await waitAutosave();
    const saved = core.workbench.requests.get("sante.yml");
    expect(saved?.description).toBe("Vérifie que le service répond.");
    expect(saved?.tags).toEqual(["critique"]);
    // La description existe : elle reste sous le titre, l'entrée quitte le menu.
    expect(app.find(".editor__description").exists()).toBe(true);
  });

  it("corps à variantes : la sélectionnée part à l'envoi (EP3, RA4)", async () => {
    let core;
    ({ app, core } = await openProject());
    await click(app, '[role="treeitem"]', "Créer");
    await openEditorTab(app, "Corps");
    // « Aucun » : le type seul, sans phrase ni variante.
    expect((app.get(".body__type").element as HTMLSelectElement).value).toBe("none");
    expect(app.find(".body__add").exists()).toBe(false);
    await app.get(".body__type").setValue("json");
    await app.get(".body__content").setValue('{ "qty": 2 }');
    // Un seul corps : pas de choix ; « + Variante » en ajoute un second, et les nomme.
    expect(app.find(".body__variants").exists()).toBe(false);
    await click(app, ".body__add", "+ Variante");
    // X4 : le curseur est dans le nom de la nouvelle ; Échap garde celui proposé.
    const name = () => app?.get(".body__variant-name") as DOMWrapper<HTMLInputElement>;
    expect(document.activeElement).toBe(name().element);
    expect(name().element.value).toBe("Variante 2");
    await name().trigger("keydown", { key: "Escape" });
    expect(variants(app)).toEqual(["Variante 1", "[Variante 2]"]);
    // La variante choisie a son « ⋯ » : « Renommer » y remet le curseur, Entrée valide.
    await click(app, '[aria-label="Actions de la variante « Variante 2 »"]');
    await click(app, '[role="menuitem"]', "Renommer");
    expect(document.activeElement).toBe(name().element);
    await name().setValue("Vide");
    await name().trigger("keydown", { key: "Enter" });
    expect(variants(app)).toEqual(["Variante 1", "[Vide]"]);
    // Une variante se choisit d'un clic : son contenu suit.
    await app.get('.body__variants input[value="0"]').setValue(true);
    expect((app.get(".body__content").element as HTMLTextAreaElement).value).toBe('{ "qty": 2 }');
    await app.get('.body__variants input[value="1"]').setValue(true);
    await app.get(".body__content").setValue("{}");
    await app.get(".editor__line").trigger("submit");
    await flushPromises();
    const sent = core.calls.find((c) => c.cmd === "request_send")?.args as {
      request: { body: { selected: number; variants: { title: string; content: string }[] } };
      path: string;
    };
    expect(sent.path).toBe("Clients/creer.yml");
    expect(sent.request.body.selected).toBe(1);
    expect(sent.request.body.variants.map((v) => [v.title, v.content])).toEqual([
      ["Variante 1", '{ "qty": 2 }'],
      ["Vide", "{}"],
    ]);
  });

  it("une variante se supprime par son « ⋯ », « Annuler » la remet à sa place (RA4)", async () => {
    ({ app } = await openProject((core) => {
      const request = newRequest("Payer", { method: "POST" });
      request.body = {
        ...request.body,
        kind: "json",
        selected: 0,
        variants: ["Nominal", "Montant nul"].map((title, index) => ({
          title,
          content: `{ "amount": ${String(index)} }`,
          form: [],
          parts: [],
          file: "",
          contentType: "",
        })),
      };
      core.workbench.requests.set("payer.yml", request);
    }));
    await click(app, '[role="treeitem"]', "Payer");
    expect(variants(app)).toEqual(["[Nominal]", "Montant nul"]);
    await click(app, '[aria-label="Actions de la variante « Nominal »"]');
    await click(app, '[role="menuitem"]', "Supprimer");
    // Une variante reste, nommée : elle garde son nom et son contenu.
    expect(variants(app)).toEqual(["[Montant nul]"]);
    expect((app.get(".body__content").element as HTMLTextAreaElement).value).toBe(
      '{ "amount": 1 }',
    );
    expect(app.get(".toast__message").text()).toBe("Variante « Nominal » supprimée.");
    await click(app, ".toast__action", "Annuler");
    expect(variants(app)).toEqual(["[Nominal]", "Montant nul"]);
    expect((app.get(".body__content").element as HTMLTextAreaElement).value).toBe(
      '{ "amount": 0 }',
    );
  });

  it("réglages hérités ou propres (EP7)", async () => {
    let core;
    ({ app, core } = await openProject());
    await click(app, '[role="treeitem"]', "Santé");
    // R3 : « Réglages » est rangé dans ⋯.
    await openEditorTab(app, "Réglages");
    const timeout = app.get('[data-setting="timeoutMs"]');
    expect(timeout.findAll(".segments__item").map((item) => item.text())).toEqual([
      "Hérité · 30 s",
      "5 s",
      "10 s",
      "60 s",
      "Aucun",
    ]);
    const radios = timeout.findAll<HTMLInputElement>("input");
    expect(radios[0]?.element.checked).toBe(true);
    await radios[1]?.setValue(true);
    await app.get('[data-setting="followRedirects"] input[value="false"]').setValue(true);
    await waitAutosave();
    expect(core.workbench.requests.get("sante.yml")?.settings).toEqual({
      timeoutMs: 5000,
      followRedirects: false,
      maxRedirects: null,
      encodeUrl: null,
    });
  });

  it("auth héritée : la note dit ce qui part (EP5)", async () => {
    ({ app } = await openProject((core) => {
      const request = newRequest("Payer");
      request.auth = { ...request.auth, type: "inherit" };
      request.inherited.auth = {
        source: "dossier « Paiements »",
        auth: { ...request.auth, type: "bearer", token: "{{token}}" },
      };
      core.workbench.requests.set("payer.yml", request);
    }));
    await click(app, '[role="treeitem"]', "Payer");
    await openEditorTab(app, "Auth");
    // AM35 (3.4-b) : une carte dit la nature, la source, où elle part et les valeurs lues.
    const card = app.get(".inherited");
    expect(card.get(".inherited__kind strong").text()).toBe("Bearer");
    expect(card.get(".inherited__source").text()).toBe("du dossier « Paiements »");
    expect(card.findAll(".inherited__facts dd").map((d) => d.text())).toEqual([
      "Authorization: Bearer ••••••••",
      "token",
    ]);
    expect(card.find(".inherited__open").exists()).toBe(false);
  });

  it("auth héritée du projet : « du projet », libellé du cœur (inherit::project_source)", async () => {
    ({ app } = await openProject((core) => {
      const request = newRequest("Payer");
      request.auth = { ...request.auth, type: "inherit" };
      request.inherited.auth = {
        source: "projet « boutique-tests »",
        auth: { ...request.auth, type: "bearer", token: "{{token}}" },
      };
      core.workbench.requests.set("payer.yml", request);
    }));
    await click(app, '[role="treeitem"]', "Payer");
    await openEditorTab(app, "Auth");
    expect(app.get(".inherited__source").text()).toBe("du projet « boutique-tests »");
    expect(app.get(".inherited__open").text()).toBe("Ouvrir");
  });
});

describe("réponses attendues (EP8, EP9 ; étude des parcours, X2, S6)", () => {
  const OK_EXAMPLE = {
    name: "Service disponible",
    description: "",
    status: 200,
    statusText: "OK",
    headers: [],
    bodyKind: "none" as const,
    body: "",
  };

  /** Entrées du « ⋯ » de la réponse, menu refermé ensuite. */
  async function moreOf(wrapper: AppWrapper): Promise<string[]> {
    await click(wrapper, ".result__more");
    const items = wrapper.findAll('[role="menuitem"]').map((i) => i.text());
    await click(wrapper, ".result__more");
    return items;
  }

  function linkedOrder(examples: RequestDoc["examples"] = []): RequestDoc {
    return newRequest("Créer une commande", {
      method: "POST",
      contract: { file: "contracts/commandes.yaml", operation: "POST /orders" },
      examples,
    });
  }

  it("R6 : elles sont dans ⋯ d'une requête liée ou qui en a ; un endpoint documenté s'ouvre dessus", async () => {
    ({ app } = await openProject((core) => {
      core.workbench.requests.set("commande.yml", linkedOrder([OK_EXAMPLE]));
      core.workbench.requests.set("annuler.yml", { ...linkedOrder(), name: "Annuler" });
    }));
    const tabs = () => app?.findAll(".result__tab").map((t) => t.text()) ?? [];
    const selected = () => app?.get('.result__tab[aria-selected="true"]').text();
    // Ni contrat ni réponse attendue : elles n'existent pas pour cette requête.
    await click(app, '[role="treeitem"]', "Santé");
    expect(await moreOf(app)).not.toContain("Réponses attendues");
    expect(tabs()).toEqual(["Réponse", "Assertions 11", "Variables"]);
    // Un endpoint jamais envoyé qui en a s'ouvre dessus : sa section rejoint la rangée.
    await click(app, '[role="treeitem"]', "Créer une commande");
    expect(tabs().at(-1)).toBe("Attendues 1");
    expect(selected()).toBe("Attendues 1");
    expect(app.findAll(".expected__row")).toHaveLength(1);
    // Sans réponse attendue écrite, « Réponse » reste l'onglet ouvert ; ⋯ les propose.
    await click(app, '[role="treeitem"]', "Annuler");
    expect(selected()).toBe("Réponse");
    expect(await moreOf(app)).toContain("Réponses attendues");
    await openResponseTab(app, "Réponses attendues");
    expect(app.get(".expected").text()).toContain("Aucune réponse attendue.");
  });

  it("ajoute, modifie, duplique et supprime avec « Annuler »", async () => {
    let core;
    ({ app, core } = await openProject((c) => {
      c.workbench.requests.set("sante.yml", newRequest("Santé", { examples: [OK_EXAMPLE] }));
    }));
    await click(app, '[role="treeitem"]', "Santé");
    await openResponseTab(app, "Réponses attendues");
    expect(app.findAll(".expected__row")).toHaveLength(1);
    // X3 : plus d'aide permanente sous la liste.
    expect(app.find(".expected__empty").exists()).toBe(false);
    await click(app, ".expected__add", "+ Réponse");
    const fields = app.findAll(".expected__fields input");
    await fields[0]?.setValue("201");
    await fields[1]?.setValue("Created");
    await fields[2]?.setValue("Commande créée");
    await click(app, ".expected__back", "← Réponses attendues");
    expect(app.findAll(".expected__row")[1]?.text()).toContain("Commande créée");
    expect(app.get('.result__tab[aria-selected="true"]').text()).toBe("Attendues 2");

    await click(app, '[aria-label="Dupliquer la réponse 201 Commande créée"]');
    expect(app.findAll(".expected__name").map((n) => n.text())).toEqual([
      "Service disponible",
      "Commande créée",
      "Commande créée (copie)",
    ]);
    await click(app, '[aria-label="Supprimer la réponse 201 Commande créée (copie)"]');
    expect(app.findAll(".expected__row")).toHaveLength(2);
    expect(document.body.textContent).toContain("Réponse 201 Commande créée (copie) supprimée.");
    await click(app, ".toast button", "Annuler");
    expect(app.findAll(".expected__row")).toHaveLength(3);

    await waitAutosave();
    const saved = core.workbench.requests.get("sante.yml");
    expect(saved?.examples.map((e) => [e.status, e.statusText, e.name])).toEqual([
      [200, "OK", "Service disponible"],
      [201, "Created", "Commande créée"],
      [201, "Created", "Commande créée (copie)"],
    ]);
  });

  it("S6 : « Garder comme réponse attendue », dans ⋯ de la réponse ; « Voir » l'ouvre", async () => {
    let core;
    ({ app, core } = await openProject());
    await click(app, '[role="treeitem"]', "Santé");
    // Rien à garder avant un envoi.
    expect(await moreOf(app)).not.toContain("Garder comme réponse attendue");
    await app.get(".editor__line").trigger("submit");
    await flushPromises();
    await click(app, ".result__more");
    await click(app, '[role="menuitem"]', "Garder comme réponse attendue");
    expect(core.commands()).toContain("request_example_from_response");
    expect(app.get(".toast__message").text()).toBe("✓ Réponse 200 gardée comme réponse attendue.");
    // La réponse reste sur l'onglet choisi ; « Voir » ouvre la réponse gardée.
    expect(app.find(".expected").exists()).toBe(false);
    await click(app, ".toast__action", "Voir");
    await flushPromises();
    const code = app.get(".expected__fields input[type=number]");
    expect((code.element as HTMLInputElement).value).toBe("200");
  });

  it("S6 : une requête liée à un contrat garde sa réponse par la même entrée", async () => {
    let core;
    ({ app, core } = await openProject((c) => {
      c.workbench.requests.set("commande.yml", linkedOrder());
    }));
    await click(app, '[role="treeitem"]', "Créer une commande");
    await app.get(".editor__line").trigger("submit");
    await flushPromises();
    await openResponseTab(app, "Réponses attendues");
    // La liste vide dit où se trouve la commande, sans la doubler d'un bouton.
    expect(app.get(".expected__empty").text()).toContain("Garder comme réponse attendue");
    expect(app.findAll(".expected button").map((b) => b.text())).toEqual(["+ Réponse"]);
    await click(app, ".result__more");
    await click(app, '[role="menuitem"]', "Garder comme réponse attendue");
    expect(core.commands()).toContain("request_example_from_response");
    expect(app.findAll(".expected__row")).toHaveLength(1);
  });
});
