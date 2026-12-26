/**
 * Créer en glissant (docs/plan-creer-en-glissant.md, CG1 à CG3 et CG7) : un endpoint glissé de son
 * contrat dans le test ouvert, en liste, en schéma ou dans un test encore vide, sur le faux cœur.
 */
import { clearMocks } from "@tauri-apps/api/mocks";
import { flushPromises } from "@vue/test-utils";
import { afterEach, describe, expect, it } from "vitest";

import { useFlowsStore } from "@/stores/flows";
import { useWorkbenchStore } from "@/stores/workbench";
import type { Flow } from "@/types/ipc";

import type { FakeCore } from "../fakeCore";
import { newRequest } from "../fakeWorkbench";
import { BOUTIQUE_TESTS } from "../fixtures";
import type { AppWrapper } from "../mountApp";
import { click, drag, dragData, openProject } from "../workbench/helpers";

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

/** Endpoint « Relire un client » du contrat « API Clients ». */
const ENDPOINT = "API Clients/relire.yml";

/** « Clients » : créer, puis une condition ; lister si oui, fin en échec sinon. */
const FLOW: Flow = {
  onFailure: "stop",
  steps: [
    { id: "r:creer.yml", name: "", kind: "request", file: "creer.yml" },
    {
      id: "c",
      name: "Client créé ?",
      kind: "condition",
      check: { target: "status", operator: "equals", value: 201 },
      next: "r:lister.yml",
      otherwise: "fail",
    },
    { id: "r:lister.yml", name: "", kind: "request", file: "lister.yml" },
  ],
};

/** Ouvre le test « Clients » et déplie le contrat « API Clients » dans la barre latérale. */
async function openTest(setup?: (core: FakeCore) => void): Promise<void> {
  ({ app, core } = await openProject((c) => {
    c.contracts.files.set("contracts/clients.yaml", {
      name: "API Clients",
      version: "1.0.0",
      source: "openapi: 3.0.3\n",
      operations: [
        {
          key: "GET /clients/{id}",
          method: "GET",
          path: "/clients/{id}",
          summary: "Relire un client",
          tag: null,
        },
      ],
    });
    c.workbench.requests.set(
      ENDPOINT,
      newRequest("Relire un client", {
        url: "{{baseUrl}}/clients/{id}",
        contract: { file: "contracts/clients.yaml", operation: "GET /clients/{id}" },
      }),
    );
    setup?.(c);
  }));
  await click(app, ".contract-row__chevron");
  await click(app, ".crow__resource", "/clients");
  await click(app, '[role="treeitem"]', "Clients");
}

/** Saisit la ligne de l'endpoint dans la barre latérale. */
async function grabEndpoint(): Promise<ReturnType<typeof dragData>> {
  const data = dragData();
  await drag(page().get(".crow--operation .crow__main").element, "dragstart", data);
  return data;
}

/** Saisit la ligne `name` du référentiel de tests : la dernière, une requête libre suit les tests. */
async function grabRow(name: string): Promise<ReturnType<typeof dragData>> {
  const data = dragData();
  const row = page()
    .findAll('.tree [role="treeitem"]')
    .filter((item) => item.text().includes(name))
    .at(-1);
  await drag(row?.element, "dragstart", data);
  return data;
}

/** happy-dom ne mesure rien : chaque étape fait 40 px, l'une sous l'autre. */
function layOut(): void {
  page()
    .findAll(".step")
    .forEach((step, i) => {
      step.element.getBoundingClientRect = () => new DOMRect(0, i * 40, 400, 40);
    });
}

/** Noms des étapes affichées, en liste. */
function names(): string[] {
  return page()
    .findAll(".step__name")
    .map((n) => n.text());
}

/** Trait de la place : l'étape qui le porte et son bord. */
function line(): string | null {
  const before = page().find(".step--drop-before");
  const after = page().find(".step--drop-after");
  if (before.exists()) return `avant ${before.get(".step__name").text()}`;
  if (after.exists()) return `après ${after.get(".step__name").text()}`;
  return null;
}

