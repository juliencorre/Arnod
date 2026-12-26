/**
 * Fichier de l'explorateur déposé sur la fenêtre (docs/plan-glisser-partout.md, GP1, GP2, R4 à R7 ;
 * 2.3-c, 2.3-a, 1.2-d sexies) : un contrat rejoint le projet visé, une collection ouvre « Importer »
 * déjà rempli, et rien ne remplace jamais Arnod dans sa fenêtre.
 */
import { clearMocks } from "@tauri-apps/api/mocks";
import { flushPromises } from "@vue/test-utils";
import { afterEach, describe, expect, it, vi } from "vitest";

import { MAX_FOLDER_ENTRIES } from "@/lib/droppedFiles";
import { useWorkbenchStore } from "@/stores/workbench";

import { type FakeCore, installFakeCore } from "../fakeCore";
import { type DraggedDirectory, fileDrag, hugeFile, textFile } from "../fileDrag";
import { AUTH_SSO, BOUTIQUE_TESTS, firstRunSnapshot } from "../fixtures";
import { type AppWrapper, mountApp } from "../mountApp";
import { chooseWorkspace } from "../switcher";
import { click, drag, dragData, openProject } from "../workbench/helpers";

let app: AppWrapper;
let core: FakeCore;

afterEach(async () => {
  await useWorkbenchStore().saveAll();
  app.unmount();
  clearMocks();
  document.body.innerHTML = "";
});

const CONTRACT = "openapi: 3.0.0\ninfo:\n  title: Paiements\n";
const POSTMAN = JSON.stringify({ info: { schema: "https://schema.getpostman.com/v2.1.0" } });

/** Le projet ouvert sur un test. */
async function openTest(setup?: (core: FakeCore) => void): Promise<void> {
  ({ app, core } = await openProject(setup));
  await click(app, '[role="treeitem"]', "Clients");
}

/** Phrase du cadre montré pendant le survol ; `null` : rien ne recevrait le fichier. */
function frame(): string | null {
  return document.querySelector(".file-drop .drop-frame__text")?.textContent ?? null;
}

/** Survole `selector`, y dépose, et attend que le cœur ait lu ce qui est déposé. */
async function dropOn(selector: string, data: ReturnType<typeof fileDrag>): Promise<void> {
  const element = app.get(selector).element;
  await drag(element, "dragover", data);
  await drag(element, "drop", data);
}

function args(cmd: string): unknown[] {
  return core.calls.filter((call) => call.cmd === cmd).map((call) => call.args);
}

/** Destination que « Importer » propose d'abord. */
function destination(): string | undefined {
  return app.find("dialog[open] input[type=radio]:checked").element.closest("label")?.textContent;
}

function toast(): string {
  return app.get(".toast").text().replace(/\s+/g, " ");
}

describe("un contrat (GP1)", () => {
  it("dit où il va, rejoint le projet de l'onglet et s'ouvre ; « Annuler » le retire", async () => {
    await openTest();
    const data = fileDrag([textFile("paiements.yaml", CONTRACT)]);
    const step = app.get(".step").element;
    await drag(step, "dragover", data);
    expect(data.dropEffect).toBe("copy");
    expect(frame()).toBe("Déposez pour ajouter à « boutique-tests »");

    await drag(step, "drop", data);
    expect(frame()).toBeNull();
    await vi.waitFor(() => {
      expect(toast()).toContain("Contrat « Paiements » ajouté.");
    });
    expect(args("contract_add")).toEqual([
      {
        project: BOUTIQUE_TESTS,
        source: { kind: "file", name: "paiements.yaml", text: CONTRACT },
      },
    ]);
    expect(app.get(".page-bar__title").text()).toBe("Paiements");

    await click(app, ".toast__action", "Annuler");
    expect(core.contracts.files.size).toBe(0);
  });

  it("plusieurs contrats en un dépôt, un seul « Annuler »", async () => {
    await openTest();
    const other = CONTRACT.replace("Paiements", "Livraisons");
    await dropOn(".step", fileDrag([textFile("a.yaml", CONTRACT), textFile("b.yaml", other)]));
    await vi.waitFor(() => {
      expect(toast()).toContain("2 contrats ajoutés.");
    });
    expect(app.get(".page-bar__title").text()).toBe("Livraisons");
    await click(app, ".toast__action", "Annuler");
    expect(core.contracts.files.size).toBe(0);
  });

  it("sur un projet de la barre latérale, c'est lui qui le reçoit (R7)", async () => {
    await openTest();
    const other = app.findAll("li.project").find((p) => p.text().includes("auth-sso"));
    const data = fileDrag([textFile("paiements.yaml", CONTRACT)]);
    await drag(other?.element, "dragover", data);
    expect(frame()).toBe("Déposez pour ajouter à « auth-sso »");
    await drag(other?.element, "drop", data);
    await vi.waitFor(() => {
      expect(args("contract_add")).toMatchObject([{ project: AUTH_SSO }]);
    });
  });

  it("ailleurs dans la fenêtre, le projet affiché le reçoit", async () => {
    await openTest();
    await drag(app.get(".switcher").element, "dragover", fileDrag([textFile("a.yaml", CONTRACT)]));
    expect(frame()).toBe("Déposez pour ajouter à « boutique-tests »");
  });

  it("sans projet affiché, « Importer » s'ouvre rempli, rien n'est encore écrit (R6)", async () => {
    core = installFakeCore(firstRunSnapshot());
    app = await mountApp();
    const data = fileDrag([textFile("paiements.yaml", CONTRACT)]);
    await drag(app.get("main").element, "dragover", data);
    expect(frame()).toBe("Déposez pour créer un projet");
    await drag(app.get("main").element, "drop", data);
    await vi.waitFor(() => {
      expect(app.get("dialog[open]").text()).toContain("✓ Contrat de service · 3 opérations");
    });
    expect(core.commands()).not.toContain("contract_add");
    expect(core.snapshot().projects).toEqual([]);
    await click(app, "dialog[open] .button--primary", "Importer");
    expect(core.snapshot().projects.map((p) => p.name)).toEqual(["Paiements"]);
  });
});

