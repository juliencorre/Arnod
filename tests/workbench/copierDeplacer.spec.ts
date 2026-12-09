import { clearMocks } from "@tauri-apps/api/mocks";
import { flushPromises } from "@vue/test-utils";
import { afterEach, describe, expect, it, vi } from "vitest";

import { useFlowsStore } from "@/stores/flows";
import { useTransferStore } from "@/stores/transfer";
import { useWorkbenchStore } from "@/stores/workbench";

import type { FakeCore } from "../fakeCore";
import { lastFolderTransfer } from "../fakeTransfer";
import { newRequest } from "../fakeWorkbench";
import { BOUTIQUE_TESTS } from "../fixtures";
import type { AppWrapper } from "../mountApp";
import { click, openProject } from "./helpers";

/** Copier ou déplacer une requête (lot J, écrans 4.1-f, 4.1-g et 3.2-c). */
let app: AppWrapper | undefined;

afterEach(() => {
  app?.unmount();
  app = undefined;
  clearMocks();
  vi.unstubAllGlobals();
  document.body.innerHTML = "";
});

/** Le projet de démonstration, un test « v2 » de deux étapes et « Sans coupon » à la racine. */
async function openShop(): Promise<{ app: AppWrapper; core: FakeCore }> {
  return openProject((core) => {
    const wb = core.workbench;
    wb.folders.add("commandes");
    wb.folders.add("commandes/v2");
    wb.requests.set(
      "commandes/v2/creer.yml",
      newRequest("Créer la commande", { method: "POST", seq: 1 }),
    );
    wb.requests.set("commandes/v2/relire.yml", newRequest("Relire la commande", { seq: 2 }));
    wb.requests.set("sans-coupon.yml", newRequest("Sans coupon", { method: "POST" }));
  });
}

function row(wrapper: AppWrapper, name: string) {
  const found = wrapper
    .findAll('li[role="presentation"]')
    .find((li) => li.get('[role="treeitem"]').text().includes(name));
  if (!found) throw new Error(`ligne introuvable : ${name}`);
  return found;
}

async function openDialog(wrapper: AppWrapper, name: string): Promise<void> {
  await row(wrapper, name).get(".row__more").trigger("click");
  await flushPromises();
  await click(wrapper, '[role="menuitem"]', "Copier ou déplacer…");
}

function changes(wrapper: AppWrapper): string[] {
  return wrapper.findAll(".copy-move__item dt").map((d) => d.text());
}

describe("dialogue « Copier ou déplacer » (4.1-g)", () => {
  it("cherche une destination ; un test propose sa place et dit ce qui change", async () => {
    ({ app } = await openShop());
    await openDialog(app, "Sans coupon");
    const groups = app.findAll(".copy-move__group").map((g) => g.text());
    await app.get(".copy-move__search").setValue("v2");
    await flushPromises();
    const options = app.findAll('[role="option"]').map((o) => o.text());
    await app.get(".copy-move__place select").setValue("1");
    await flushPromises();
    expect({
      title: app.get("dialog[open] h2").text(),
      groups,
      options,
      changes: changes(app),
      detail: app.get(".copy-move__item dd").text(),
    }).toEqual({
      title: "Copier ou déplacer « Sans coupon »",
      groups: ["Requêtes libres", "Tests · étape", "Autres projets"],
      options: ["commandes / v2après l'étape 2"],
      changes: ["Devient l'étape 2 de « v2 »", "Déplacement"],
      detail: "L'actuelle étape 2 devient la 3.",
    });
  });

  it("« Déplacer » range l'étape à sa place, renumérote, et « Annuler » remet tout", async () => {
    let core: FakeCore;
    ({ app, core } = await openShop());
    await openDialog(app, "Sans coupon");
    await app.get(".copy-move__search").setValue("v2");
    await flushPromises();
    await app.get(".copy-move__place select").setValue("1");
    await flushPromises();
    await click(app, "dialog[open] button", "Déplacer");
    const wb = core.workbench;
    const after = {
      moved: wb.requests.get("commandes/v2/sans-coupon.yml")?.seq,
      next: wb.requests.get("commandes/v2/relire.yml")?.seq,
      left: wb.requests.has("sans-coupon.yml"),
      toast: app.get(".toast").text(),
      open: app.find("dialog[open] .copy-move").exists(),
    };
    await click(app, ".toast button", "Annuler");
    expect({
      after,
      undone: {
        back: wb.requests.has("sans-coupon.yml"),
        gone: wb.requests.has("commandes/v2/sans-coupon.yml"),
        next: wb.requests.get("commandes/v2/relire.yml")?.seq,
      },
    }).toEqual({
      after: {
        moved: 2,
        next: 3,
        left: false,
        toast: expect.stringContaining("« Sans coupon » déplacée.") as unknown,
        open: false,
      },
      undone: { back: true, gone: false, next: 2 },
    });
  });

  it("au clavier : la place actuelle est sautée, ↓ choisit la suivante, « Copier » garde l'original", async () => {
    let core: FakeCore;
    ({ app, core } = await openShop());
    await openDialog(app, "Sans coupon");
    const search = app.get(".copy-move__search");
    const first = app.get('[role="option"][aria-selected="true"]').text();
    await search.trigger("keydown", { key: "ArrowDown" });
    const second = app.get('[role="option"][aria-selected="true"]').text();
    await click(app, "dialog[open] button", "Copier");
    expect({
      first,
      second,
      copied: core.workbench.requests.get("Clients/sans-coupon.yml")?.seq,
      kept: core.workbench.requests.has("sans-coupon.yml"),
      activedescendant: search.attributes("aria-activedescendant") !== undefined,
    }).toEqual({
      first: "commandes",
      second: "Clientsaprès l'étape 2",
      copied: 3,
      kept: true,
      activedescendant: true,
    });
  });
});