/** Les étapes en liste, où l'endpoint se dépose. */
const main = () => page().get(".test__steps").element;
const toast = () => page().findAll(".toast").at(-1);

/** Joue une entrée du « ⋯ » du test, puis au besoin un choix de son sous-menu. */
async function inMenu(entry: string, choice?: string): Promise<void> {
  await click(page(), '[aria-label="Actions du test Clients"][aria-haspopup="menu"]');
  await click(page(), '[role="menuitem"]', entry);
  if (choice !== undefined) await click(page(), '.menu__list--sub [role="menuitemradio"]', choice);
}

/** Fichier de la copie de l'endpoint dans le test. */
function copies(folder = "Clients/"): string[] {
  return [...core.workbench.requests]
    .filter(([path, r]) => path.startsWith(folder) && r.name === "Relire un client")
    .map(([path]) => path);
}

describe("endpoint glissé dans la liste du test (CG1)", () => {
  it("un trait montre la place, l'endpoint y est copié et reste dans son contrat (R1)", async () => {
    await openTest();
    layOut();
    const data = await grabEndpoint();
    const lines: (string | null)[] = [];
    for (const clientY of [5, 45, 200]) {
      expect(await drag(main(), "dragover", data, { clientY })).toBe(true);
      lines.push(line());
    }
    const effect = data.dropEffect;
    await drag(main(), "drop", data, { clientY: 45 });
    const copy = copies()[0] ?? "";
    expect({
      lines,
      effect,
      names: names(),
      selected: page().find(".step--shown .step__name").text(),
      linked: core.workbench.requests.get(ENDPOINT)?.contract?.operation,
      copyLinked: core.workbench.requests.get(copy)?.contract ?? null,
      line: line(),
      toast: toast()?.text(),
    }).toEqual({
      lines: ["avant Créer", "avant Lister", "après Lister"],
      effect: "copy",
      names: ["Créer", "Relire un client", "Lister"],
      selected: "Relire un client",
      linked: "GET /clients/{id}",
      copyLinked: null,
      line: null,
      toast: expect.stringContaining("« Relire un client » ajoutée à « Clients ».") as unknown,
    });
  });

  it("au-dessus d'une étape, le trait suit aussi le pointeur ; sorti de la liste, il s'efface", async () => {
    await openTest();
    layOut();
    const data = await grabEndpoint();
    await drag(page().findAll(".step")[1]?.element, "dragover", data, { clientY: 50 });
    const shown = line();
    await drag(main(), "dragleave", data);
    expect({ shown, left: line() }).toEqual({ shown: "avant Lister", left: null });
  });

  it("la place compte toutes les étapes du schéma, et les liens sont reconnectés (R2)", async () => {
    await openTest((c) => c.workbench.flows.set("Clients", structuredClone(FLOW)));
    layOut();
    const data = await grabEndpoint();
    // Entre la condition et « Lister » : sur sa branche « si oui ».
    await drag(main(), "drop", data, { clientY: 90 });
    expect(core.calls.find((c) => c.cmd === "transfer_apply")?.args).toMatchObject({
      path: ENDPOINT,
      destination: {
        kind: "place",
        test: "Clients",
        placement: { kind: "link", after: "c", otherwise: false },
      },
      mode: "copy",
    });
    expect(names()).toEqual(["Créer", "Client créé ?", "Relire un client", "Lister"]);
    const condition = core.workbench.flows.get("Clients")?.steps[1];
    expect(condition?.kind === "condition" && condition.otherwise).toBe("fail");
  });

  it("une requête du référentiel est déplacée ; Ctrl la copie (R1)", async () => {
    await openTest();
    layOut();
    let data = await grabRow("Santé");
    await drag(main(), "dragover", data, { clientY: 5, ctrlKey: true });
    const effects = [data.dropEffect];
    await drag(main(), "drop", data, { clientY: 5, ctrlKey: true });
    const kept = core.workbench.requests.has("sante.yml");
    layOut();
    data = await grabRow("Santé");
    await drag(main(), "dragover", data, { clientY: 200 });
    effects.push(data.dropEffect);
    await drag(main(), "drop", data, { clientY: 200 });
    expect({
      effects,
      kept,
      left: core.workbench.requests.has("sante.yml"),
      names: names(),
      toast: toast()?.text(),
    }).toEqual({
      effects: ["copy", "move"],
      kept: true,
      left: false,
      names: ["Santé", "Créer", "Lister", "Santé 2"],
      toast: expect.stringContaining("« Santé 2 » déplacée dans « Clients ».") as unknown,
    });
  });

  it("une étape de ce test change de place ; à sa place, ni trait ni action (R4)", async () => {
    await openTest();
    layOut();
    const data = await grabRow("Créer");
    const own = [
      await drag(main(), "dragover", data, { clientY: 5 }),
      await drag(main(), "dragover", data, { clientY: 45 }),
    ];
    await drag(main(), "drop", data, { clientY: 45 });
    const calls = core.calls.filter((c) => c.cmd === "transfer_apply").length;
    const elsewhere = await drag(main(), "dragover", data, { clientY: 200 });
    const shown = line();
    await drag(main(), "drop", data, { clientY: 200 });
    expect({ own, calls, elsewhere, shown, names: names(), toast: toast()?.text() }).toEqual({
      own: [false, false],
      calls: 0,
      elsewhere: true,
      shown: "après Lister",
      names: ["Lister", "Créer"],
      toast: expect.stringContaining("« Créer » déplacée.") as unknown,
    });
  });

  it("un dossier, un test ou un glisser étranger sont refusés dès le survol (R7)", async () => {
    await openTest((c) => {
      c.workbench.folders.add("Archives");
      c.workbench.requests.set("Archives/ancien.yml", newRequest("Ancien"));
    });
    layOut();
    const test = await grabRow("Archives");
    const stranger = dragData();
    stranger.setData("text/plain", "bonjour");
    expect({
      test: await drag(main(), "dragover", test, { clientY: 5 }),
      stranger: await drag(main(), "dragover", stranger, { clientY: 5 }),
      line: line(),
    }).toEqual({ test: false, stranger: false, line: null });
  });

  it("une modification en attente du schéma est enregistrée avant, et gardée", async () => {
    await openTest();
    layOut();
    await inMenu("Si une étape échoue", "Continuer");
    const data = await grabEndpoint();
    await drag(main(), "drop", data, { clientY: 45 });
    const flow = core.workbench.flows.get("Clients");
    expect({
      onFailure: flow?.onFailure,
      files: flow?.steps.map((s) => (s.kind === "request" ? s.file : s.kind)),
    }).toEqual({
      onFailure: "continue",
      files: ["creer.yml", copies()[0]?.split("/").at(-1), "lister.yml"],
    });
  });
});

