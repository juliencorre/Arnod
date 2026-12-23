/**
 * Une valeur reçue devient une assertion, une variable ou ce qu'envoie une étape qui suit
 * (docs/plan-test-une-page.md, PT8 à PT10, R6, R7), sur le faux cœur. Le texte déposé dans un champ
 * est inséré par le navigateur : `land` fait ce qu'il fait, quand le champ accepte la valeur.
 */
import { clearMocks } from "@tauri-apps/api/mocks";
import { flushPromises } from "@vue/test-utils";
import { setActivePinia } from "pinia";
import { afterEach, describe, expect, it, vi } from "vitest";

import { OPEN_AFTER_MS } from "@/composables/useValueDrop";
import { takesValue } from "@/lib/flow";
import { bodyPathOf, bodySourceOf } from "@/lib/sent";
import { undoChange } from "@/lib/undoChange";
import { besideReference } from "@/lib/variables";
import { useFlowsStore } from "@/stores/flows";
import { useWorkbenchStore } from "@/stores/workbench";
import type { Flow, FlowStep } from "@/types/ipc";

import type { FakeCore } from "../fakeCore";
import { okOutcome } from "../fakeWorkbench";
import { BOUTIQUE_TESTS } from "../fixtures";
import type { AppWrapper } from "../mountApp";
import { click, drag, dragData, openProject, openResponseTab } from "../workbench/helpers";

let app: AppWrapper | undefined;
let core: FakeCore;

function page(): AppWrapper {
  if (!app) throw new Error("application non montée");
  return app;
}

afterEach(async () => {
  // Un enregistrement encore en attente partirait dans le cœur du test suivant.
  if (app) await useWorkbenchStore().saveAll();
  app?.unmount();
  app = undefined;
  clearMocks();
  document.body.innerHTML = "";
});

const TEST = "Clients";
const CREATE = "Clients/creer.yml";
const LIST = "Clients/lister.yml";
const URL = "{{baseUrl}}/clients";
const VALUE_TYPE = "application/x-arnod-value";

/** « Clients » : créer, puis lister, puis une étape de chaque nature qui compte ici. */
const FLOW: Flow = {
  onFailure: "stop",
  steps: [
    { id: "r:creer.yml", name: "", kind: "request", file: "creer.yml" },
    { id: "v", name: "Garder le client", kind: "variable", variable: "client", value: "" },
    {
      id: "c",
      name: "Client créé ?",
      kind: "condition",
      check: { target: "status", operator: "equals", value: 201 },
    },
    { id: "m", name: "Vérifier l'e-mail", kind: "manual", action: "", expected: "" },
    { id: "r:lister.yml", name: "", kind: "request", file: "lister.yml" },
  ],
};

/** Ouvre le test « Clients », envoie « Créer » et montre sa réponse. */
async function openTest(setup?: (core: FakeCore) => void): Promise<void> {
  ({ app, core } = await openProject((c) => {
    const body = '{"id":"cus_7","mon champ":"x","items":[{"sku":"A1"}]}';
    const outcome = okOutcome();
    outcome.response = {
      ...outcome.response,
      headers: [
        ["content-type", "application/json"],
        ["Location", "/clients/cus_7"],
        ["location", "/autre"],
      ],
      body,
      sizeBytes: body.length,
    };
    c.workbench.nextSend = outcome;
    c.workbench.flows.set(TEST, structuredClone(FLOW));
    setup?.(c);
  }));
  setActivePinia(app.vm.$.appContext.config.globalProperties.$pinia);
  await click(app, '[role="treeitem"]', "Créer");
  await page().get(".editor__line").trigger("submit");
  await flushPromises();
}

const value = (path = "$.id") => page().get(`.code [data-path="${path}"]`).element;
const row = (id: string) => page().get(`.step__row[data-step="${id}"]`).element;
const address = () => page().get<HTMLInputElement>(".test__detail .editor__url").element;
const toast = () => page().get(".toast").text();
const marks = () => page().findAll("[data-drop], .step--aimed, .result__tab--aimed").length;
const request = (path: string) => core.workbench.requests.get(path);
const variables = () => request(CREATE)?.extractions.map(({ name, source }) => ({ name, source }));

