import { clearMocks } from "@tauri-apps/api/mocks";
import { flushPromises } from "@vue/test-utils";
import { afterEach, describe, expect, it, vi } from "vitest";

import { ipc } from "@/lib/ipc";
import type { Body, BodyFile, RequestDoc } from "@/types/ipc";

import type { FakeCore } from "../fakeCore";
import { newRequest } from "../fakeWorkbench";
import { type AppWrapper } from "../mountApp";
import { click, openEditorTab, openProject } from "../workbench/helpers";

/**
 * V3 lot B : envoi de fichiers (docs/plan-v3.md, FI1 à FI4, écran 4.5-b), et la ligne prête au bout
 * du formulaire (docs/plan-requete-allegee.md, R5).
 */
let app: AppWrapper | undefined;

afterEach(() => {
  app?.unmount();
  app = undefined;
  clearMocks();
  vi.unstubAllGlobals();
  document.body.innerHTML = "";
});

const INVOICE: Body = {
  kind: "multipart",
  variants: [
    {
      title: "",
      content: "",
      form: [],
      parts: [
        {
          name: "orderId",
          value: "{{ tplOrder }}",
          file: false,
          contentType: "",
          enabled: true,
          description: "",
        },
        {
          name: "facture",
          value: "fichiers/facture-test.pdf",
          file: true,
          contentType: "",
          enabled: true,
          description: "",
        },
      ],
      file: "",
      contentType: "",
    },
  ],
  selected: 0,
  other: "",
};

async function openInvoice(): Promise<{ app: AppWrapper; core: FakeCore }> {
  const opened = await openProject((core) => {
    core.workbench.requests.set(
      "facture.yml",
      newRequest("Joindre une facture", { method: "POST", body: structuredClone(INVOICE) }),
    );
  });
  await click(opened.app, '[role="treeitem"]', "Joindre une facture");
  await openEditorTab(opened.app, "Corps");
  await flushPromises();
  return opened;
}

function saved(core: FakeCore): RequestDoc | undefined {
  return core.workbench.requests.get("facture.yml");
}

async function waitSave(): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, 700));
  await flushPromises();
}

