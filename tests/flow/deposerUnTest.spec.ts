/**
 * Un test ou un template déposé dans la page d'un test (docs/plan-glisser-partout.md, GP5) : l'étape
 * qui le joue s'insère à la place montrée, déjà réglée sur lui, dans la liste, dans le schéma ou dans
 * un test encore vide, sur le faux cœur.
 */
import { clearMocks } from "@tauri-apps/api/mocks";
import { flushPromises } from "@vue/test-utils";
import { afterEach, describe, expect, it } from "vitest";

import type { Flow } from "@/types/ipc";

import type { FakeCore } from "../fakeCore";
import { newRequest } from "../fakeWorkbench";
import { AUTH_SSO, BOUTIQUE_TESTS } from "../fixtures";
import type { AppWrapper } from "../mountApp";
import { click, drag, dragData, openProject, stepTitle } from "../workbench/helpers";

type Data = ReturnType<typeof dragData>;

let app: AppWrapper | undefined;
let core: FakeCore;

function page(): AppWrapper {
  if (!app) throw new Error("application non montée");
  return app;
}

afterEach(() => {
  app?.unmount();
  app = undefined;
  clearMocks();
  document.body.innerHTML = "";
});

const PAY = "commandes/Payer";

/** Le test « Clients » ouvert ; à côté, le test « Payer », rangé dans « commandes ». */
async function openTest(setup?: (core: FakeCore) => void): Promise<void> {
  ({ app, core } = await openProject((c) => {
    c.workbench.folders.add("commandes").add(PAY);
    c.workbench.requests.set(`${PAY}/payer.yml`, newRequest("Payer la commande"));
    c.workbench.templates.push({
      path: "templates/Paiement",
      name: "Paiement",
      kind: "test",
      category: "",
      params: 0,
      folders: 0,
      tests: 1,
      assertions: 0,
      parameters: [],
      content: [],
      uses: [],
    });
    setup?.(c);
  }));
  await click(app, '[role="treeitem"]', "Clients");
  // happy-dom ne mesure rien : chaque étape fait 40 px, l'une sous l'autre.
  page()
    .findAll(".step")
    .forEach((step, i) => {
      step.element.getBoundingClientRect = () => new DOMRect(0, i * 40, 400, 40);
    });
}

/** Saisit la ligne `path` du référentiel de tests. */
async function grab(path: string): Promise<Data> {
  const data = dragData();
  await drag(page().get(`[role="treeitem"][data-path="${path}"]`).element, "dragstart", data);
  return data;
}

/** Saisit le template « Paiement », dans sa section dépliée. */
async function grabTemplate(): Promise<Data> {
  if (!page().find(".templates__row").exists())
    await click(page(), ".templates .section__toggle, .templates [aria-expanded]");
  const data = dragData();
  await drag(page().get(".templates__row").element, "dragstart", data);
  return data;
}

const list = () => page().get(".test__steps").element;
const toast = () => page().findAll(".toast").at(-1);
const names = () =>
  page()
    .findAll(".step__name")
    .map((name) => name.text());
const steps = () => core.workbench.flows.get("Clients")?.steps ?? [];
const asked = () => core.calls.filter((c) => c.cmd === "flow_add_call").map((c) => c.args);
const removed = () => core.calls.filter((c) => c.cmd === "flow_remove_step").length;

/** Survole `target`, puis y dépose ; rend ce que montre le pointeur. */
async function drop(target: Element | undefined, data: Data, clientY = 45): Promise<string> {
  data.dropEffect = "none";
  await drag(target, "dragover", data, { clientY });
  const shown = data.dropEffect;
  await drag(target, "drop", data, { clientY });
  return shown;
}

async function pressUndo(): Promise<void> {
  document.activeElement?.dispatchEvent(
    Object.assign(new KeyboardEvent("keydown", { bubbles: true, ctrlKey: true }), { code: "KeyZ" }),
  );
  await flushPromises();
}

describe("dans la liste des étapes", () => {
  it("un test devient l'étape qui le joue, à la place montrée ; il reste où il est (R1)", async () => {
    await openTest();
    const data = await grab(PAY);
    await drag(list(), "dragover", data, { clientY: 45 });
    const place = page().get(".step--drop-before .step__name").text();
    const shown = await drop(list(), data);
    expect({ place, shown, asked: asked(), names: names() }).toEqual({
      place: "Lister",
      shown: "copy",
      asked: [
        {
          project: BOUTIQUE_TESTS,
          path: "Clients",
          target: PAY,
          placement: { kind: "link", after: "r:creer.yml", otherwise: false },
        },
      ],
      names: ["Créer", "Payer", "Lister"],
    });
    expect(steps()[1]).toMatchObject({ kind: "test", test: PAY });
    expect(core.workbench.requests.has(`${PAY}/payer.yml`)).toBe(true);
    // Elle est choisie, prend le focus, et sa définition montre déjà le test qu'elle joue.
    expect(stepTitle(document.activeElement)).toBe("Étape 2 : Payer");
    expect(page().get<HTMLSelectElement>(".test__detail select").element.value).toBe(PAY);
  });

  it("un template devient une étape « Template », avant la première étape", async () => {
    await openTest();
    const shown = await drop(list(), await grabTemplate(), 5);
    expect({ shown, names: names(), placement: asked()[0]?.placement }).toEqual({
      shown: "copy",
      names: ["Paiement", "Créer", "Lister"],
      placement: { kind: "start" },
    });
    expect(steps()[0]).toMatchObject({ kind: "template", template: "templates/Paiement" });
  });

  it("« Annuler » retire l'étape", async () => {
    await openTest();
    await drop(list(), await grab(PAY));
    expect(toast()?.text()).toContain("« Payer » ajouté à « Clients ».");
    await click(page(), ".toast button", "Annuler");
    expect({ names: names(), removed: removed() }).toEqual({
      names: ["Créer", "Lister"],
      removed: 1,
    });
  });

  it("Ctrl+Z la retire aussi ; « Annuler » n'a alors plus rien à faire", async () => {
    await openTest();
    await drop(list(), await grab(PAY));
    await pressUndo();
    const undone = names();
    await click(page(), ".toast button", "Annuler");
    expect({ undone, removed: removed(), error: page().find(".toast--error").exists() }).toEqual({
      undone: ["Créer", "Lister"],
      removed: 1,
      error: false,
    });
  });

  it("une modification en attente du schéma est enregistrée avant, et gardée", async () => {
    await openTest();
    const data = await grab(PAY);
    await click(page(), '[aria-label="Actions du test Clients"][aria-haspopup="menu"]');
    await click(page(), '[role="menuitem"]', "Si une étape échoue");
    await click(page(), '.menu__list--sub [role="menuitemradio"]', "Continuer");
    await drop(list(), data);
    expect(core.workbench.flows.get("Clients")?.onFailure).toBe("continue");
    expect(names()).toEqual(["Créer", "Payer", "Lister"]);
  });
});