/** Saisit une valeur ; rend ce que porte le glisser. */
async function grab(element = value()): Promise<ReturnType<typeof dragData>> {
  const data = dragData();
  await drag(element, "dragstart", data);
  return data;
}

/** Le pointeur reste sur `element` jusqu'à ce qu'il s'ouvre. */
async function linger(element: Element, data: ReturnType<typeof dragData>): Promise<void> {
  await drag(element, "dragover", data);
  await new Promise((resolve) => setTimeout(resolve, OPEN_AFTER_MS + 30));
  await flushPromises();
}

/** Lâche la valeur sur un champ : accepté, le navigateur y insère son texte et le sélectionne. */
async function land(
  field: HTMLInputElement | HTMLTextAreaElement,
  data: ReturnType<typeof dragData>,
  at = field.value.length,
) {
  const refused = await drag(field, "dragover", data);
  if (refused) throw new Error("champ refusé");
  const event = new Event("drop", { bubbles: true, cancelable: true });
  Object.assign(event, { dataTransfer: data });
  field.dispatchEvent(event);
  if (!event.defaultPrevented) {
    const text = data.getData("text/plain");
    field.value = field.value.slice(0, at) + text + field.value.slice(at);
    field.setSelectionRange(at, at + text.length);
    field.dispatchEvent(new Event("input", { bubbles: true }));
  }
  await release();
}

/** Fin du glisser, hors de toute cible si rien n'a été lâché. */
async function release(): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve));
  window.dispatchEvent(new MouseEvent("mousemove", { buttons: 0 }));
  await flushPromises();
}

async function undo(): Promise<void> {
  await click(page(), ".toast button", "Annuler");
}

/** Presse-papiers du navigateur ; `works` à `false`, il refuse la copie. */
function clipboard(works = true) {
  const writeText = vi.fn<(text: string) => Promise<void>>(() =>
    works ? Promise.resolve() : Promise.reject(new Error("refusé")),
  );
  Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
  return writeText;
}

