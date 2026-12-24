/**
 * Gestes recommandés par Apple (docs/plan-gestes.md, règles G2 à G10) : clic droit des lignes de
 * la barre latérale, dépôt refusé dès le survol, trait d'insertion des étapes, sélection glissée
 * d'un coup, zoom du schéma au pincement et à Ctrl+molette, touches du Mac. Sur le faux cœur.
 */
import { clearMocks } from "@tauri-apps/api/mocks";
import { flushPromises } from "@vue/test-utils";
import { afterEach, describe, expect, it } from "vitest";

import { zoomFromWheel } from "@/lib/flowLayout";
import { isToggleClick } from "@/lib/platform";
import { dropMode, selectionFits, selectionLabel } from "@/lib/requestDrag";
import { useSelectionStore } from "@/stores/selection";
import { useWorkbenchStore } from "@/stores/workbench";
import type { Flow } from "@/types/ipc";

import type { FakeCore } from "./fakeCore";
import { newRequest } from "./fakeWorkbench";
import type { AppWrapper } from "./mountApp";
import { click, openProject } from "./workbench/helpers";

let app: AppWrapper | undefined;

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

/** Ligne de l'arborescence dont le nom contient `name`. */
function row(name: string) {
  const found = page()
    .findAll('li[role="presentation"]')
    .find((li) => li.get('[role="treeitem"]').text().includes(name));
  if (!found) throw new Error(`ligne introuvable : ${name}`);
  return found;
}

/** Un `DataTransfer` minimal : happy-dom n'en fournit pas aux événements de glisser. */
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

function menuItems(): string[] {
  return Array.from(document.querySelectorAll('[role="menuitem"]')).map((item) =>
    item.textContent.trim(),
  );
}

describe("règles pures (G6, G8, G2)", () => {
  it("Option copie sous macOS, Ctrl ailleurs ; Cmd ajoute à la sélection sur Mac", () => {
    const keys = (ctrlKey: boolean, metaKey: boolean, altKey: boolean) => ({
      ctrlKey,
      metaKey,
      altKey,
    });
    expect({
      windowsCtrl: dropMode(keys(true, false, false), false),
      windowsAlt: dropMode(keys(false, false, true), false),
      macAlt: dropMode(keys(false, false, true), true),
      macCmd: dropMode(keys(false, true, false), true),
      macCtrl: dropMode(keys(true, false, false), true),
    }).toEqual({
      windowsCtrl: "copy",
      windowsAlt: "move",
      macAlt: "copy",
      macCmd: "move",
      macCtrl: "move",
    });
    const click = (ctrlKey: boolean, metaKey: boolean) =>
      new MouseEvent("click", { ctrlKey, metaKey });
    expect({
      windowsCtrl: isToggleClick(click(true, false), false),
      macCtrl: isToggleClick(click(true, false), true),
      macCmd: isToggleClick(click(false, true), true),
    }).toEqual({ windowsCtrl: true, macCtrl: false, macCmd: true });
  });

  it("une sélection ne se dépose ni dans un autre projet ni dans un de ses éléments", () => {
    const chosen = { projectId: "p", paths: ["Clients", "sante.yml"] };
    expect({
      folder: selectionFits(chosen, "p", "archives"),
      root: selectionFits(chosen, "p", ""),
      inside: selectionFits(chosen, "p", "Clients/v2"),
      itself: selectionFits(chosen, "p", "Clients"),
      other: selectionFits(chosen, "q", "archives"),
      label: [selectionLabel(1), selectionLabel(3)],
    }).toEqual({
      folder: true,
      root: true,
      inside: false,
      itself: false,
      other: false,
      label: ["1 élément", "3 éléments"],
    });
  });

  it("Ctrl+molette ou pincement : proportionnel, borné, arrondi au centième", () => {
    expect({
      notchIn: zoomFromWheel(1, -100),
      notchOut: zoomFromWheel(1, 100),
      pinch: zoomFromWheel(1, -4),
      lines: zoomFromWheel(1, -3, 1),
      max: zoomFromWheel(1.95, -400),
      min: zoomFromWheel(0.45, 400),
    }).toEqual({ notchIn: 1.22, notchOut: 0.82, pinch: 1.01, lines: 1.1, max: 2, min: 0.4 });
  });
});