describe("formulaire multipart (4.5-b)", () => {
  it("montre champ, type et valeur ; un fichier avec son type et sa taille", async () => {
    let core;
    ({ app, core } = await openInvoice());
    expect(app.get(".body__type").element).toHaveProperty("value", "multipart");
    // Deux champs et la ligne prête : elle n'a ni case, ni type, ni × tant qu'elle est vide.
    const rows = app.findAll(".multipart__row");
    expect(rows).toHaveLength(3);
    expect(rows[1]?.get(".multipart__kind").element).toHaveProperty("value", "file");
    expect(rows[2]?.findAll("input, select, button")).toHaveLength(2);
    const cell = app.get(".file");
    expect(cell.get(".file__badge").text()).toBe("PDF");
    expect(cell.get(".file__name").text()).toBe("facture-test.pdf");
    expect(cell.get(".file__size").text()).toBe("84 Ko");
    expect(core.calls.some((c) => c.cmd === "body_files")).toBe(true);
  });

  it("la ligne prête devient un champ dès la première lettre ; type fichier puis « Choisir… »", async () => {
    let core;
    ({ app, core } = await openInvoice());
    const ready = app.get<HTMLInputElement>('[aria-label="Nom, nouvelle ligne"]');
    ready.element.focus();
    await ready.setValue("a");
    // Le champ saisi est gardé, curseur compris ; une nouvelle ligne prête l'attend dessous.
    expect(document.activeElement).toBe(ready.element);
    expect(app.findAll(".multipart__name")).toHaveLength(4);
    await ready.setValue("annexe");
    expect(app.findAll(".multipart__name")).toHaveLength(4);
    await app.findAll(".multipart__kind")[2]?.setValue("file");
    core.uploads.nextPick = { name: "annexe.png", size: 2048 };
    const choose = app.findAll(".file__choose")[1];
    expect(choose?.attributes("aria-label")).toBe("Choisir le fichier, champ annexe");
    await choose?.trigger("click");
    await flushPromises();
    expect(app.findAll(".file__name")[1]?.text()).toBe("annexe.png");
    expect(app.findAll(".file__size")[1]?.text()).toBe("2 Ko");
    await waitSave();
    const part = saved(core)?.body.variants[0]?.parts[2];
    expect(part).toMatchObject({ name: "annexe", file: true, value: "fichiers/annexe.png" });
  });

  it("un fichier introuvable est signalé (l'envoi serait refusé)", async () => {
    ({ app } = await openProject((core) => {
      const body = structuredClone(INVOICE);
      const part = body.variants[0]?.parts[1];
      if (part) part.value = "fichiers/absent.pdf";
      core.workbench.requests.set(
        "facture.yml",
        newRequest("Joindre une facture", { method: "POST", body }),
      );
    }));
    await click(app, '[role="treeitem"]', "Joindre une facture");
    await openEditorTab(app, "Corps");
    await flushPromises();
    expect(app.get(".file__warn").text()).toBe("introuvable");
  });

  it("un fichier rétabli hors d'Arnod est relu à la réouverture de l'onglet Corps", async () => {
    let core;
    ({ app, core } = await openProject((c) => {
      const body = structuredClone(INVOICE);
      const part = body.variants[0]?.parts[1];
      if (part) part.value = "fichiers/absent.pdf";
      c.workbench.requests.set(
        "facture.yml",
        newRequest("Joindre une facture", { method: "POST", body }),
      );
    }));
    await click(app, '[role="treeitem"]', "Joindre une facture");
    await openEditorTab(app, "Corps");
    await flushPromises();
    expect(app.get(".file__warn").text()).toBe("introuvable");
    core.uploads.sizes.set("fichiers/absent.pdf", 2048);
    await openEditorTab(app, "En-têtes");
    await openEditorTab(app, "Corps");
    await flushPromises();
    expect(app.find(".file__warn").exists()).toBe(false);
    expect(app.get(".file__size").text()).toBe("2 Ko");
  });

  it("un dépôt fini après la suppression de sa ligne ne touche pas la ligne suivante", async () => {
    let core;
    ({ app, core } = await openProject((c) => {
      const body = structuredClone(INVOICE);
      const variant = body.variants[0];
      const file = variant?.parts[1];
      if (variant && file) {
        variant.parts = [
          { ...file, name: "facture", value: "fichiers/facture-test.pdf" },
          { ...file, name: "annexe", value: "fichiers/annexe.png" },
        ];
      }
      c.workbench.requests.set(
        "facture.yml",
        newRequest("Joindre une facture", { method: "POST", body }),
      );
    }));
    await click(app, '[role="treeitem"]', "Joindre une facture");
    await openEditorTab(app, "Corps");
    await flushPromises();
    let finish: (file: BodyFile) => void = () => undefined;
    vi.spyOn(ipc, "bodyFileDrop").mockImplementation(
      () => new Promise<BodyFile>((resolve) => (finish = resolve)),
    );
    const dropped = new File(["x"], "remplacement.pdf");
    await app
      .findAll(".file")[0]
      ?.trigger("drop", { dataTransfer: { files: [dropped], types: ["Files"] } });
    const remove = app
      .findAll(".multipart__row button")
      .find((b) => b.attributes("aria-label") === "Supprimer le champ facture");
    await remove?.trigger("click");
    finish({
      path: "fichiers/remplacement.pdf",
      name: "remplacement.pdf",
      size: 1,
      sizeLabel: "1 o",
      outside: false,
      contentType: "application/pdf",
    });
    await waitSave();
    expect(saved(core)?.body.variants[0]?.parts.map((p) => [p.name, p.value])).toEqual([
      ["annexe", "fichiers/annexe.png"],
    ]);
  });

  it("des fichiers glissés sur le formulaire en font des champs, et leur copie s'annonce", async () => {
    let core;
    ({ app, core } = await openInvoice());
    const files = [new File(["a"], "tva.pdf"), new File(["b"], "bon.png")];
    await app.get(".multipart").trigger("drop", { dataTransfer: { files, types: ["Files"] } });
    await waitSave();
    expect(document.body.textContent).toContain(
      "2 fichiers sont copiés dans le dossier « fichiers » du projet, partagé avec l'équipe.",
    );
    expect(saved(core)?.body.variants[0]?.parts.slice(-2)).toMatchObject([
      { name: "tva", file: true, value: "fichiers/tva.pdf" },
      { name: "bon", file: true, value: "fichiers/bon.png" },
    ]);
    // Sur la cellule d'un champ, le fichier remplace le sien.
    await app.get(".file").trigger("drop", {
      dataTransfer: { files: [new File(["c"], "avoir.pdf")], types: ["Files"] },
    });
    await waitSave();
    expect(app.get(".file__name").text()).toBe("avoir.pdf");
    expect(document.body.textContent).toContain("« avoir.pdf » est copié dans le dossier");
  });

  it("un fichier glissé de plus de 50 Mo est refusé sans être lu", async () => {
    let core;
    ({ app, core } = await openInvoice());
    const big = new File(["x"], "gros.bin");
    Object.defineProperty(big, "size", { value: 60 * 1024 * 1024 });
    const read = vi.spyOn(big, "arrayBuffer");
    await app.get(".file").trigger("drop", { dataTransfer: { files: [big], types: ["Files"] } });
    await flushPromises();
    expect(read).not.toHaveBeenCalled();
    expect(core.calls.some((c) => c.cmd === "body_file_drop")).toBe(false);
    expect(document.body.textContent).toContain("50 Mo au plus");
  });

  it("retirer une ligne au clavier passe par son bouton nommé", async () => {
    let core;
    ({ app, core } = await openInvoice());
    const remove = app
      .findAll(".multipart__row button")
      .find((b) => b.attributes("aria-label") === "Supprimer le champ orderId");
    expect(remove).toBeDefined();
    await remove?.trigger("click");
    await waitSave();
    expect(saved(core)?.body.variants[0]?.parts.map((p) => p.name)).toEqual(["facture"]);
  });
});