describe("une collection (GP1, GP2)", () => {
  it("Postman : « Importer » la montre pour le projet visé, sa copie disparaît ensuite", async () => {
    await openTest();
    await dropOn(".step", fileDrag([textFile("boutique.postman_collection.json", POSTMAN)]));
    await vi.waitFor(() => {
      expect(app.get("dialog[open]").text()).toContain("boutique.postman_collection.json");
    });
    expect(destination()).toContain("boutique-tests");
    expect(core.commands()).not.toContain("import_run");
    const copy = Object.keys(core.imports.sources);
    expect(copy).toHaveLength(1);
    await click(app, "dialog[open] button", "Annuler");
    expect(args("import_forget")).toEqual([{ path: copy[0] }]);
  });

  it("dossier Bruno : seuls les fichiers utiles sont lus, sous-dossiers compris", async () => {
    await openTest();
    const folder: DraggedDirectory = {
      "bruno.json": "{}",
      "README.md": "x",
      ".env": "A=1",
      ".git": { config: "x" },
      node_modules: { "a.bru": "x" },
      Commandes: { "Créer.bru": "meta {}", Archives: { "Lire.bru": "meta {}" } },
    };
    await dropOn(".step", fileDrag([], { "boutique-api": folder }));
    await vi.waitFor(() => {
      expect(args("import_dropped")).toHaveLength(1);
    });
    const [sent] = args("import_dropped") as { files: { path: string }[]; folders: string[] }[];
    expect(sent?.folders).toEqual(["boutique-api"]);
    expect(sent?.files.map((file) => file.path).sort()).toEqual([
      "boutique-api/.env",
      "boutique-api/Commandes/Archives/Lire.bru",
      "boutique-api/Commandes/Créer.bru",
      "boutique-api/bruno.json",
    ]);
    await vi.waitFor(() => {
      expect(app.get("dialog[open]").text()).toContain("✓ Collection Bruno");
    });
  });

  it("déposée sur « Importer », elle remplace ce que la fenêtre montre ; un refus y est dit", async () => {
    await openTest();
    await dropOn(".step", fileDrag([textFile("boutique.postman_collection.json", POSTMAN)]));
    await vi.waitFor(() => {
      expect(app.find("dialog[open] .import__source").exists()).toBe(true);
    });
    const [first] = Object.keys(core.imports.sources);

    const image = fileDrag([textFile("notes.txt", "bonjour")]);
    await drag(app.get("dialog[open] .import").element, "dragover", image);
    expect(document.querySelector("dialog[open] .drop-frame__text")?.textContent).toBe(
      "Déposez pour l'importer",
    );
    await drag(app.get("dialog[open] .import").element, "drop", image);
    await vi.waitFor(() => {
      expect(app.get(".import__error").text()).toContain("Arnod ne reconnaît pas « notes.txt ».");
    });
    // Ce qui était montré reste, avec sa copie.
    expect(app.get("dialog[open]").text()).toContain("Collection Postman");
    expect(args("import_forget")).toEqual([]);

    await dropOn("dialog[open] .import", fileDrag([], { "boutique-api": { "bruno.json": "{}" } }));
    await vi.waitFor(() => {
      expect(app.get("dialog[open]").text()).toContain("✓ Collection Bruno");
    });
    expect(app.find(".import__error").exists()).toBe(false);
    expect(destination()).toContain("boutique-tests");
    expect(args("import_forget")).toEqual([{ path: first }]);
  });
});

