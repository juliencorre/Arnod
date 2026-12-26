/**
 * Créer en glissant (docs/plan-creer-en-glissant.md, CG4 et CG5) : un endpoint, une requête ou une
 * opération sans requête déposés sur un test ou une étape de la barre latérale, sur le faux cœur.
 */
import { clearMocks } from "@tauri-apps/api/mocks";
import { type DOMWrapper, flushPromises } from "@vue/test-utils";
import { afterEach, describe, expect, it } from "vitest";

import { useTransferStore } from "@/stores/transfer";
import type { Flow } from "@/types/ipc";

import type { FakeCore } from "../fakeCore";
import { newRequest } from "../fakeWorkbench";
import { BOUTIQUE_TESTS } from "../fixtures";
import type { AppWrapper } from "../mountApp";
import { click, drag, dragData, openProject } from "./helpers";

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

/** Endpoint « Relire un client » du contrat « API Clients » ; « DELETE » n'a pas de requête. */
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

async function openShop(setup?: (core: FakeCore) => void): Promise<void> {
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
        {
          key: "DELETE /clients/{id}",
          method: "DELETE",
          path: "/clients/{id}",
          summary: "Supprimer un client",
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
}

/** Ligne du contrat pour l'opération `method`. */
function operation(method: string): DOMWrapper<Element> {
  const found = page()
    .findAll(".crow--operation")
    .find((row) => row.text().includes(method));
  if (!found) throw new Error(`opération introuvable : ${method}`);
  return found;
}

/** Ligne `name` du référentiel de tests. */
function line(name: string): DOMWrapper<Element> {
  const found = page()
    .findAll(".tree .row")
    .find((row) => row.get('[role="treeitem"]').text().includes(name));
  if (!found) throw new Error(`ligne introuvable : ${name}`);
  return found;
}

/** Saisit une ligne : la donnée du glisser. */
async function grab(row: DOMWrapper<Element>, selector: string) {
  const data = dragData();
  await drag(row.get(selector).element, "dragstart", data);
  return data;
}

const grabOperation = (method: string) => grab(operation(method), ".crow__main");
const grabLine = (name: string) => grab(line(name), '[role="treeitem"]');

const toast = () => page().findAll(".toast").at(-1);

/** Destination du dernier transfert demandé au cœur. */
const destination = () =>
  core.calls.filter((c) => c.cmd === "transfer_apply").at(-1)?.args.destination;

/** Fichiers rangés dans `folder`. */
const files = (folder: string): string[] =>
  [...core.workbench.requests.keys()].filter((p) => p.startsWith(`${folder}/`)).sort();

describe("endpoint déposé dans la barre latérale (CG4)", () => {
  it("sur un test : copié à la fin ; l'endpoint reste dans son contrat (R1)", async () => {
    await openShop();
    // Une requête copiée avant (Ctrl+C) reste dans le presse-papiers : un dépôt n'y touche pas.
    await line("Santé").get('[role="treeitem"]').trigger("keydown", {
      code: "KeyC",
      ctrlKey: true,
    });
    const data = await grabOperation("GET");
    const accepted = await drag(line("Clients").element, "dragover", data);
    const over = { effect: data.dropEffect, into: line("Clients").classes("row--drop") };
    await drag(line("Clients").element, "drop", data);
    expect({
      accepted,
      over,
      destination: destination(),
      files: files("Clients"),
      linked: core.workbench.requests.get(ENDPOINT)?.contract?.operation,
      clipboard: useTransferStore().clipboard,
      toast: toast()?.text(),
      actions: toast()
        ?.findAll("button")
        .map((b) => b.text()),
    }).toEqual({
      accepted: true,
      over: { effect: "copy", into: true },
      destination: { kind: "step", test: "Clients", position: Number.MAX_SAFE_INTEGER },
      files: ["Clients/creer.yml", "Clients/lister.yml", "Clients/relire.yml"],
      linked: "GET /clients/{id}",
      clipboard: { projectId: BOUTIQUE_TESTS, path: "sante.yml", name: "Santé", mode: "copy" },
      toast: expect.stringContaining("« Relire un client » ajoutée à « Clients ».") as unknown,
      actions: expect.arrayContaining(["Ouvrir le test", "Annuler"]) as unknown,
    });
  });

  it("« Ouvrir le test » montre l'étape ajoutée, choisie", async () => {
    await openShop();
    await drag(line("Clients").element, "drop", await grabOperation("GET"));
    await click(page(), ".toast button", "Ouvrir le test");
    expect(page().get(".step--selected .step__name").text()).toBe("Relire un client");
  });

  it("sur une étape : juste après elle, comptée dans tout le schéma, un trait dessous (R2)", async () => {
    await openShop((c) => c.workbench.flows.set("Clients", structuredClone(FLOW)));
    const places: unknown[] = [];
    for (const name of ["Créer", "Client créé ?", "Lister"]) {
      const data = await grabOperation("GET");
      const accepted = await drag(line(name).element, "dragover", data);
      const after = line(name).classes("row--drop-after");
      await drag(line(name).element, "drop", data);
      places.push([accepted, after, destination()]);
      await click(page(), ".toast button", "Annuler");
    }
    const after = (position: number) => [true, true, { kind: "step", test: "Clients", position }];
    expect(places).toEqual([after(1), after(2), after(3)]);
  });

  it("Ctrl+V sur une étape compte aussi les étapes qui ne sont pas des requêtes (R2)", async () => {
    await openShop((c) => c.workbench.flows.set("Clients", structuredClone(FLOW)));
    const press = (name: string, code: string) =>
      line(name).get('[role="treeitem"]').trigger("keydown", { code, ctrlKey: true });
    await press("Santé", "KeyC");
    await press("Lister", "KeyV");
    await flushPromises();
    expect(destination()).toEqual({ kind: "step", test: "Clients", position: 3 });
  });

  it("une utilisation de template refuse la requête dès le survol (R6)", async () => {
    await openShop((c) => {
      c.workbench.folders.add("Relance");
      c.workbench.instances.set("Relance", "templates/Commande");
    });
    const data = await grabOperation("GET");
    const accepted = await drag(line("Relance").element, "dragover", data);
    const lit = line("Relance").classes("row--drop");
    await drag(line("Relance").element, "drop", data);
    expect({ accepted, lit, asked: destination() }).toEqual({
      accepted: false,
      lit: false,
      asked: undefined,
    });
  });

  it("une requête n'est pas déposée là où elle est déjà ; Ctrl la copie (R7)", async () => {
    await openShop((c) => {
      c.workbench.folders.add("Divers");
      c.workbench.folders.add("Divers/Lot");
      c.workbench.requests.set("Divers/Lot/ancien.yml", newRequest("Ancien"));
      c.workbench.requests.set("Divers/ping.yml", newRequest("Ping"));
    });
    const step = await grabLine("Créer");
    const onItself = await drag(line("Créer").element, "dragover", step);
    const copied = await drag(line("Créer").element, "dragover", step, { ctrlKey: true });
    const free = await grabLine("Ping");
    const inItsFolder = await drag(line("Divers").element, "dragover", free);
    expect({ onItself, copied, inItsFolder }).toEqual({
      onItself: false,
      copied: true,
      inItsFolder: false,
    });
  });
});

describe("opération sans requête (CG5)", () => {
  it("se glisse aussi : sa requête est créée sous le contrat, puis copiée dans le test", async () => {
    await openShop();
    const data = await grabOperation("DELETE");
    const accepted = await drag(line("Clients").element, "dragover", data);
    await drag(line("Clients").element, "drop", data);
    const linked = [...core.workbench.requests.values()].filter(
      (r) => r.contract?.operation === "DELETE /clients/{id}",
    );
    const added = files("Clients").filter((p) => !/creer|lister/.test(p));
    expect({
      accepted,
      effect: data.dropEffect,
      linked: linked.length,
      added: added.map((p) => core.workbench.requests.get(p)?.method),
      stays: added.every((p) => core.workbench.requests.get(p)?.contract === undefined),
      toast: toast()?.text(),
    }).toEqual({
      accepted: true,
      effect: "copy",
      linked: 1,
      added: ["DELETE"],
      stays: true,
      toast: expect.stringContaining("ajoutée à « Clients ».") as unknown,
    });
  });

  it("ne se dépose pas sur une autre opération", async () => {
    await openShop();
    const data = await grabOperation("DELETE");
    expect(await drag(operation("GET").element, "dragover", data)).toBe(false);
  });
});

describe("endpoint déposé sur une opération (Q2, R7)", () => {
  it("sur la sienne : refusé dès le survol, Ctrl le copie", async () => {
    await openShop();
    const data = await grabOperation("GET");
    expect([
      await drag(operation("GET").element, "dragover", data),
      await drag(operation("GET").element, "dragover", data, { ctrlKey: true }),
    ]).toEqual([false, true]);
  });

  it("sur une autre : déplacé, sans toucher au presse-papiers", async () => {
    await openShop();
    await line("Santé").get('[role="treeitem"]').trigger("keydown", {
      code: "KeyC",
      ctrlKey: true,
    });
    const data = await grabOperation("GET");
    await drag(operation("DELETE").element, "dragover", data);
    const effect = data.dropEffect;
    await drag(operation("DELETE").element, "drop", data);
    expect({
      effect,
      destination: destination(),
      clipboard: useTransferStore().clipboard?.path,
    }).toEqual({
      effect: "move",
      destination: {
        kind: "operation",
        contract: "contracts/clients.yaml",
        operation: "DELETE /clients/{id}",
      },
      clipboard: "sante.yml",
    });
  });
});
