import { clearMocks } from "@tauri-apps/api/mocks";
import { flushPromises } from "@vue/test-utils";
import { afterEach, describe, expect, it } from "vitest";

import { AUTOSAVE_MS } from "@/stores/workbench";

import type { FakeCore } from "../fakeCore";
import { BOUTIQUE_TESTS } from "../fixtures";
import { newRequest, okOutcome } from "../fakeWorkbench";
import type { AppWrapper } from "../mountApp";
import type { RequestDoc } from "@/types/ipc";
import { click, openEditorTab, openProject } from "./helpers";

let app: AppWrapper | undefined;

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
    expect(app.get(".result__status").text()).toContain("200 OK");
    expect(app.get(".result__verdict").text()).toBe("✓ 1 assertion");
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
    expect(app.get(".result__status").text()).toContain("200 OK");
  });

  it("propose des assertions d'après la réponse", async () => {
    ({ app } = await openProject());
    await click(app, '[role="treeitem"]', "Santé");
    await app.get(".editor__line").trigger("submit");
    await flushPromises();
    await click(app, ".result__tab", "Assertions");
    await click(app, ".response button", "Proposer des assertions");
    await click(app, ".editor__tab", "Assertions");
    expect(app.findAll(".assertion")).toHaveLength(2);

    // Une vérification déjà présente n'est pas proposée deux fois.
    await click(app, ".response button", "Proposer des assertions");
    expect(app.findAll(".assertion")).toHaveLength(2);
  });

  it("paramètres de requête décrits, paramètres de chemin tirés de l'adresse (EP2)", async () => {
    let core;
    ({ app, core } = await openProject());
    await click(app, '[role="treeitem"]', "Santé");
    await click(app, ".editor__tab", "Paramètres");
    // X3 : « Paramètres de chemin » n'est montré que si l'adresse en contient.
    expect(app.get(".editor__panel").text()).not.toContain("Paramètres de chemin");
    await click(app, ".pairs__add", "+ Paramètre");
    // X4 : le curseur est dans le nom de la ligne ajoutée.
    expect(document.activeElement).toBe(app.get('[aria-label="Nom, ligne 1"]').element);
    await app.get('[aria-label="Nom, ligne 1"]').setValue("notify");
    await app.get('[aria-label="Valeur, ligne 1"]').setValue("true");
    await app.get('[aria-label="Description, ligne 1"]').setValue("Envoie l'e-mail");

    await app.get(".editor__url").setValue("{{baseUrl}}/orders/:id");
    expect(app.get(".editor__panel").text()).toContain("Paramètres de chemin");
    expect(app.get(".path-param__name").text()).toContain("id");
    await app.get('[aria-label="Valeur de id"]').setValue("ord_1042");

    await click(app, ".editor__tab", "Assertions");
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
    await click(app, ".editor__tab", "Assertions");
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
    await click(app, ".editor__tab", "Auth");
    expect(app.get(".editor__panel").text()).toContain("« oauth2 » conservée");
    await click(app, ".editor__tab", "Corps");
    expect(app.get(".editor__panel").text()).toContain("« multipart-form » conservé");
    expect(app.find(".body__content").exists()).toBe(false);
  });

  it("enregistre seul, 600 ms après la dernière modification (EP1)", async () => {
    let core;
    ({ app, core } = await openProject());
    await click(app, '[role="treeitem"]', "Santé");
    expect(app.get(".editor__saved").text()).toBe("✓ Enregistré");
    await app.get(".editor__method").setValue("DELETE");
    await app.get(".editor__url").setValue("{{baseUrl}}/sante");
    expect(app.get(".editor__saved").text()).toBe("Modifications en attente…");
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
    expect(app.get(".editor__saved").text()).toBe("✓ Enregistré");
    expect(saves()).toHaveLength(1);
  });

  it("X1 : le nom est le titre, renommé par « Renommer » à Entrée, jamais pendant la frappe", async () => {
    let core;
    ({ app, core } = await openProject());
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
    ({ app, core } = await openProject());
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
      "Ajouter une description",
      "Renommer",
      "Dupliquer",
      "Copier ou déplacer…",
      "Déplacer vers▸",
      "Mettre à la corbeille",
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

  it("corps à variantes : la sélectionnée part à l'envoi (EP3)", async () => {
    let core;
    ({ app, core } = await openProject());
    await click(app, '[role="treeitem"]', "Créer");
    await click(app, ".editor__tab", "Corps");
    expect(app.get(".editor__panel").text()).toContain("Cette requête part sans corps.");
    await app.get(".body__type").setValue("json");
    await app.get(".body__content").setValue('{ "qty": 2 }');
    await click(app, ".body__action", "+ Variante");
    const chips = app.findAll(".body__variant");
    expect(chips.map((c) => c.text())).toEqual(["Variante 1", "Variante 2"]);
    expect(chips[1]?.attributes("aria-pressed")).toBe("true");
    await app.get(".body__name input").setValue("Vide");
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

  it("réglages hérités ou propres (EP7)", async () => {
    let core;
    ({ app, core } = await openProject());
    await click(app, '[role="treeitem"]', "Santé");
    // X1 : « Réglages » est rangé dans « Plus ▾ ».
    await openEditorTab(app, "Réglages");
    const timeout = app.get('[aria-labelledby="setting-timeoutMs"]');
    const choices = timeout.findAll("button");
    expect(choices.map((b) => b.text())).toEqual(["Hérité · 30 s", "5 s", "10 s", "60 s", "Aucun"]);
    expect(choices[0]?.attributes("aria-pressed")).toBe("true");
    await choices[1]?.trigger("click");
    const follow = app.get('[aria-labelledby="setting-followRedirects"]').findAll("button");
    await follow[2]?.trigger("click");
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
    await click(app, ".editor__tab", "Auth");
    // AM35 (3.4-b) : une carte dit la nature, la source, où elle part et les valeurs lues.
    const card = app.get(".inherited");
    expect(card.get(".inherited__kind").text()).toBe("Bearer");
    expect(card.get(".inherited__source").text()).toBe("réglée sur le dossier « Paiements »");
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
    await click(app, ".editor__tab", "Auth");
    expect(app.get(".inherited__source").text()).toContain(
      "réglée sur le projet « boutique-tests »",
    );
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

  it("X2 : l'onglet n'est dans la rangée que pour une requête liée ou qui en a déjà", async () => {
    ({ app } = await openProject((core) => {
      core.workbench.requests.set(
        "commande.yml",
        newRequest("Créer une commande", {
          method: "POST",
          contract: { file: "contracts/commandes.yaml", operation: "POST /orders" },
        }),
      );
    }));
    await click(app, '[role="treeitem"]', "Santé");
    const labels = () => app?.findAll(".result__tab").map((t) => t.text()) ?? [];
    expect(labels()).not.toContain("Réponses attendues");
    // Un endpoint pas encore envoyé s'ouvre sur ses réponses attendues.
    await click(app, '[role="treeitem"]', "Créer une commande");
    expect(labels()).toContain("Réponses attendues");
    const selected = app
      .findAll(".result__tab")
      .find((t) => t.attributes("aria-selected") === "true");
    expect(selected?.text()).toBe("Réponses attendues");
    expect(app.get(".expected").text()).toContain("Aucune réponse attendue.");
  });

  it("ajoute, modifie, duplique et supprime avec « Annuler »", async () => {
    let core;
    ({ app, core } = await openProject((c) => {
      c.workbench.requests.set("sante.yml", newRequest("Santé", { examples: [OK_EXAMPLE] }));
    }));
    await click(app, '[role="treeitem"]', "Santé");
    await click(app, ".result__tab", "Réponses attendues");
    expect(app.findAll(".expected__row")).toHaveLength(1);
    // X3 : plus d'aide permanente sous la liste.
    expect(app.find(".expected > .hint").exists()).toBe(false);
    await click(app, "button", "+ Réponse");
    await app.get(".grid input[type=number]").setValue("201");
    await app.findAll(".grid input")[1]?.setValue("Created");
    await app.findAll(".grid input")[2]?.setValue("Commande créée");
    await click(app, ".action", "← Réponses attendues");
    expect(app.findAll(".expected__row")[1]?.text()).toContain("Commande créée");
    expect(app.get(".result__tab .result__badge").text()).toBe("2");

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

  it("S6 : « Garder comme réponse attendue », dans « Plus ▾ » hors contrat ; « Voir » l'ouvre", async () => {
    let core;
    ({ app, core } = await openProject());
    await click(app, '[role="treeitem"]', "Santé");
    await app.get(".editor__line").trigger("submit");
    await flushPromises();
    // Hors contrat : pas dans la ligne d'état.
    expect(app.find(".result__keep").exists()).toBe(false);
    await click(app, ".result__more");
    await click(app, '[role="menuitem"]', "Garder comme réponse attendue");
    expect(core.commands()).toContain("request_example_from_response");
    expect(app.get(".toast__message").text()).toBe("✓ Réponse 200 gardée comme réponse attendue.");
    // Le résultat reste sur l'onglet choisi ; « Voir » ouvre la réponse gardée.
    expect(app.find(".expected").exists()).toBe(false);
    await click(app, ".toast__action", "Voir");
    await flushPromises();
    expect((app.get(".grid input[type=number]").element as HTMLInputElement).value).toBe("200");
  });

  it("S6 : une requête liée à un contrat garde sa réponse depuis la ligne d'état", async () => {
    let core;
    ({ app, core } = await openProject((c) => {
      c.workbench.requests.set(
        "commande.yml",
        newRequest("Créer une commande", {
          method: "POST",
          contract: { file: "contracts/commandes.yaml", operation: "POST /orders" },
        }),
      );
    }));
    await click(app, '[role="treeitem"]', "Créer une commande");
    await app.get(".editor__line").trigger("submit");
    await flushPromises();
    // 3.2-a : « Depuis la dernière réponse reçue » a quitté la liste des réponses attendues.
    await click(app, ".result__tab", "Réponses attendues");
    expect(app.findAll(".expected button").some((b) => b.text().startsWith("Depuis"))).toBe(false);
    await click(app, ".result__keep", "Garder comme réponse attendue");
    expect(core.commands()).toContain("request_example_from_response");
    expect(app.findAll(".expected__row")).toHaveLength(1);
  });
});
