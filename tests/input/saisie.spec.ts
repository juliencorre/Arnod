import { clearMocks } from "@tauri-apps/api/mocks";
import { emptyOAuth2 } from "@/lib/auth";
import { flushPromises } from "@vue/test-utils";
import { afterEach, describe, expect, it, vi } from "vitest";

import { variableNames, variableSegments } from "@/lib/variables";
import type { Pair, RequestDoc } from "@/types/ipc";

import { installFakeCore } from "../fakeCore";
import { newRequest } from "../fakeWorkbench";
import { firstRunSnapshot } from "../fixtures";
import { type AppWrapper, mountApp } from "../mountApp";
import { click, openEditorTab, openProject } from "../workbench/helpers";

/** Saisie, texte et cURL (docs/plan-mvp-b-saisie-curl.md, 5.1-b ter, 5.1-b quater, 2.1-a sexies). */
let app: AppWrapper | undefined;

afterEach(() => {
  app?.unmount();
  app = undefined;
  clearMocks();
  vi.unstubAllGlobals();
  document.body.innerHTML = "";
});

/** Laisse passer la relecture des variables après une frappe (250 ms). */
async function waitInput(): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, 300));
  await flushPromises();
}

const ORDER = newRequest("Créer une commande", {
  method: "POST",
  url: "{{baseUrl}}/{{apiVersion}}/orders",
  headers: [
    {
      name: "Content-Type",
      value: "application/json",
      enabled: true,
      kind: "query",
      description: "",
    },
    { name: "X-Client", value: "arnod-tests", enabled: true, kind: "query", description: "" },
  ],
  body: {
    kind: "json",
    variants: [
      {
        title: "",
        content: '{"ref":"{{$randomUUID}}"}',
        form: [],
        parts: [],
        file: "",
        contentType: "",
      },
    ],
    selected: 0,
    other: "",
  },
});

async function openOrder(): Promise<{ app: AppWrapper; core: ReturnType<typeof installFakeCore> }> {
  const opened = await openProject((core) => {
    core.workbench.requests.set("commandes.yml", structuredClone(ORDER));
    core.workbench.envs.push({
      name: "Recette",
      color: "orange",
      protected: false,
      variables: [{ name: "apiVersion", value: "v2" }],
      locals: [],
    });
  });
  await click(opened.app, '[role="treeitem"]', "Créer une commande");
  await waitInput();
  return opened;
}