describe("une valeur glissée vers une étape qui suit (PT8)", () => {
  it("ouvre l'étape survolée, s'insère là où elle est lâchée et crée la variable ; « Annuler » défait les deux", async () => {
    await openTest();
    const data = await grab();
    expect(data.getData("text/plain")).toBe("{{id}}");
    expect(data.effectAllowed).toBe("copy");

    // L'étape survolée se marque, puis s'ouvre ; le champ visé se marque à son tour.
    expect(await drag(row("r:lister.yml"), "dragover", data)).toBe(true);
    expect(data.dropEffect).toBe("copy");
    expect(page().get(".step--aimed").text()).toContain("Lister");
    expect(address().value).not.toBe(URL);
    await linger(row("r:lister.yml"), data);
    expect(address().value).toBe(URL);
    expect(await drag(address(), "dragover", data)).toBe(false);
    expect(page().get("[data-drop]").element).toBe(address());

    await land(address(), data);
    expect(marks()).toBe(0);
    expect(address().value).toBe(`${URL}{{id}}`);
    expect(toast()).toContain("Variable « id » créée et insérée dans « Lister ».");
    // La requête qui a reçu la valeur est écrite aussitôt : les étapes suivantes la connaissent.
    expect(variables()).toEqual([{ name: "id", source: "body.id" }]);
    expect(address().hasAttribute("data-unknown-variables")).toBe(false);

    await undo();
    expect(address().value).toBe(URL);
    await click(page(), ".step__row", "Créer");
    expect(page().findAll(".tok__extracted")).toHaveLength(0);
  });

  it("reprend la variable qui la lit déjà ; « Annuler » ne retire que le texte (R7)", async () => {
    await openTest((c) => {
      const saved = c.workbench.requests.get(CREATE);
      saved?.extractions.push({
        name: "client.id",
        source: "body.id",
        enabled: true,
        scope: "runtime",
      });
    });
    const data = await grab();
    expect(data.getData("text/plain")).toBe("{{client.id}}");
    await linger(row("r:lister.yml"), data);
    await land(address(), data);
    expect(toast()).toContain("Variable « client.id » insérée dans « Lister ».");
    await undo();
    expect(address().value).toBe(URL);
    expect(variables()).toEqual([{ name: "client.id", source: "body.id" }]);
  });

  it("modifié depuis, le champ garde la variable : « Annuler » le dit", async () => {
    await openTest();
    const data = await grab();
    await linger(row("r:lister.yml"), data);
    await land(address(), data);
    await page().get(".test__detail .editor__url").setValue(`${URL}/{{id}}`);
    await undo();
    expect(toast()).toContain("« Lister » a changé depuis : la variable « id » y reste.");
    expect(address().value).toBe(`${URL}/{{id}}`);
    expect(variables()).toEqual([{ name: "id", source: "body.id" }]);
  });

  it("lâchée au milieu d'une variable déjà écrite, elle se range à côté sans la couper", async () => {
    await openTest();
    const data = await grab();
    await linger(row("r:lister.yml"), data);
    const kept = `${URL}/{{client.id}}?v=2`;
    await page().get(".test__detail .editor__url").setValue(kept);
    await land(address(), data, `${URL}/{{client.`.length);
    expect(address().value).toBe(`${URL}/{{client.id}}{{id}}?v=2`);
    expect(address().selectionStart).toBe(`${URL}/{{client.id}}{{id}}`.length);
    await undo();
    expect(address().value).toBe(kept);
  });

  it("un onglet de la requête s'ouvre aussi au survol, et sa ligne prête reçoit la valeur", async () => {
    await openTest();
    const data = await grab();
    await linger(row("r:lister.yml"), data);
    const headers = page()
      .findAll(".editor__tab")
      .find((t) => t.text().startsWith("En-têtes"));
    await linger(headers?.element ?? document.body, data);
    expect(headers?.attributes("aria-selected")).toBe("true");
    const field = page().get<HTMLInputElement>('.test__detail input[placeholder="Valeur"]').element;
    await land(field, data);
    await vi.waitFor(() => {
      expect(request(LIST)?.headers.map((h) => h.value)).toEqual(["{{id}}"]);
    });
    await undo();
    await vi.waitFor(() => {
      expect(request(LIST)?.headers).toEqual([]);
    });
  });

  it("une étape qui n'est pas une requête la reçoit dans son champ", async () => {
    await openTest();
    const data = await grab();
    await linger(row("v"), data);
    const field = page().get<HTMLInputElement>(".def__mono[data-variables]").element;
    await land(field, data);
    expect(useFlowsStore().draft(BOUTIQUE_TESTS, TEST)?.steps[1]).toMatchObject({
      value: "{{id}}",
    });
    expect(toast()).toContain("dans « Garder le client »");
    await undo();
    expect(useFlowsStore().draft(BOUTIQUE_TESTS, TEST)?.steps[1]).toMatchObject({ value: "" });
  });

  it("déjà jouée, une étape s'ouvre sur sa définition, puis reprend son onglet", async () => {
    await openTest((c) => {
      const steps: FlowStep[] = [
        ...FLOW.steps.slice(0, 1),
        { id: "b", name: "Facturer", kind: "nature", nature: "batch", subject: "", values: {} },
      ];
      c.steps.pins[BOUTIQUE_TESTS] = { batch: "1.0.0" };
      c.workbench.flows.set(TEST, { onFailure: "stop", steps });
      c.workbench.flowRuns.set(TEST, {
        end: { passed: true, reason: null, failedStep: null },
        items: {},
      });
    });
    await click(page(), ".test__bar button", "Exécuter");
    const shown = () => page().get('.panel__tab[aria-selected="true"]').text();
    await click(page(), ".step__row", "Facturer");
    expect(shown()).toBe("Résultat");
    await click(page(), ".step__row", "Créer");

    const data = await grab();
    await linger(row("b"), data);
    expect(shown()).toBe("Définition");
    expect(await drag(page().get(".def__code").element, "dragover", data)).toBe(false);
    await release();
    expect(page().get(".step--shown").text()).toContain("Créer");
    await click(page(), ".step__row", "Facturer");
    expect(shown()).toBe("Résultat");
  });

  it("refusée par sa propre étape, une étape d'avant ou une étape sans variable (R6)", async () => {
    await openTest();
    const data = await grab();
    for (const target of [address(), row("r:creer.yml"), row("c")]) {
      expect(await drag(target, "dragover", data)).toBe(true);
      expect(data.dropEffect).toBe("none");
      expect(marks()).toBe(0);
    }
    // « Lister » est la dernière : aucune étape ne la suit.
    await release();
    core.workbench.nextSend = okOutcome();
    await click(page(), ".step__row", "Lister");
    await page().get(".editor__line").trigger("submit");
    await flushPromises();
    const later = await grab(value("$.name"));
    for (const id of ["r:creer.yml", "v", "r:lister.yml"])
      expect(await drag(row(id), "dragover", later)).toBe(true);
    expect(later.dropEffect).toBe("none");
  });

  it("lâchée ailleurs, la page revient à l'étape de la valeur", async () => {
    await openTest();
    const data = await grab();
    await linger(row("r:lister.yml"), data);
    expect(address().value).toBe(URL);
    await release();
    expect(page().get(".step--shown").text()).toContain("Créer");
    expect(variables()).toEqual([]);
  });

  it("venue d'une autre fenêtre, elle est refusée partout", async () => {
    await openTest();
    const data = dragData();
    data.setData(VALUE_TYPE, "id");
    data.setData("text/plain", "{{id}}");
    await click(page(), ".step__row", "Lister");
    expect(await drag(address(), "dragover", data)).toBe(true);
    expect(data.dropEffect).toBe("none");
  });

  it("dans le schéma, un nœud la reçoit comme une ligne", async () => {
    clipboard();
    await openTest();
    useFlowsStore().setMode(BOUTIQUE_TESTS, TEST, "diagram");
    await flushPromises();
    const data = await grab();
    const node = page().get('.node[data-step="r:lister.yml"]').element;
    expect(await drag(node, "dragover", data)).toBe(true);
    expect(node.classList.contains("node--aimed")).toBe(true);
    await drag(node, "drop", data);
    await release();
    expect(address().value).toBe(URL);
    expect(toast()).toContain("{{id}} copiée : collez-la dans « Lister ».");
  });
});