describe("ce qui ne peut pas devenir une étape se refuse au survol (R2)", () => {
  /** La page refuse ce glissé : ni trait, ni pointeur de dépôt. */
  async function refuses(data: Data): Promise<boolean> {
    data.dropEffect = "none";
    const accepted = await drag(list(), "dragover", data, { clientY: 45 });
    return !accepted && data.dropEffect === "none" && !page().find(".step--drop-before").exists();
  }

  it("le test lui-même, un dossier, l'utilisation d'un template", async () => {
    await openTest((c) => {
      c.workbench.folders.add("Relance");
      c.workbench.instances.set("Relance", "templates/Paiement");
    });
    expect({
      itself: await refuses(await grab("Clients")),
      folder: await refuses(await grab("commandes")),
      use: await refuses(await grab("Relance")),
      other: await refuses(await grab(PAY)),
    }).toEqual({ itself: true, folder: true, use: true, other: false });
  });

  it("d'une autre fenêtre, le contenu ne se lit qu'au dépôt : la notification dit pourquoi", async () => {
    await openTest();
    const from = (projectId: string, path: string): Data => {
      const data = dragData();
      data.setData(
        "application/x-arnod-folder",
        JSON.stringify({ projectId, path, name: "Payer", template: false }),
      );
      return data;
    };
    await drop(list(), from(AUTH_SSO, PAY));
    const project = toast()?.text();
    await click(page(), ".toast__close");
    await drop(list(), from(BOUTIQUE_TESTS, "commandes"));
    const folder = toast()?.text();
    await click(page(), ".toast__close");
    await drop(list(), from(BOUTIQUE_TESTS, PAY));
    expect({ project, folder, names: names() }).toEqual({
      project: expect.stringContaining(
        "Une étape ne joue que les tests et les templates de son projet.",
      ) as unknown,
      folder: expect.stringContaining("ce dossier n'est pas un test.") as unknown,
      names: ["Créer", "Payer", "Lister"],
    });
  });

  it("dans la barre latérale, un test déposé sur un autre reste refusé", async () => {
    await openTest();
    const row = page().get('[role="treeitem"][data-path="Clients"]').element;
    expect(await drag(row, "dragover", await grab(PAY))).toBe(false);
  });
});

describe("ailleurs que dans une liste d'étapes", () => {
  const FLOW: Flow = {
    onFailure: "stop",
    steps: [
      { id: "r:creer.yml", name: "", kind: "request", file: "creer.yml" },
      { id: "r:lister.yml", name: "", kind: "request", file: "lister.yml" },
    ],
  };

  async function openDiagram(): Promise<void> {
    await openTest((c) => c.workbench.flows.set("Clients", structuredClone(FLOW)));
    await click(page(), '[aria-label="Actions du test Clients"][aria-haspopup="menu"]');
    await click(page(), '[role="menuitem"]', "Voir en schéma");
  }

  const plus = () =>
    page()
      .findAll(".edge__plus")
      .find((b) => b.attributes("aria-label")?.includes("« Créer » et « Lister »"))?.element;

  it("en schéma, sur un lien : l'étape s'y insère, et sa boîte est choisie", async () => {
    await openDiagram();
    const data = await grab(PAY);
    await drag(page().get(".canvas").element, "dragover", data);
    const during = page().find(".edge__plus--drop").exists();
    const shown = await drop(plus(), data);
    expect({
      during,
      shown,
      placement: asked()[0]?.placement,
      selected: page().get(".node--selected .node__name").text(),
    }).toEqual({
      during: true,
      shown: "copy",
      placement: { kind: "link", after: "r:creer.yml", otherwise: false },
      selected: "Payer",
    });
  });

  it("en schéma, dans le vide : l'étape est libre", async () => {
    await openDiagram();
    await drop(page().get(".canvas").element, await grabTemplate());
    expect(asked()[0]?.placement).toEqual({ kind: "free" });
  });

  it("dans un test encore vide : c'est sa première étape", async () => {
    await openTest();
    for (const name of ["Créer", "Lister"]) {
      await click(page(), `[aria-label="Actions de l'étape ${name}"]`);
      await click(page(), '[role="menuitem"]', "Supprimer");
    }
    const shown = await drop(page().get(".test__start").element, await grab(PAY));
    expect({ shown, names: names() }).toEqual({ shown: "copy", names: ["Payer"] });
  });
});