describe("variables inconnues soulignées (5.1-b ter)", () => {
  it("découpe un texte autour de ses variables ; les valeurs dynamiques ne sont jamais inconnues", () => {
    const known = new Set(["baseUrl"]);
    expect(variableSegments("{{baseUrl}}/{{ x }}/{{$guid}}", known)).toEqual([
      { text: "{{baseUrl}}", unknown: false },
      { text: "/", unknown: false },
      { text: "{{ x }}", unknown: true },
      { text: "/", unknown: false },
      { text: "{{$guid}}", unknown: false },
    ]);
    expect(variableSegments("sans variable {{", known)).toEqual([
      { text: "sans variable {{", unknown: false },
    ]);
  });

  it("liste les noms des variables d'un texte, sans doublon ni valeur dynamique (4.7-a)", () => {
    expect(variableNames("{{baseUrl}}/pays/{{ code }}?q={{code}}&id={{$guid}}&x={{}}")).toEqual([
      "baseUrl",
      "code",
    ]);
    expect(variableNames("/sans/variable/{{")).toEqual([]);
  });

  it("souligne et signale la variable inconnue de l'environnement actif, avec où elle est définie", async () => {
    let core;
    ({ app, core } = await openOrder());

    const input = core.calls.find((c) => c.cmd === "request_input");
    expect(input?.args).toMatchObject({ environment: "Local", path: "commandes.yml" });
    const url = app.get(".editor__url");
    expect(url.attributes("data-unknown-variables")).toBe("{{apiVersion}}");
    expect(app.get(".variable-marks mark").text()).toBe("{{apiVersion}}");
    const banner = app.get(".unknown");
    // RA10 : une ligne, la variable, où elle manque, où elle est définie.
    expect(banner.findAll("li")).toHaveLength(1);
    expect(banner.get(".unknown__text").text()).toBe(
      "apiVersion est inconnue dans Local ; définie dans Recette (v2)",
    );
    expect(url.attributes("aria-describedby")).toBe(banner.attributes("id"));
    // Le corps n'a qu'une valeur dynamique : rien n'y est souligné.
    await click(app, '[role="tab"]', "Corps");
    expect(app.get(".body__content").attributes("data-unknown-variables")).toBeUndefined();
  });

  it("« Ajouter » écrit la valeur saisie sur place dans l'environnement actif, rien avant (S9)", async () => {
    let core;
    ({ app, core } = await openOrder());
    const value = app.get(".unknown__value");
    expect(value.attributes("aria-label")).toBe("Valeur de apiVersion dans Local");
    expect(value.attributes("type")).toBe("text");
    const scopes = app.findAll<HTMLInputElement>(".unknown .segments__input");
    expect(scopes.map((s) => s.element.checked)).toEqual([true, false]);

    // Saisir la valeur et changer de portée n'écrit rien.
    await value.setValue("v3");
    await scopes[1]?.setValue(true);
    expect(value.attributes("type")).toBe("password");
    await scopes[0]?.setValue(true);
    await waitInput();
    expect(core.calls.filter((c) => c.cmd === "environment_save" || c.cmd === "local_set")).toEqual(
      [],
    );

    await app.get(".unknown__form").trigger("submit");
    await waitInput();
    const save = core.calls.find((c) => c.cmd === "environment_save");
    const env = save?.args.environment as { name: string; variables: Pair[] };
    expect(env.name).toBe("Local");
    expect(env.variables).toContainEqual({ name: "apiVersion", value: "v3" });
    expect(core.calls.some((c) => c.cmd === "local_set")).toBe(false);
    expect(app.find(".unknown").exists()).toBe(false);
    expect(app.get(".editor__url").attributes("data-unknown-variables")).toBeUndefined();
  });

  it("un nom de secret est proposé en portée locale : la valeur va au coffre de ce poste (S9)", async () => {
    let core;
    ({ app, core } = await openProject((c) => {
      c.workbench.requests.set(
        "jeton.yml",
        newRequest("Jeton", { method: "GET", url: "{{baseUrl}}/orders?cle={{apiToken}}" }),
      );
    }));
    await click(app, '[role="treeitem"]', "Jeton");
    await waitInput();

    expect(core.calls.find((c) => c.cmd === "variable_scope")?.args).toEqual({
      name: "apiToken",
    });
    const scopes = app.findAll<HTMLInputElement>(".unknown .segments__input");
    expect(scopes.map((s) => s.element.checked)).toEqual([false, true]);
    const value = app.get(".unknown__value");
    expect(value.attributes("type")).toBe("password");
    await value.setValue("s3cret");
    expect(core.calls.some((c) => c.cmd === "environment_save")).toBe(false);

    await click(app, ".unknown button", "Ajouter");
    await waitInput();
    const save = core.calls.find((c) => c.cmd === "environment_save");
    const env = save?.args.environment as { variables: Pair[]; locals: string[] };
    expect(env.locals).toContain("apiToken");
    expect(env.variables.some((v) => v.name === "apiToken")).toBe(false);
    expect(core.calls.find((c) => c.cmd === "local_set")?.args).toEqual({
      project: expect.any(String) as string,
      environment: "Local",
      name: "apiToken",
      value: "s3cret",
      secret: true,
    });
    expect(document.body.textContent).toContain(
      "✓ Variable « apiToken » ajoutée à Local, valeur au coffre de ce poste.",
    );
  });

  it("« Environnements… » ouvre la gestion des environnements", async () => {
    ({ app } = await openOrder());
    await click(app, ".unknown button", "Environnements…");
    expect(app.find("dialog").exists()).toBe(true);
  });

  it("DE7 : un compteur en pastille, une seule forme (plus de point « rempli »)", async () => {
    ({ app } = await openOrder());
    const tab = (label: string) => {
      const found = app?.findAll('[role="tab"]').find((t) => t.text().startsWith(label));
      if (!found) throw new Error(`onglet ${label} absent`);
      return found;
    };
    expect(tab("En-têtes").get(".editor__badge").text()).toBe("2");
    expect(tab("Corps").text()).toBe("Corps");
    expect(app.find(".editor__dot").exists()).toBe(false);
  });

  it("liste, grisés, les en-têtes ajoutés à l'envoi", async () => {
    ({ app } = await openOrder());
    await click(app, '[role="tab"]', "En-têtes");
    const added = app.get('[aria-label="En-têtes ajoutés à l\'envoi"]');
    const names = added.findAll(".added__name").map((n) => n.text());
    // Content-Type est saisi dans la requête : il remplace celui d'Arnod.
    expect(names).toEqual(["User-Agent", "Accept", "Content-Length", "Host"]);
    expect(app.get(".stack .caption").text().replace(/\s+/g, " ")).toBe("Ajoutés à l'envoi 4");
  });

  it("une seule liste avec ceux du projet ; redéfini par la requête, un en-tête n'y est plus", async () => {
    ({ app } = await openProject((core) => {
      const request = newRequest("Lister", {
        headers: [{ name: "x-canal", value: "web", enabled: true, kind: "query", description: "" }],
      });
      request.inherited.headers = [
        { name: "X-Canal", value: "api", source: "projet" },
        { name: "X-Agence", value: "{{agence}}", source: "dossier Clients" },
      ];
      core.workbench.requests.set("Clients/lister.yml", request);
    }));
    await click(app, '[role="treeitem"]', "Lister");
    await openEditorTab(app, "En-têtes");
    await waitInput();
    /** Ce que le projet et ses dossiers ajoutent : nom, valeur, origine. */
    const inherited = () =>
      app
        ?.findAll(".added__row")
        .filter((r) => r.get(".added__name").text().startsWith("X-"))
        .map((r) => [
          r.get(".added__name").text(),
          r.get(".added__value code").text(),
          r.get(".added__source").text(),
        ]);
    expect(inherited()).toEqual([["X-Agence", "{{agence}}", "dossier Clients"]]);
    // Mis de côté, l'en-tête de la requête ne remplace plus celui du projet.
    await app.get('[aria-label="Désactiver x-canal"]').setValue(false);
    await flushPromises();
    expect(inherited()).toEqual([
      ["X-Canal", "api", "projet"],
      ["X-Agence", "{{agence}}", "dossier Clients"],
    ]);
  });
});