describe("copier, couper, coller et glisser dans la barre latérale (4.1-f)", () => {
  it("Ctrl+C puis Ctrl+V sur un dossier copie ; Ctrl+Z annule", async () => {
    let core: FakeCore;
    ({ app, core } = await openShop());
    await row(app, "Sans coupon").get('[role="treeitem"]').trigger("keydown", {
      code: "KeyC",
      ctrlKey: true,
    });
    await row(app, "commandes").get('[role="treeitem"]').trigger("keydown", {
      code: "KeyV",
      ctrlKey: true,
    });
    await flushPromises();
    const pasted = core.workbench.requests.has("commandes/sans-coupon.yml");
    await row(app, "commandes").get('[role="treeitem"]').trigger("keydown", {
      code: "KeyZ",
      ctrlKey: true,
    });
    await flushPromises();
    expect({
      pasted,
      kept: core.workbench.requests.has("sans-coupon.yml"),
      undone: core.workbench.requests.has("commandes/sans-coupon.yml"),
    }).toEqual({ pasted: true, kept: true, undone: false });
  });

  it("Ctrl+X puis Ctrl+V sur une étape la déplace juste après", async () => {
    let core: FakeCore;
    ({ app, core } = await openShop());
    await row(app, "Sans coupon").get('[role="treeitem"]').trigger("keydown", {
      code: "KeyX",
      ctrlKey: true,
    });
    await row(app, "Créer la commande").get('[role="treeitem"]').trigger("keydown", {
      code: "KeyV",
      ctrlKey: true,
    });
    await flushPromises();
    const wb = core.workbench;
    expect([
      wb.requests.get("commandes/v2/creer.yml")?.seq,
      wb.requests.get("commandes/v2/sans-coupon.yml")?.seq,
      wb.requests.get("commandes/v2/relire.yml")?.seq,
      wb.requests.has("sans-coupon.yml"),
    ]).toEqual([1, 2, 3, false]);
  });

  it("Ctrl+glisser une requête sur un dossier la copie ; glisser la déplace", async () => {
    let core: FakeCore;
    ({ app, core } = await openShop());
    const data = new Map<string, string>();
    const dataTransfer = {
      setData: (type: string, value: string) => data.set(type, value),
      getData: (type: string) => data.get(type) ?? "",
      get types() {
        return [...data.keys()];
      },
      effectAllowed: "",
      dropEffect: "",
    };
    await row(app, "Sans coupon").get('[role="treeitem"]').trigger("dragstart", { dataTransfer });
    const target = row(app, "commandes").get(".row");
    await target.trigger("dragover", { dataTransfer, ctrlKey: true });
    await target.trigger("drop", { dataTransfer, ctrlKey: true });
    await flushPromises();
    expect({
      copied: core.workbench.requests.has("commandes/sans-coupon.yml"),
      kept: core.workbench.requests.has("sans-coupon.yml"),
    }).toEqual({ copied: true, kept: true });
  });
});