describe("une valeur glissée sur un onglet de sa réponse (PT9)", () => {
  const tab = (label: string) =>
    page()
      .findAll(".result__tab")
      .find((t) => t.text().startsWith(label))?.element;

  it("« Assertions » en fait une égalité, « Variables » une variable ; « Annuler » défait", async () => {
    await openTest();
    let data = await grab();
    expect(await drag(tab("Assertions"), "dragover", data)).toBe(true);
    expect(tab("Assertions")?.classList.contains("result__tab--aimed")).toBe(true);
    await drag(tab("Assertions"), "drop", data);
    await release();
    expect(marks()).toBe(0);
    expect(toast()).toContain("Assertion ajoutée sur body.id.");
    // La réponse reste sous les yeux (R6 de la requête allégée).
    expect(tab("Réponse")?.getAttribute("aria-selected")).toBe("true");
    await undo();
    await openResponseTab(page(), "Assertions");
    expect(
      page()
        .findAll<HTMLInputElement>(".assertion__target")
        .map((t) => t.element.value),
    ).not.toContain("body.id");

    await openResponseTab(page(), "Réponse");
    data = await grab(value("$.items[0].sku"));
    await drag(tab("Variables"), "dragover", data);
    await drag(tab("Variables"), "drop", data);
    await release();
    expect(toast()).toContain("Variable « sku » extraite de body.items[0].sku.");
    expect(page().get(".tok__extracted").text()).toBe("→ sku");
    await undo();
    expect(page().findAll(".tok__extracted")).toHaveLength(0);
  });

  it("les autres onglets, et ceux d'une autre requête, la refusent", async () => {
    await openTest();
    const data = await grab();
    expect(await drag(tab("Réponse"), "dragover", data)).toBe(true);
    expect(data.dropEffect).toBe("none");
    await linger(row("r:lister.yml"), data);
    await drag(tab("Assertions"), "dragover", data);
    expect(data.dropEffect).toBe("none");
    expect(marks()).toBe(0);
  });
});