describe("annuler le dépôt (CG7)", () => {
  it("par la notification : l'étape est retirée, l'ordre revient", async () => {
    await openTest();
    layOut();
    await drag(main(), "drop", await grabEndpoint(), { clientY: 45 });
    await click(page(), ".toast button", "Annuler");
    expect({ names: names(), copies: copies() }).toEqual({
      names: ["Créer", "Lister"],
      copies: [],
    });
  });

  it("par Ctrl+Z dans l'onglet du test, qui a pris le focus", async () => {
    await openTest();
    layOut();
    await drag(main(), "drop", await grabEndpoint(), { clientY: 45 });
    const focused = document.activeElement?.getAttribute("aria-label");
    document.activeElement?.dispatchEvent(
      Object.assign(new KeyboardEvent("keydown", { bubbles: true, ctrlKey: true }), {
        code: "KeyZ",
      }),
    );
    await flushPromises();
    expect({ focused, names: names(), copies: copies() }).toEqual({
      focused: "Étape 2 : Relire un client",
      names: ["Créer", "Lister"],
      copies: [],
    });
  });

  it("Ctrl+Z annule d'abord la dernière insertion, puis le dépôt d'avant", async () => {
    await openTest();
    layOut();
    await drag(main(), "drop", await grabEndpoint(), { clientY: 45 });
    await click(page(), '[aria-label="Choisir une autre nature d\'étape"]');
    const input = page().get(".picker__input");
    await input.setValue("attente");
    await input.trigger("keydown", { key: "Enter" });
    await flushPromises();
    // L'étape insérée prend le focus, puis disparaît : Ctrl+Z reste dans l'onglet du test.
    page().get<HTMLElement>(".step--shown .step__row").element.focus();
    const undo = async (): Promise<number> => {
      document.activeElement?.dispatchEvent(
        Object.assign(new KeyboardEvent("keydown", { bubbles: true, ctrlKey: true }), {
          code: "KeyZ",
        }),
      );
      await flushPromises();
      return names().length;
    };
    expect({ before: names().length, first: await undo(), second: await undo() }).toEqual({
      before: 4,
      first: 3,
      second: 2,
    });
  });
});