describe("ce qui n'est pas pris (R4, R5)", () => {
  it("une image se refuse au survol, et ne remplace pas Arnod", async () => {
    await openTest();
    const data = fileDrag([new File(["x"], "photo.png", { type: "image/png" })]);
    const step = app.get(".step").element;
    expect(await drag(step, "dragover", data)).toBe(true);
    expect(data.dropEffect).toBe("none");
    expect(frame()).toBeNull();
    expect(await drag(step, "drop", data)).toBe(true);
    expect(core.commands()).not.toContain("import_dropped");
    // Avec un fichier qui peut servir, l'ensemble est pris.
    const both = fileDrag([
      new File(["x"], "photo.png", { type: "image/png" }),
      textFile("paiements.yaml", CONTRACT),
    ]);
    await drag(step, "dragover", both);
    expect(both.dropEffect).toBe("copy");
  });

  it("une fenêtre ouverte par-dessus ne reçoit rien", async () => {
    await openTest();
    await click(app, ".sidebar__search, .sidebar button", "Projet");
    await click(app, '[role="menuitem"]', "Nouveau projet…");
    const data = fileDrag([textFile("paiements.yaml", CONTRACT)]);
    const dialog = app.get("dialog[open] input").element;
    expect(await drag(dialog, "dragover", data)).toBe(true);
    expect(data.dropEffect).toBe("none");
    expect(frame()).toBeNull();
    expect(await drag(dialog, "drop", data)).toBe(true);
    expect(core.commands()).not.toContain("import_dropped");
  });

  it("un refus nomme le fichier ; ce qui est pris l'est quand même", async () => {
    await openTest();
    const files = [textFile("notes.md", "x"), textFile("a.yaml", CONTRACT), textFile("b.md", "x")];
    await dropOn(".step", fileDrag(files));
    await vi.waitFor(() => {
      expect(toast()).toContain(
        "Contrat « Paiements » ajouté. Arnod ne reconnaît pas « notes.md ».",
      );
    });
    expect(toast()).toContain("1 autre élément refusé.");
    expect(app.findAll(".toast__action").map((b) => b.text())).toEqual(["Annuler"]);
  });

  it("le dossier d'un projet s'ouvre, il ne se copie pas", async () => {
    await openTest();
    await dropOn(".step", fileDrag([], { "boutique-v2": { "opencollection.yml": "x" } }));
    await vi.waitFor(() => {
      expect(toast()).toContain("« boutique-v2 » est un projet : ouvrez son dossier");
    });
    core.pickedFolder = null;
    await click(app, ".toast__action", "Ouvrir un dossier…");
    expect(core.commands()).toContain("project_open");
  });

  it("trop gros, trop de fichiers : non lu, « Importer… » le prend encore", async () => {
    await openTest();
    const huge = hugeFile("export.json", 51 * 1024 * 1024);
    const read = vi.spyOn(huge, "arrayBuffer");
    await dropOn(".step", fileDrag([huge]));
    await vi.waitFor(() => {
      expect(toast()).toContain("« export.json » est trop gros pour être déposé (50 Mo au plus)");
    });
    expect(read).not.toHaveBeenCalled();

    const crowd = Object.fromEntries(
      Array.from({ length: MAX_FOLDER_ENTRIES + 1 }, (_, n) => [`${String(n)}.txt`, ""]),
    );
    await dropOn(".step", fileDrag([], { "mes-documents": crowd }));
    await vi.waitFor(() => {
      expect(toast()).toContain("« mes-documents » contient trop de fichiers");
    });
    await click(app, ".toast__action", "Importer…");
    expect(app.get("dialog[open] h2").text()).toBe("Importer");
  });

  it("un glissé d'Arnod garde ses propres cibles", async () => {
    await openTest();
    const data = dragData();
    data.setData("application/x-inconnu", "{}");
    expect(await drag(app.get(".switcher").element, "dragover", data)).toBe(false);
    expect(frame()).toBeNull();
  });
});

describe("une cible de la page passe devant (R7)", () => {
  it("le corps d'une requête garde ses fichiers", async () => {
    ({ app, core } = await openProject((c) => {
      const request = c.workbench.requests.get("sante.yml");
      if (request) {
        request.body = {
          kind: "file",
          variants: [{ name: "", content: "", parts: [], file: "", contentType: "" }],
          selected: 0,
        } as unknown as typeof request.body;
      }
    }));
    await click(app, '[role="treeitem"]', "Santé");
    await click(app, ".editor__tab", "Corps");
    const data = fileDrag([textFile("facture.pdf", "x")]);
    await drag(app.get(".file").element, "dragover", data);
    expect(data.dropEffect).toBe("copy");
    expect(frame()).toBeNull();
  });
});

describe("dans « Tous les projets »", () => {
  it("un projet de la barre latérale reçoit le contrat, et sa page s'ouvre", async () => {
    await openTest();
    await chooseWorkspace(app, "Tous les projets");
    const data = fileDrag([textFile("paiements.yaml", CONTRACT)]);
    await drag(app.get("main").element, "dragover", data);
    expect(frame()).toBe("Déposez pour créer un projet");
    const project = app.findAll("li.project").find((p) => p.text().includes("boutique-tests"));
    await drag(project?.element, "dragover", data);
    await drag(project?.element, "drop", data);
    await flushPromises();
    await vi.waitFor(() => {
      expect(app.find(".page-bar__title").exists()).toBe(true);
    });
    expect(app.get(".page-bar__title").text()).toBe("Paiements");
  });
});