describe("une valeur cliquée (PT10)", () => {
  const idValue = () => page().get('.code [data-path="$.id"]');

  async function menu(on: { trigger: (name: string) => Promise<void> } = idValue()) {
    await on.trigger("click");
    await flushPromises();
  }

  it("« Utiliser dans » crée la variable, ouvre l'étape, met le curseur dans son adresse et copie", async () => {
    const copied = clipboard();
    await openTest();
    await menu();
    const uses = page()
      .findAll(".value-menu__steps button")
      .map((b) => b.text().replace(/\s+/g, " "));
    expect(uses).toEqual(["2 Garder le client", "4 Vérifier l'e-mail", "5 Lister"]);
    await page().get(".value-menu__name").setValue("client.id");
    await click(page(), ".value-menu__steps button", "Lister");
    await flushPromises();
    expect(copied).toHaveBeenCalledWith("{{client.id}}");
    expect(address().value).toBe(URL);
    expect(document.activeElement).toBe(address());
    expect(toast()).toContain("{{client.id}} copiée : collez-la dans « Lister ».");
    expect(variables()).toEqual([{ name: "client.id", source: "body.id" }]);
    await undo();
    await vi.waitFor(() => {
      expect(variables()).toEqual([]);
    });
  });

  it("sur une étape d'une autre nature, le curseur va dans son premier champ à variables", async () => {
    clipboard();
    await openTest();
    await menu();
    await click(page(), ".value-menu__steps button", "Vérifier l'e-mail");
    await flushPromises();
    expect(document.activeElement).toBe(page().get(".def__text[data-variables]").element);
  });

  it("copie impossible : la variable est créée, la notification donne le texte à écrire", async () => {
    clipboard(false);
    await openTest();
    await menu();
    await click(page(), ".value-menu__steps button", "Lister");
    await flushPromises();
    expect(toast()).toContain("Copie impossible : écrivez {{id}} dans « Lister ».");
    expect(variables()).toEqual([{ name: "id", source: "body.id" }]);
  });

  it("déjà lue par une variable, elle ne se range pas deux fois", async () => {
    await openTest();
    for (const name of ["client", "autre"]) {
      await menu();
      await page().get(".value-menu__name").setValue(name);
      await page().get(".value-menu form").trigger("submit");
      await flushPromises();
    }
    expect(toast()).toContain("La variable « client » lit déjà body.id.");
    expect(page().findAll(".tok__extracted")).toHaveLength(1);
  });

  it("un en-tête se clique et se glisse comme une valeur du corps ; seul le premier de ce nom compte", async () => {
    await openTest();
    await click(page(), ".received__bar button, .received__bar label", "En-têtes");
    const headers = page().findAll(".received__value");
    expect(headers.map((h) => h.text())).toEqual(["application/json", "/clients/cus_7"]);
    const [, location] = headers;
    if (!location) throw new Error("en-tête attendu");
    expect((await grab(location.element)).getData("text/plain")).toBe("{{Location}}");
    await release();
    await menu(location);
    expect(page().get(".value-menu__item").text().replace(/\s+/g, " ")).toBe(
      "+ Assertion égal à « /clients/cus_7 »",
    );
    await page().get(".value-menu").trigger("keydown", { key: "Escape" });
    expect(document.activeElement).toBe(location.element);
    await menu(location);
    await page().get(".value-menu__item").trigger("click");
    await vi.waitFor(() => {
      expect(request(CREATE)?.assertions.at(-1)).toMatchObject({
        target: "headers.Location",
        operator: "equals",
        value: "/clients/cus_7",
      });
    });
  });

  it("hors d'un test, elle ne propose que l'assertion et la variable", async () => {
    await openTest();
    core.workbench.nextSend = okOutcome();
    await click(page(), '[role="treeitem"]', "Santé");
    await page().get(".editor__line").trigger("submit");
    await flushPromises();
    await menu(page().get('.code [data-path="$.name"]'));
    expect(page().find(".value-menu__item").exists()).toBe(true);
    expect(page().find(".value-menu__steps").exists()).toBe(false);
  });

  it("un nom hors de la notation pointée ne donne ni assertion ni variable, et ne se glisse pas", async () => {
    await openTest();
    const odd = page().get(".code [data-path=\"$['mon champ']\"]");
    expect(odd.attributes("draggable")).toBeUndefined();
    await menu(odd);
    expect(page().get<HTMLButtonElement>(".value-menu__item").element.disabled).toBe(true);
    expect(page().find(".value-menu__steps").exists()).toBe(false);
  });
});