describe("endpoint glissé dans le schéma (CG2)", () => {
  async function openDiagram(): Promise<void> {
    await openTest((c) => c.workbench.flows.set("Clients", structuredClone(FLOW)));
    await inMenu("Voir en schéma");
  }

  const canvas = () => page().get(".canvas").element;
  const plus = (label: string) =>
    page()
      .findAll(".edge__plus")
      .find((b) => b.attributes("aria-label")?.includes(label));

  it("chaque lien montre « Insérer ici » ; déposé sur un lien, il s'y insère", async () => {
    await openDiagram();
    const data = await grabEndpoint();
    const before = plus("« Client créé ? » et « Fin en échec »")?.text();
    const accepted = await drag(canvas(), "dragover", data);
    const during = page()
      .findAll(".edge__plus")
      .map((b) => b.text());
    const link = plus("« Client créé ? » et « Fin en échec »")?.element;
    const onLink = await drag(link, "dragover", data);
    await drag(link, "drop", data);
    const condition = core.workbench.flows.get("Clients")?.steps[1];
    const [copy] = copies();
    expect({
      before,
      accepted,
      during: [...new Set(during)],
      onLink,
      otherwise: condition?.kind === "condition" && condition.otherwise,
      nodes: page().findAll(".node").length,
      selected: page().get(".node--selected .node__name").text(),
      after: [
        ...new Set(
          page()
            .findAll(".edge__plus")
            .map((b) => b.text()),
        ),
      ],
    }).toEqual({
      before: "+",
      accepted: true,
      during: ["Insérer ici"],
      onLink: true,
      otherwise: `r:${copy?.split("/").at(-1) ?? ""}`,
      nodes: 4,
      selected: "Relire un client",
      after: ["+"],
    });
  });

  it("dans le vide, l'étape est libre, comme depuis la palette ; un dossier est refusé", async () => {
    await openDiagram();
    const folder = dragData();
    folder.setData("application/x-arnod-folder", "{}");
    const refused = await drag(canvas(), "dragover", folder);
    const shown = page().findAll(".edge__plus--drop").length;
    const data = await grabEndpoint();
    await drag(canvas(), "dragover", data);
    await drag(canvas(), "drop", data);
    expect({
      refused,
      shown,
      destination: core.calls.find((c) => c.cmd === "transfer_apply")?.args.destination,
    }).toEqual({
      refused: false,
      shown: 0,
      destination: { kind: "place", test: "Clients", placement: { kind: "free" } },
    });
  });

  it("le lien sous le pointeur est mis en avant, et lui seul : l'étape ira là", async () => {
    await openDiagram();
    const data = await grabEndpoint();
    const shown = () => ({
      pills: page()
        .findAll(".edge__plus--over")
        .map((b) => b.attributes("aria-label")),
      paths: page().findAll(".links__path--over").length,
    });
    await drag(canvas(), "dragover", data);
    const inVoid = shown();
    const link = plus("« Client créé ? » et « Fin en échec »")?.element;
    await drag(link, "dragover", data);
    const onLink = shown();
    await drag(canvas(), "dragover", data);
    const back = shown();
    await drag(link, "dragover", data);
    await drag(canvas(), "dragleave", data);
    expect({ inVoid, onLink, back, left: shown() }).toEqual({
      inVoid: { pills: [], paths: 0 },
      onLink: {
        pills: ["Insérer une étape entre « Client créé ? » et « Fin en échec »"],
        paths: 1,
      },
      back: { pills: [], paths: 0 },
      left: { pills: [], paths: 0 },
    });
  });

  it("sorti du schéma sans dépôt, « Insérer ici » s'efface", async () => {
    await openDiagram();
    const data = await grabEndpoint();
    await drag(canvas(), "dragover", data);
    await drag(canvas(), "dragleave", data);
    expect(page().findAll(".edge__plus--drop")).toHaveLength(0);
  });
});