describe("clic droit dans la barre latérale (G2, G10)", () => {
  it("ouvre le menu ⋯ de la ligne sans changer la sélection", async () => {
    ({ app } = await openProject());
    await row("Lister").get('[role="treeitem"]').trigger("click", { ctrlKey: true });
    await row("Santé").get(".row").trigger("contextmenu");
    await flushPromises();
    expect({
      expanded: row("Santé").get(".row__more").attributes("aria-expanded"),
      items: menuItems(),
      selection: useSelectionStore().paths,
    }).toMatchObject({
      expanded: "true",
      items: expect.arrayContaining(["Copier ou déplacer…"]) as unknown,
      selection: ["Clients/lister.yml"],
    });
  });

  it("sur la ligne d'un projet, il ouvre « Plus d'actions »", async () => {
    ({ app } = await openProject());
    const project = page().get(".project__row");
    await project.trigger("contextmenu");
    await flushPromises();
    const more = project.find("[data-context-menu]");
    expect({
      label: more.attributes("aria-label"),
      expanded: more.attributes("aria-expanded"),
      items: menuItems().length > 0,
    }).toEqual({
      label: "Plus d'actions sur boutique-tests",
      expanded: "true",
      items: true,
    });
  });
});

describe("dépôt refusé dès le survol (G4)", () => {
  it("un dossier glissé sur un de ses sous-dossiers ne s'allume pas", async () => {
    ({ app } = await openProject((core) => {
      core.workbench.folders.add("Clients/archive");
    }));
    const dataTransfer = fakeTransfer();
    await row("Clients").get('[role="treeitem"]').trigger("dragstart", { dataTransfer });
    const inner = row("archive").get(".row");
    await inner.trigger("dragover", { dataTransfer });
    expect({ lit: inner.classes().includes("row--drop"), effect: dataTransfer.dropEffect }).toEqual(
      { lit: false, effect: "" },
    );
  });
});

describe("sélection glissée d'un coup (G8)", () => {
  async function openWithArchives(): Promise<FakeCore> {
    let core: FakeCore;
    ({ app, core } = await openProject((c) => {
      c.workbench.folders.add("archives");
      c.workbench.requests.set("ping.yml", newRequest("Ping"));
    }));
    return core;
  }

  it("glisser une ligne choisie emporte toute la sélection, « Annuler » dans la notification", async () => {
    const core = await openWithArchives();
    await row("Santé").get('[role="treeitem"]').trigger("click", { ctrlKey: true });
    await row("Ping").get('[role="treeitem"]').trigger("click", { ctrlKey: true });
    const dataTransfer = fakeTransfer();
    await row("Ping").get('[role="treeitem"]').trigger("dragstart", { dataTransfer });
    expect(dataTransfer.getData("text/plain")).toBe("2 éléments");
    // Pas dans un élément choisi.
    const self = row("Santé").get(".row");
    await self.trigger("dragover", { dataTransfer });
    expect(self.classes()).not.toContain("row--drop");
    const target = row("archives").get(".row");
    await target.trigger("dragover", { dataTransfer });
    expect({
      lit: target.classes().includes("row--drop"),
      effect: dataTransfer.dropEffect,
    }).toEqual({ lit: true, effect: "move" });
    await target.trigger("drop", { dataTransfer });
    await flushPromises();
    expect({
      moved: [
        core.workbench.requests.has("archives/sante.yml"),
        core.workbench.requests.has("archives/ping.yml"),
      ],
      left: core.workbench.requests.has("sante.yml"),
      toast: document.body.textContent.includes("2 éléments déplacés."),
      selection: useSelectionStore().count,
    }).toEqual({ moved: [true, true], left: false, toast: true, selection: 0 });
  });

  it("une ligne hors de la sélection se glisse seule", async () => {
    await openWithArchives();
    await row("Santé").get('[role="treeitem"]').trigger("click", { ctrlKey: true });
    await row("Ping").get('[role="treeitem"]').trigger("click", { ctrlKey: true });
    const dataTransfer = fakeTransfer();
    await row("Lister").get('[role="treeitem"]').trigger("dragstart", { dataTransfer });
    expect(dataTransfer.types).toEqual(["application/x-arnod-request", "text/plain"]);
  });
});