describe("règles d'une valeur (purs)", () => {
  it("bodySourceOf : l'inverse de bodyPathOf, en notation pointée seulement", () => {
    expect(bodySourceOf("$.items[0].sku")).toBe("body.items[0].sku");
    expect(bodyPathOf(bodySourceOf("$.items[0].sku") ?? "")).toBe("$.items[0].sku");
    expect(bodySourceOf("$")).toBe("body");
    expect(bodySourceOf("$['mon champ']")).toBeNull();
  });

  it("takesValue : une étape où le cœur remplace les variables", () => {
    const step = { id: "s", name: "" };
    const check = { target: "status", operator: "equals", value: 200 } as const;
    const taking: FlowStep[] = [
      { ...step, kind: "request", file: "a.yml" },
      { ...step, kind: "variable", variable: "a", value: "" },
      { ...step, kind: "manual", action: "", expected: "" },
      { ...step, kind: "nature", nature: "sql", subject: "", values: {} },
      { ...step, kind: "ui", headless: true, actions: [] },
    ];
    const others: FlowStep[] = [
      { ...step, kind: "condition", check },
      { ...step, kind: "script", code: "" },
      { ...step, kind: "test", test: "" },
      { ...step, kind: "template", template: "", values: {} },
    ];
    expect(taking.every(takesValue)).toBe(true);
    expect(others.some(takesValue)).toBe(false);
  });

  it("besideReference : une place hors d'une variable ne bouge pas, dedans elle va au bord", () => {
    const text = "{{baseUrl}}/c/{{client.id}}?v=2";
    const start = text.indexOf("{{client");
    const end = start + "{{client.id}}".length;
    expect(besideReference(text, start - 1)).toBe(start - 1);
    expect(besideReference(text, start)).toBe(start);
    expect(besideReference(text, start + 1)).toBe(start);
    expect(besideReference(text, end - 1)).toBe(end);
    expect(besideReference(text, end)).toBe(end);
    expect(besideReference(text, 5)).toBe(0);
    expect(besideReference(text, text.length)).toBe(text.length);
    expect(besideReference("sans variable {{", 15)).toBe(15);
  });

  it("undoChange : remet ce que l'action a changé, garde le reste", () => {
    const before = { url: "/a", headers: [{ name: "x", value: "" }], name: "Lire" };
    const after = { url: "/a{{id}}", headers: [{ name: "x", value: "" }], name: "Lire" };
    const now = { url: "/a{{id}}", headers: [{ name: "x", value: "1" }], name: "Relire" };
    expect(undoChange(now, before, after)).toBe(true);
    expect(now).toEqual({ url: "/a", headers: [{ name: "x", value: "1" }], name: "Relire" });
    // Déjà remis : rien à faire.
    expect(undoChange(now, before, after)).toBe(true);
  });

  it("undoChange : une liste allongée reprend la sienne ; ajouté, un champ s'en va", () => {
    const now: Record<string, unknown> = { params: [{ name: "q", value: "{{id}}" }], note: "n" };
    expect(undoChange(now, { params: [] }, structuredClone(now))).toBe(true);
    expect(now).toEqual({ params: [] });
  });

  it("undoChange : modifiée depuis, la valeur reste et rien n'est remis", () => {
    const now = { url: "/a/{{id}}", body: "{{id}}" };
    expect(undoChange(now, { url: "/a", body: "" }, { url: "/a{{id}}", body: "{{id}}" })).toBe(
      false,
    );
    expect(now).toEqual({ url: "/a/{{id}}", body: "{{id}}" });
    expect(undoChange(undefined, { url: "" }, { url: "a" })).toBe(false);
  });
});