describe("la requête en texte (5.1-b quater)", () => {
  it("« Éditer en texte » : la liste devient du texte, dix lignes collées d'un coup", async () => {
    let core;
    ({ app, core } = await openOrder());
    await click(app, '[role="tab"]', "En-têtes");
    await click(app, ".pairs__mode");

    const area = app.get<HTMLTextAreaElement>(".pairs__textarea");
    expect(area.element.value).toBe("Content-Type: application/json\nX-Client: arnod-tests");
    expect(document.activeElement).toBe(area.element);
    const lines = Array.from({ length: 10 }, (_, i) => `X-H${String(i)}: ${String(i)}`);
    await area.setValue(lines.join("\n"));
    await flushPromises();
    // Le même bouton revient au tableau : il porte son état (`aria-pressed`).
    const mode = app.get(".pairs__mode");
    expect(mode.attributes("aria-pressed")).toBe("true");
    expect(mode.attributes("title")).toBe("Revenir au tableau");
    await mode.trigger("click");
    await flushPromises();

    expect(app.findAll(".pairs__row:not(.pairs__row--ready)")).toHaveLength(10);
    expect(core.calls.some((c) => c.cmd === "pairs_from_text")).toBe(true);
    const tab = app.findAll('[role="tab"]').find((t) => t.text().startsWith("En-têtes"));
    expect(tab?.get(".editor__badge").text()).toBe("10");
  });

  it("une ligne illisible est signalée et garde le texte", async () => {
    ({ app } = await openOrder());
    await click(app, '[role="tab"]', "En-têtes");
    await click(app, ".pairs__mode");
    const area = app.get<HTMLTextAreaElement>(".pairs__textarea");
    await area.setValue("Accept: */*\n# X-Debug: true\nCache-Control no-cache");
    await flushPromises();

    expect(app.get(".pairs__errors").text()).toBe(
      "Ligne 3 : « : » manquant entre le nom et la valeur.",
    );
    expect(area.attributes("aria-invalid")).toBe("true");
    expect(app.get(".pairs__gutter-line--error").text()).toBe("3");
    await click(app, ".pairs__mode");
    // Toujours en texte : rien n'est perdu.
    expect(app.find(".pairs__textarea").exists()).toBe(true);
    await area.setValue("Accept: */*\n# X-Debug: true\nCache-Control: no-cache");
    await flushPromises();
    await click(app, ".pairs__mode");
    const rows = app.findAll(".pairs__row:not(.pairs__row--ready)");
    expect(rows).toHaveLength(3);
    expect(rows[1]?.classes()).toContain("pairs__row--off");
  });

  it("les paramètres de requête s'éditent en texte sans toucher aux paramètres de chemin", async () => {
    let core;
    ({ app, core } = await openProject((c) => {
      c.workbench.requests.set(
        "lire.yml",
        newRequest("Lire", {
          url: "{{baseUrl}}/orders/:id",
          params: [
            { name: "id", value: "42", enabled: true, kind: "path", description: "" },
            { name: "page", value: "1", enabled: true, kind: "query", description: "Page" },
          ],
        }),
      );
    }));
    await click(app, '[role="treeitem"]', "Lire");
    await click(app, ".pairs__mode");
    const area = app.get<HTMLTextAreaElement>(".pairs__textarea");
    expect(area.element.value).toBe("page=1");
    await area.setValue("page=2\ntri=nom");
    await flushPromises();
    await click(app, ".pairs__mode");
    await new Promise((resolve) => setTimeout(resolve, 700));
    await flushPromises();

    const saved = core.calls.filter((c) => c.cmd === "request_save").at(-1);
    const params = (saved?.args.request as RequestDoc).params;
    expect(params.map((p) => [p.kind, p.name, p.value, p.description])).toEqual([
      ["path", "id", "42", ""],
      ["query", "page", "2", "Page"],
      ["query", "tri", "nom", ""],
    ]);
  });

  it("RA2 : « Copier en cURL » du menu ⋯ et Ctrl+Maj+C copient aussitôt la commande, et la montrent", async () => {
    const writeText = vi.fn(() => Promise.resolve());
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    let core;
    ({ app, core } = await openOrder());

    await click(app, ".editor__menu");
    const entry = app.findAll('[role="menuitem"]').find((i) => i.text().includes("cURL"));
    expect(entry?.text()).toBe("Copier en cURLCtrl+Maj+C");
    await entry?.trigger("click");
    await flushPromises();
    const box = app.get('.curl[role="dialog"]');
    expect(box.text()).toContain("variables de Local");
    expect(box.get(".curl__command").text()).toContain("curl -X POST");
    expect(writeText).toHaveBeenCalledTimes(1);
    expect(writeText).toHaveBeenCalledWith(expect.stringContaining("curl -X POST"));
    expect(app.get(".toast__message").text()).toBe("✓ Requête copiée en cURL.");
    await box.trigger("keydown", { key: "Escape" });
    await flushPromises();
    expect(app.find(".curl").exists()).toBe(false);
    // Échap rend le focus à ⋯.
    expect(document.activeElement).toBe(app.get(".editor__menu").element);

    await app
      .get(".editor__url")
      .trigger("keydown", { key: "C", code: "KeyC", ctrlKey: true, shiftKey: true });
    await flushPromises();
    expect(core.calls.filter((c) => c.cmd === "request_curl")).toHaveLength(2);
    expect(writeText).toHaveBeenCalledTimes(2);
    expect(app.find(".curl").exists()).toBe(true);
  });

  it("le jeton apparaît en variable du shell dans la commande", async () => {
    ({ app } = await openProject((core) => {
      core.workbench.requests.set(
        "moi.yml",
        newRequest("Moi", {
          url: "https://api.test/moi",
          auth: {
            type: "bearer",
            username: "",
            password: "",
            token: "{{token}}",
            name: "",
            value: "",
            location: "header",
            domain: "",
            other: "",
            oauth2: emptyOAuth2(),
          },
        }),
      );
    }));
    await click(app, '[role="treeitem"]', "Moi");
    await click(app, ".editor__menu");
    await click(app, '[role="menuitem"]', "Copier en cURL");
    expect(app.get(".curl__variable").text()).toBe("$TOKEN");
    expect(app.get(".curl__note").text()).toBe(
      "Le jeton est remplacé par $TOKEN : aucun secret ne quitte Arnod.",
    );
  });
});