describe("transfert d'un endpoint vers un test (3.2-c)", () => {
  it("part du menu ⋯ de la requête liée ; plus de carte « Requête au point ? »", async () => {
    ({ app } = await openProject((core) => {
      core.contracts.files.set("contracts/commandes.yaml", {
        name: "API Commandes",
        version: "2.4.0",
        source: "openapi: 3.0.3\n",
        operations: [
          { key: "POST /orders", method: "POST", path: "/orders", summary: null, tag: null },
        ],
      });
      core.workbench.requests.set(
        "API Commandes/commande-simple.yml",
        newRequest("Commande simple", {
          method: "POST",
          contract: { file: "contracts/commandes.yaml", operation: "POST /orders" },
        }),
      );
    }));
    await useWorkbenchStore().openRequest(BOUTIQUE_TESTS, "API Commandes/commande-simple.yml");
    await flushPromises();
    await app.get(".editor__menu").trigger("click");
    await flushPromises();
    const items = app.findAll('[role="menuitem"]').map((i) => i.text());
    expect({
      card: app.text().includes("Requête au point ?"),
      ranger: app.find(".trial-filing").exists(),
      transfer: items.includes("Transférer au référentiel de tests…"),
      template: items.includes("Transférer vers les templates…"),
    }).toEqual({ card: false, ranger: false, transfer: true, template: true });
  });
});

describe("glisser un test ou un dossier (vers un autre projet ouvert, Templates)", () => {
  function fakeTransfer() {
    const data = new Map<string, string>();
    return {
      setData: (type: string, value: string) => data.set(type, value),
      getData: (type: string) => data.get(type) ?? "",
      get types() {
        return [...data.keys()];
      },
      effectAllowed: "",
      dropEffect: "",
    };
  }

  it("un test se glisse : Ctrl+glisser sur l'en-tête du référentiel le copie à la racine", async () => {
    let core: FakeCore;
    ({ app, core } = await openShop());
    const dataTransfer = fakeTransfer();
    await row(app, "v2").get('[role="treeitem"]').trigger("dragstart", { dataTransfer });
    expect(dataTransfer.types).toContain("application/x-arnod-folder");
    const head = app.get(".tree .section-head");
    await head.trigger("dragover", { dataTransfer, ctrlKey: true });
    expect(dataTransfer.dropEffect).toBe("copy");
    await head.trigger("drop", { dataTransfer, ctrlKey: true });
    await flushPromises();
    expect(lastFolderTransfer).toMatchObject({
      path: "commandes/v2",
      folder: "",
      kind: "folder",
      mode: "copy",
    });
    expect({
      copied: core.workbench.requests.has("v2/creer.yml"),
      kept: core.workbench.requests.has("commandes/v2/creer.yml"),
    }).toEqual({ copied: true, kept: true });
    expect(document.body.textContent).toContain("« v2 » copié");
  });

  it("glisser un test sur un dossier le déplace ; jamais dans un test ni dans lui-même", async () => {
    let core: FakeCore;
    ({ app, core } = await openShop());
    core.workbench.folders.add("archives");
    const workbench = useWorkbenchStore();
    await workbench.refreshTree(Object.keys(workbench.trees)[0] ?? "");
    await flushPromises();
    const dataTransfer = fakeTransfer();
    await row(app, "v2").get('[role="treeitem"]').trigger("dragstart", { dataTransfer });
    // Sur lui-même : refusé (pas de preventDefault, pas de surlignage).
    await row(app, "v2").get(".row").trigger("dragover", { dataTransfer });
    expect(row(app, "v2").get(".row").classes()).not.toContain("row--drop");
    const target = row(app, "archives").get(".row");
    await target.trigger("dragover", { dataTransfer });
    expect(dataTransfer.dropEffect).toBe("move");
    await target.trigger("drop", { dataTransfer });
    await flushPromises();
    expect({
      moved: core.workbench.requests.has("archives/v2/creer.yml"),
      left: core.workbench.requests.has("commandes/v2/creer.yml"),
    }).toEqual({ moved: true, left: false });
  });

  it("Ctrl+glisser un dossier de la racine sur l'en-tête du référentiel le copie", async () => {
    let core: FakeCore;
    ({ app, core } = await openShop());
    const dataTransfer = fakeTransfer();
    await row(app, "commandes").get('[role="treeitem"]').trigger("dragstart", { dataTransfer });
    const head = app.get(".tree .section-head");
    await head.trigger("drop", { dataTransfer, ctrlKey: true });
    await flushPromises();
    expect(lastFolderTransfer).toMatchObject({ path: "commandes", folder: "", mode: "copy" });
    expect(core.workbench.requests.has("commandes (copie)/v2/creer.yml")).toBe(true);
  });

  it("une utilisation de template n'est pas une cible de dépôt", async () => {
    let core: FakeCore;
    ({ app, core } = await openShop());
    core.workbench.folders.add("utilisation");
    core.workbench.instances.set("utilisation", "templates/Connexion");
    const workbench = useWorkbenchStore();
    await workbench.refreshTree(Object.keys(workbench.trees)[0] ?? "");
    await flushPromises();
    const dataTransfer = fakeTransfer();
    await row(app, "v2").get('[role="treeitem"]').trigger("dragstart", { dataTransfer });
    const target = row(app, "utilisation").get(".row");
    await target.trigger("dragover", { dataTransfer });
    expect(target.classes()).not.toContain("row--drop");
    expect(dataTransfer.dropEffect).toBe("");
  });

  it("le schéma modifié d'un test glissé est enregistré avant le transfert", async () => {
    let core: FakeCore;
    ({ app, core } = await openShop());
    const projectId = Object.keys(useWorkbenchStore().trees)[0] ?? "";
    const flows = useFlowsStore();
    await flows.load(projectId, "commandes/v2");
    flows.edit(projectId, "commandes/v2", (flow) => {
      flow.onFailure = "continue";
    });
    const dataTransfer = fakeTransfer();
    await row(app, "v2").get('[role="treeitem"]').trigger("dragstart", { dataTransfer });
    await app.get(".tree .section-head").trigger("drop", { dataTransfer });
    await flushPromises();
    expect(lastFolderTransfer).toMatchObject({ path: "commandes/v2", mode: "move" });
    expect(core.workbench.flows.get("commandes/v2")?.onFailure).toBe("continue");
  });
});

