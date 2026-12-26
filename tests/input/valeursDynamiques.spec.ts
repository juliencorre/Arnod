import { clearMocks } from "@tauri-apps/api/mocks";
import { flushPromises } from "@vue/test-utils";
import { afterEach, describe, expect, it, vi } from "vitest";

import {
  dynamicQuery,
  filterDynamic,
  filterVariables,
  insertDynamic,
  variableQuery,
} from "@/lib/dynamicValues";
import type { KnownVariable } from "@/types/ipc";

import { FAKE_DYNAMIC_VALUES } from "../fakeInput";
import { newRequest } from "../fakeWorkbench";
import type { AppWrapper } from "../mountApp";
import { click, openProject } from "../workbench/helpers";

/** Liste des valeurs dynamiques proposée à la frappe de `{{$` (écran 5.1-h). */
let app: AppWrapper | undefined;

afterEach(() => {
  app?.unmount();
  app = undefined;
  clearMocks();
  vi.unstubAllGlobals();
  document.body.innerHTML = "";
});

const ORDER = newRequest("Créer une commande", {
  method: "POST",
  url: "{{baseUrl}}/orders",
  body: {
    kind: "json",
    variants: [{ title: "", content: "", form: [], parts: [], file: "", contentType: "" }],
    selected: 0,
    other: "",
  },
});

async function openOrder(): Promise<AppWrapper> {
  const opened = await openProject((core) => {
    core.workbench.requests.set("commandes.yml", structuredClone(ORDER));
  });
  await click(opened.app, '[role="treeitem"]', "Créer une commande");
  await flushPromises();
  return opened.app;
}

/** Tape `text` dans le champ (curseur à la fin) et laisse la liste se lire. */
async function typeIn(wrapper: AppWrapper, selector: string, text: string): Promise<void> {
  if (!wrapper.find(selector).exists()) await click(wrapper, ".editor__tab", "Corps");
  const field = wrapper.get<HTMLInputElement | HTMLTextAreaElement>(selector);
  field.element.value = text;
  field.element.setSelectionRange(text.length, text.length);
  await field.trigger("input");
  await flushPromises();
}

/** Laisse le cœur lire les variables connues (`request_input`, 250 ms après une frappe). */
async function readInput(): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, 300));
  await flushPromises();
}

function options(wrapper: AppWrapper): string[] {
  return wrapper.findAll('[role="option"] .dynamic-values__name').map((o) => o.text());
}

describe("saisie d'une valeur dynamique (pur)", () => {
  it("repère la saisie {{$… qui finit au curseur", () => {
    expect([
      dynamicQuery('{"a": "{{$', 10),
      dynamicQuery("x {{$rand", 9),
      dynamicQuery("{{$date:+3", 10),
      dynamicQuery("{{baseUrl", 9),
      dynamicQuery("{{$guid}} ", 10),
      dynamicQuery("{{$a b", 6),
    ]).toEqual([
      { start: 7, query: "" },
      { start: 2, query: "rand" },
      { start: 0, query: "date:+3" },
      null,
      null,
      null,
    ]);
  });

  it("filtre par début du nom, puis par nom ou description qui contient le texte", () => {
    expect(filterDynamic(FAKE_DYNAMIC_VALUES, "rand").map((v) => v.name)).toEqual([
      "$randomUUID",
      "$randomInt",
      "$randomEmail",
      "$randomFirstName",
      "$randomLastName",
    ]);
  });

  it("insère {{$nom}} à la place de la saisie, sans doubler un }} déjà écrit", () => {
    expect([
      insertDynamic('{"a": "{{$ra"}', { start: 7, query: "ra" }, 12, "$randomInt"),
      insertDynamic("{{$ra}}/x", { start: 0, query: "ra" }, 5, "$randomUUID"),
      insertDynamic("{{$raXY}}", { start: 0, query: "ra" }, 5, "$randomInt"),
    ]).toEqual([
      { text: '{"a": "{{$randomInt}}"}', caret: 21 },
      { text: "{{$randomUUID}}/x", caret: 15 },
      { text: "{{$randomInt}}", caret: 14 },
    ]);
  });
});