describe("une commande cURL collée (2.1-a sexies)", () => {
  const CURL =
    "curl -X POST https://api.boutique.dev/orders -H 'Content-Type: application/json' -H 'Authorization: Bearer eyJhbGciOiJIUzI1NiJ9.x' -d '{\"customerId\":\"cus_31\"}' --compressed";

  it("est reconnue REST : méthode, adresse, en-têtes et corps repris, jeton retiré, option signalée", async () => {
    installFakeCore(firstRunSnapshot());
    app = await mountApp();
    await app.get(".try__input").setValue(CURL);
    await flushPromises();

    expect(app.get<HTMLInputElement>(".try__input").element.value).toBe(
      "https://api.boutique.dev/orders",
    );
    expect(app.get(".try__note").text()).toBe("Reconnu : une commande cURL.");
    // AM5 (2.1-a sexies) : « REST · requête », repris de la commande.
    expect(app.get(".nature-form__noun").text()).toBe("· requête");
    expect(app.get(".nature-form__title").text()).toBe(
      "repris de la commande, à vérifier avant l'envoi",
    );
    expect(app.get('[role="radio"][aria-checked="true"]').text()).toBe("POST");
    const areas = app.findAll<HTMLTextAreaElement>("textarea").map((t) => t.element.value);
    expect(areas).toContain("Content-Type: application/json\nAuthorization: Bearer {{token}}");
    expect(areas).toContain('{"customerId":"cus_31"}');
    expect(areas.join()).not.toContain("eyJ");
    const note = app.get(".try__import").text();
    expect(note).toContain("Repris de la commande : méthode, adresse, 2 en-têtes et le corps.");
    expect(note).toContain("variable locale {{token}}");
    expect(note).toContain("--compressed est ignorée");
  });

  it("l'envoi passe le jeton au cœur, à part des valeurs du formulaire", async () => {
    const core = installFakeCore(firstRunSnapshot());
    app = await mountApp();
    await app.get(".try__input").setValue(CURL);
    await flushPromises();
    await app.get(".try__form").trigger("submit");
    await flushPromises();

    const send = core.calls.find((c) => c.cmd === "trial_send");
    expect(send?.args.secrets).toEqual({ token: "eyJhbGciOiJIUzI1NiJ9.x" });
    expect(JSON.stringify(send?.args.values)).not.toContain("eyJ");
  });

  it("Échap oublie la commande et son jeton", async () => {
    installFakeCore(firstRunSnapshot());
    app = await mountApp();
    await app.get(".try__input").setValue(CURL);
    await flushPromises();
    await app.get(".try__input").trigger("keydown", { key: "Escape" });
    await flushPromises();
    expect(app.find(".try__import").exists()).toBe(false);
    expect(app.find(".nature-form").exists()).toBe(false);
  });
});