describe("copier ou déplacer un test au clavier (équivalent du glisser)", () => {
  it("« Copier ou déplacer vers… » d'un test : Templates puis Copier en fait un template", async () => {
    ({ app } = await openShop());
    await row(app, "v2").get(".row__more").trigger("click");
    await flushPromises();
    await click(app, '[role="menuitem"]', "Copier ou déplacer vers…");
    await flushPromises();
    const dialog = app.get(".folder-transfer");
    const [project, place] = dialog.findAll("select");
    expect(project?.findAll("option").map((o) => o.text())).toEqual(["boutique-tests"]);
    // Ni le test lui-même, ni un autre test : la racine, les dossiers et « Templates ».
    expect(place?.findAll("option").map((o) => o.text())).toEqual([
      "Référentiel de tests (racine)",
      "commandes",
      "Templates (en faire un template)",
    ]);
    await place?.setValue("\u0000templates");
    await click(app, ".folder-transfer button", "Copier");
    await flushPromises();
    expect(lastFolderTransfer).toMatchObject({
      path: "commandes/v2",
      kind: "toTemplate",
      mode: "copy",
    });
    expect(useTransferStore().folderDialog).toBeNull();
  });

  it("Entrée déplace vers la place choisie ; le menu d'un dossier porte la même entrée", async () => {
    let core: FakeCore;
    ({ app, core } = await openShop());
    await row(app, "v2").get(".row__more").trigger("click");
    await flushPromises();
    await click(app, '[role="menuitem"]', "Copier ou déplacer vers…");
    await flushPromises();
    await app.get(".folder-transfer").trigger("submit");
    await flushPromises();
    expect(lastFolderTransfer).toMatchObject({ path: "commandes/v2", folder: "", mode: "move" });
    expect(core.workbench.requests.has("v2/creer.yml")).toBe(true);

    await row(app, "commandes").get(".row__more").trigger("click");
    await flushPromises();
    expect(
      app.findAll('[role="menuitem"]').some((m) => m.text().includes("Copier ou déplacer vers…")),
    ).toBe(true);
  });
});