describe("variables connues à la frappe de {{ (5.1-h, X12)", () => {
  it("repère la saisie {{nom qui finit au curseur, sans {{$", () => {
    expect([
      variableQuery("{{baseU", 7),
      variableQuery('{"id": "{{order.id', 18),
      variableQuery("{{", 2),
      variableQuery("{{base url", 10),
      variableQuery("{{baseUrl}} ", 12),
    ]).toEqual([
      { start: 0, query: "baseU" },
      { start: 8, query: "order.id" },
      { start: 0, query: "" },
      null,
      null,
    ]);
  });

  it("filtre par début du nom, puis par nom ou source qui contient le texte", () => {
    const list: KnownVariable[] = [
      { name: "baseUrl", source: "Recette", value: "https://r", secret: false },
      { name: "client.id", source: "extraite avant", value: "cus_31", secret: false },
      { name: "token", source: "locale", value: null, secret: true },
    ];
    expect(filterVariables(list, "id").map((v) => v.name)).toEqual(["client.id"]);
    expect(filterVariables(list, "loc").map((v) => v.name)).toEqual(["token"]);
    expect(filterVariables(list, "").map((v) => v.name)).toEqual(["baseUrl", "client.id", "token"]);
  });

  it("insère {{nom}} d'une variable, sans doubler un }} ni garder la fin d'un nom pointé", () => {
    expect(insertDynamic("{{cli.x}}/a", { start: 0, query: "cli" }, 5, "client.id")).toEqual({
      text: "{{client.id}}/a",
      caret: 13,
    });
  });

  it("{{ propose les variables connues, avec leur source, puis les valeurs dynamiques", async () => {
    app = await openOrder();
    await readInput();
    await typeIn(app, ".body__content", '{"ref": "{{');
    const groups = app.findAll(".dynamic-values__title").map((t) => t.text());
    expect(groups).toEqual(["Variables", "Valeurs dynamiques"]);
    const first = app.get('[role="option"]');
    expect([
      first.get(".dynamic-values__name").text(),
      first.get(".dynamic-values__desc").text(),
    ]).toEqual(["baseUrl", "Local"]);
    expect(app.find('[role="group"][aria-label="Variables"]').exists()).toBe(true);
    // Entrée insère la variable choisie.
    const field = app.get(".body__content");
    await field.trigger("keydown", { key: "Enter" });
    await flushPromises();
    expect((field.element as HTMLTextAreaElement).value).toBe('{"ref": "{{baseUrl}}');
    expect(app.find(".dynamic-values").exists()).toBe(false);
  });

  it("une variable locale garde sa valeur masquée ; le texte tapé filtre", async () => {
    const opened = await openProject((core) => {
      core.workbench.requests.set("commandes.yml", structuredClone(ORDER));
      core.workbench.envs[0]?.locals.push("token");
    });
    app = opened.app;
    await click(app, '[role="treeitem"]', "Créer une commande");
    await readInput();
    await typeIn(app, ".editor__url", "{{to");
    const option = app.get('[role="option"]');
    expect(option.get(".dynamic-values__name").text()).toBe("token");
    expect(option.get(".dynamic-values__desc").text()).toBe("locale");
    expect(option.get(".dynamic-values__example").text()).toBe("••••••••");
    expect(app.findAll(".dynamic-values__title").map((t) => t.text())).toEqual(["Variables"]);
  });
});

describe("liste des valeurs dynamiques (5.1-h)", () => {
  it("s'ouvre à la frappe de {{$ dans le corps, avec description et exemple", async () => {
    app = await openOrder();
    await typeIn(app, ".body__content", '{"ref": "{{$');
    const first = app.get('[role="option"]');
    expect({
      title: app.get(".dynamic-values__title").text(),
      count: app.findAll('[role="option"]').length,
      first: [
        first.get(".dynamic-values__name").text(),
        first.get(".dynamic-values__desc").text(),
        first.get(".dynamic-values__example").text(),
      ],
      selected: first.attributes("aria-selected"),
      // Le champ, qui garde le curseur, mène à la ligne choisie.
      active: app.get(".body__content").attributes("aria-activedescendant") === first.element.id,
    }).toEqual({
      title: "Valeurs dynamiques",
      count: FAKE_DYNAMIC_VALUES.length,
      first: ["$isoTimestamp", "Date et heure, ISO 8601", "2026-11-12T15:02:11Z"],
      selected: "true",
      active: true,
    });
  });

  it("se filtre à la frappe ; ↓ puis Entrée insère la valeur choisie", async () => {
    app = await openOrder();
    const url = ".editor__url";
    await typeIn(app, url, "{{baseUrl}}/orders/{{$rand");
    const field = app.get(url);
    await field.trigger("keydown", { key: "ArrowDown" });
    await field.trigger("keydown", { key: "Enter" });
    await flushPromises();
    expect({
      value: (field.element as HTMLInputElement).value,
      open: app.find(".dynamic-values").exists(),
    }).toEqual({ value: "{{baseUrl}}/orders/{{$randomInt}}", open: false });
  });

  it("Échap ferme la liste sans rien insérer ; un nom qui ne répond à rien ne l'ouvre pas", async () => {
    app = await openOrder();
    await typeIn(app, ".body__content", "{{$ra");
    const shown = options(app).length;
    await app.get(".body__content").trigger("keydown", { key: "Escape" });
    await typeIn(app, ".body__content", "{{inconnue");
    expect({
      shown,
      open: app.find(".dynamic-values").exists(),
      value: app.get<HTMLTextAreaElement>(".body__content").element.value,
    }).toEqual({ shown: 5, open: false, value: "{{inconnue" });
  });

  it("un clic sur une valeur l'insère", async () => {
    app = await openOrder();
    await typeIn(app, ".body__content", "{{$da");
    const option = app.findAll('[role="option"]').find((o) => o.text().includes("$date:+3d"));
    await option?.trigger("click");
    await flushPromises();
    expect(app.get<HTMLTextAreaElement>(".body__content").element.value).toBe("{{$date:+3d}}");
  });
});
