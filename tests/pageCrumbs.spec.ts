/**
 * D'où vient une page (docs/plan-meme-barre.md, R1) : le dossier qui la range, ouvert d'un clic ; à la
 * racine, son projet, qui mène à son accueil. Une exécution montre ce qu'elle a joué.
 */
import { clearMocks } from "@tauri-apps/api/mocks";
import { flushPromises } from "@vue/test-utils";
import { afterEach, describe, expect, it } from "vitest";

import { useWorkbenchStore } from "@/stores/workbench";

import { newRequest } from "./fakeWorkbench";
import { BOUTIQUE_TESTS } from "./fixtures";
import type { AppWrapper } from "./mountApp";
import { click, openProject, runWholeProject } from "./workbench/helpers";

let app: AppWrapper | undefined;

afterEach(() => {
  app?.unmount();
  app = undefined;
  clearMocks();
  document.body.innerHTML = "";
});

function page(): AppWrapper {
  if (!app) throw new Error("application absente");
  return app;
}

/** Ce qu'écrit la barre de la page montrée : ce qui la range, puis son titre. */
function bar(): { from: string[]; title: string } {
  const shown = page().get(".zone .page-bar");
  const field = shown.find<HTMLInputElement>(".page-bar__title input");
  return {
    from: shown.findAll(".page-bar__crumb").map((crumb) => crumb.text()),
    title: field.exists() ? field.element.value : shown.get(".page-bar__title").text(),
  };
}

/** « Achats › Paiements › Rembourser », un test au fond de deux dossiers. */
async function openNested(): Promise<void> {
  const opened = await openProject((c) => {
    for (const folder of ["Achats", "Achats/Paiements", "Achats/Paiements/Rembourser"]) {
      c.workbench.folders.add(folder);
    }
    c.workbench.requests.set("Achats/Paiements/Rembourser/un.yml", newRequest("Un", { seq: 1 }));
  });
  app = opened.app;
}

describe("d'où vient une page", () => {
  it("un test vient de son dossier, qui s'ouvre d'un clic, puis du projet à la racine", async () => {
    await openNested();
    const workbench = useWorkbenchStore();
    await workbench.openTest(BOUTIQUE_TESTS, "Achats/Paiements/Rembourser");
    await flushPromises();
    expect(bar()).toEqual({ from: ["Paiements"], title: "Rembourser" });
    // Le chemin entier est en infobulle.
    expect(page().get(".zone .page-bar__crumb").attributes("title")).toBe("Achats/Paiements");

    await click(page(), ".zone .page-bar__crumb", "Paiements");
    expect(bar()).toEqual({ from: ["Achats"], title: "Paiements" });
    await click(page(), ".zone .page-bar__crumb", "Achats");
    expect(bar()).toEqual({ from: ["boutique-tests"], title: "Achats" });
    await click(page(), ".zone .page-bar__crumb", "boutique-tests");
    expect(page().find(".home-bar__title").text()).toBe("boutique-tests");
  });

  it("une exécution vient de ce qu'elle a joué ; tout le projet, de son projet", async () => {
    await openNested();
    const workbench = useWorkbenchStore();
    await workbench.runFolder(BOUTIQUE_TESTS, "Achats/Paiements");
    await flushPromises();
    expect(bar().from).toEqual(["Achats", "Paiements"]);
    await click(page(), ".zone .page-bar__crumb", "Paiements");
    expect(bar()).toEqual({ from: ["Achats"], title: "Paiements" });

    await runWholeProject();
    expect(bar().from).toEqual(["boutique-tests"]);
  });

  it("ce qui n'existe plus reste nommé, sans lien", async () => {
    await openNested();
    const workbench = useWorkbenchStore();
    await workbench.runFolder(BOUTIQUE_TESTS, "Clients");
    await flushPromises();
    expect(page().get(".zone .page-bar__crumb").element.tagName).toBe("BUTTON");
    await workbench.remove(BOUTIQUE_TESTS, "Clients", "Clients");
    await flushPromises();
    const crumb = page().get(".zone .page-bar__crumb");
    expect([crumb.text(), crumb.element.tagName]).toEqual(["Clients", "SPAN"]);
  });
});