/** « Clients » en test linéaire de trois étapes. */
const FLOW: Flow = {
  onFailure: "stop",
  steps: [
    { id: "r:creer.yml", name: "", kind: "request", file: "creer.yml" },
    { id: "v", name: "Garder l'identifiant", kind: "variable", variable: "id", value: "1" },
    { id: "r:lister.yml", name: "", kind: "request", file: "lister.yml" },
  ],
};

async function openTest(): Promise<FakeCore> {
  let core: FakeCore;
  ({ app, core } = await openProject((c) => {
    c.workbench.flows.set("Clients", structuredClone(FLOW));
  }));
  await click(page(), '[role="treeitem"]', "Clients");
  return core;
}

describe("liste des étapes : où l'étape va tomber (G3, G9)", () => {
  it("un trait marque la place ; un glisser étranger est refusé", async () => {
    await openTest();
    const steps = () => page().findAll(".step");
    const dataTransfer = fakeTransfer();
    // Glisser étranger (aucune étape saisie) : ni trait ni dépôt.
    await steps()[1]?.trigger("dragover", { dataTransfer });
    expect(steps()[1]?.classes()).not.toContain("step--drop-before");
    await page().get('.step__row[data-step="r:creer.yml"]').trigger("dragstart", { dataTransfer });
    await steps()[2]?.trigger("dragover", { dataTransfer });
    const down = steps().map((s) => s.classes().filter((c) => c.startsWith("step--d")));
    await page().get('.step__row[data-step="r:creer.yml"]').trigger("dragend");
    await page().get('.step__row[data-step="r:lister.yml"]').trigger("dragstart", { dataTransfer });
    await steps()[0]?.trigger("dragover", { dataTransfer });
    const up = steps()[0]
      ?.classes()
      .filter((c) => c.startsWith("step--drop"));
    await steps()[0]?.trigger("drop", { dataTransfer });
    await flushPromises();
    expect({
      down,
      up,
      order: steps().map((s) => s.get(".step__row").attributes("data-step")),
      after: page().findAll(".step--drop-before, .step--drop-after").length,
    }).toEqual({
      down: [["step--dragged"], [], ["step--drop-after"]],
      up: ["step--drop-before"],
      order: ["r:lister.yml", "r:creer.yml", "v"],
      after: 0,
    });
  });
});

describe("schéma : zoom au pincement et à Ctrl+molette (G2)", () => {
  it("Ctrl+molette zoome le schéma ; la molette seule le laisse", async () => {
    await openTest();
    await page().get(".test__bar .page-bar__more").trigger("click");
    await flushPromises();
    await click(page(), '[role="menuitem"]', "Voir en schéma");
    const value = () => page().get(".zoom__value").text();
    const canvas = page().get(".canvas");
    await canvas.trigger("wheel", { deltaY: -100 });
    const plain = value();
    await canvas.trigger("wheel", { deltaY: -100, ctrlKey: true });
    const zoomed = value();
    await page().findAll(".zoom__button")[0]?.trigger("click");
    expect({ plain, zoomed, button: value() }).toEqual({
      plain: "100 %",
      zoomed: "122 %",
      button: "110 %",
    });
  });
});

describe("séparateur : Échap annule le glisser", () => {
  it("la séparation revient, rien n'est enregistré", async () => {
    ({ app } = await openProject());
    await useWorkbenchStore().openRequest(
      Object.keys(useWorkbenchStore().trees)[0] ?? "",
      "sante.yml",
    );
    await flushPromises();
    const grip = page().find('[role="separator"]');
    expect(grip.exists()).toBe(true);
    const before = grip.attributes("aria-valuenow");
    await grip.trigger("pointerdown", { button: 0, pointerId: 1, clientX: 10, clientY: 10 });
    await grip.trigger("keydown", { key: "Escape" });
    expect({
      dragging: grip.element.closest(".handle")?.classList.contains("handle--dragging"),
      value: grip.attributes("aria-valuenow"),
    }).toEqual({ dragging: false, value: before });
  });
});