describe("test encore vide (CG3)", () => {
  /** Retire les deux étapes de « Clients » depuis son onglet. */
  async function empty(): Promise<void> {
    await openTest();
    for (const name of ["Créer", "Lister"]) {
      await click(page(), `[aria-label="Actions de l'étape ${name}"]`);
      await click(page(), '[role="menuitem"]', "Supprimer");
    }
  }

  it("dit quoi y glisser ; « + Étape ▾ » reste dessous ; l'endpoint déposé devient l'étape 1", async () => {
    await empty();
    const before = {
      hint: page().get(".test__empty").text(),
      add: page().find(".test__start .add__request").exists(),
      wrong: page().text().includes("Ce dossier range des dossiers"),
      run: page()
        .findAll(".test__bar button")
        .find((b) => b.text().includes("Exécuter"))
        ?.attributes("disabled"),
    };
    const data = await grabEndpoint();
    const accepted = await drag(page().get(".test__empty").element, "dragover", data);
    const over = page().get(".test__empty").classes();
    await drag(page().get(".test__empty").element, "drop", data);
    expect({ before, accepted, over, names: names() }).toEqual({
      before: {
        hint: "Glissez ici un endpoint d'un contrat, ou ajoutez une étape.",
        add: true,
        wrong: false,
        run: "",
      },
      accepted: true,
      over: expect.arrayContaining(["test__empty--over"]) as unknown,
      names: ["Relire un client"],
    });
  });

  it("un dossier qui range des dossiers dit toujours qu'il n'est pas un test", async () => {
    await openTest((c) => {
      c.workbench.folders.add("Parcours");
      c.workbench.folders.add("Parcours/Achat");
      c.workbench.requests.set("Parcours/Achat/payer.yml", newRequest("Payer"));
    });
    await useWorkbenchStore().openTest(BOUTIQUE_TESTS, "Parcours");
    await flushPromises();
    expect({
      said: page().text().includes("Ce dossier range des dossiers : ce n'est pas un test."),
      zone: page().find(".test__empty").exists(),
    }).toEqual({ said: true, zone: false });
  });
});

describe("brouillon du schéma", () => {
  it("un test ouvert en arrière-plan ne réécrit jamais son ancien schéma", async () => {
    await openTest();
    const flows = useFlowsStore();
    const workbench = useWorkbenchStore();
    // L'étape 1 s'ouvre dans l'onglet actif : sa barre relit le test, l'onglet du test attend.
    await workbench.openRequest(BOUTIQUE_TESTS, "Clients/creer.yml");
    await flushPromises();
    core.workbench.requests.set("Clients/relire.yml", newRequest("Relire", { seq: 0 }));
    await workbench.loadTest(BOUTIQUE_TESTS, "Clients");
    const refused = await flows.saveTouching([{ projectId: BOUTIQUE_TESTS, paths: [""] }]);
    expect({
      refused,
      saves: core.calls.filter((c) => c.cmd === "flow_save").length,
    }).toEqual({ refused: [], saves: 0 });
  });
});