describe("corps fichier (4.5-b, « fichier brut »)", () => {
  it("passer au type Fichier propose « Choisir… » et le type MIME", async () => {
    let core;
    ({ app, core } = await openInvoice());
    await app.get(".body__type").setValue("file");
    expect(app.get(".file__empty").text()).toBe("Aucun fichier");
    core.uploads.nextPick = { name: "lot.csv", size: 12 };
    await click(app, ".file__choose");
    expect(app.get(".file__name").text()).toBe("lot.csv");
    await app.get(".body__file-type input").setValue("text/csv");
    await waitSave();
    const body = saved(core)?.body;
    expect(body?.kind).toBe("file");
    expect(body?.variants[0]).toMatchObject({ file: "fichiers/lot.csv", contentType: "text/csv" });
  });
});

describe("changer de type de corps", () => {
  it("passe d'un corps JSON au formulaire multipart sans perdre l'éditeur", async () => {
    ({ app } = await openProject());
    await click(app, '[role="treeitem"]', "Créer");
    await openEditorTab(app, "Corps");
    await app.get(".body__type").setValue("json");
    await flushPromises();
    expect(app.find(".body__content").exists()).toBe(true);
    await app.get(".body__type").setValue("multipart");
    await flushPromises();
    expect(app.find(".body__content").exists()).toBe(false);
    // Rien à demander : la première ligne est prête.
    expect(app.findAll(".multipart__row")).toHaveLength(1);
    expect(app.find('[aria-label="Nom, nouvelle ligne"]').exists()).toBe(true);
  });
});
