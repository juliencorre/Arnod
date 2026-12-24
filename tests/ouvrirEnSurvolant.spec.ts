/**
 * Ouvrir en s'arrêtant dessus (docs/plan-glisser-partout.md, GP6, R9) : pendant un glissé, une section,
 * un projet, un dossier ou un contrat repliés se déplient, un onglet en arrière-plan s'affiche. Sur le
 * faux cœur, l'horloge avancée à la main.
 */
import { clearMocks } from "@tauri-apps/api/mocks";
import { type DOMWrapper, flushPromises } from "@vue/test-utils";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { SPRING_DELAY_MS } from "@/composables/useSpringOpen";
import { useWindowsStore } from "@/stores/windows";

import { fileDrag, textFile } from "./fileDrag";
import { BOUTIQUE_TESTS } from "./fixtures";
import type { AppWrapper } from "./mountApp";
import { click, openCampaign, openRecette } from "./v7/campaignApp";
import { drag, dragData } from "./workbench/helpers";

let app: AppWrapper;

beforeEach(async () => {
  ({ app } = await openRecette());
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
});

afterEach(() => {
  vi.useRealTimers();
  app.unmount();
  clearMocks();
  document.body.innerHTML = "";
});

/** Ligne `name` du référentiel de tests. */
function line(name: string): DOMWrapper<Element> {
  const found = app
    .findAll(".tree .row")
    .find((row) => row.get('[role="treeitem"]').text().includes(name));
  if (!found) throw new Error(`ligne introuvable : ${name}`);
  return found;
}

const isOpen = (name: string): string | undefined =>
  line(name).get('[role="treeitem"]').attributes("aria-expanded");

/** Tête de la section `title` du projet ouvert. */
function section(title: string): DOMWrapper<Element> {
  const found = app.findAll(".section-head").find((head) => head.text().includes(title));
  if (!found) throw new Error(`section introuvable : ${title}`);
  return found;
}

const isFolded = (title: string): boolean =>
  section(title).classes().includes("section-head--closed");

/** Replie ce que porte `chevron`. */
async function fold(chevron: Pick<DOMWrapper<Element>, "trigger">): Promise<void> {
  await chevron.trigger("click");
  await flushPromises();
}

/** Saisit la ligne `name` du référentiel de tests : la donnée du glissé. */
async function grab(name: string) {
  const data = dragData();
  await drag(line(name).get('[role="treeitem"]').element, "dragstart", data);
  return data;
}

async function wait(ms: number): Promise<void> {
  vi.advanceTimersByTime(ms);
  await flushPromises();
}

/** S'arrête sur `target` assez longtemps. */
async function stopOn(target: Element, data: Awaited<ReturnType<typeof grab>>): Promise<void> {
  await drag(target, "dragover", data);
  await wait(SPRING_DELAY_MS);
}

describe("ce qui est replié s'ouvre quand on s'y arrête en glissant (GP6)", () => {
  it("un dossier du référentiel, pas avant le délai ; il le reste", async () => {
    await fold(line("commandes").get(".row__chevron"));
    expect(isOpen("commandes")).toBe("false");
    const data = await grab("Clients");
    await drag(line("commandes").element, "dragover", data);
    expect(line("commandes").attributes("data-spring")).toBe("");
    await wait(SPRING_DELAY_MS - 1);
    expect(isOpen("commandes")).toBe("false");
    // Le pointeur bouge sur la même ligne : le délai court toujours.
    await drag(line("commandes").get('[role="treeitem"]').element, "dragover", data);
    await wait(1);
    expect(isOpen("commandes")).toBe("true");
    expect(line("commandes").attributes("data-spring")).toBeUndefined();
    await drag(line("Clients").element, "dragend", data);
    expect(isOpen("commandes")).toBe("true");
  });

  it("une section, puis ce qu'elle contient", async () => {
    await fold(section("Exigences").get("button[aria-expanded]"));
    expect(isFolded("Exigences")).toBe(true);
    const data = await grab("Clients");
    await stopOn(section("Exigences").element, data);
    expect(isFolded("Exigences")).toBe(false);
    const folder = app.findAll(".reqs__item").find((item) => item.text() === "Sécurité");
    if (!folder) throw new Error("dossier introuvable");
    await stopOn(folder.element, data);
    expect(folder.get(".reqs__chevron").attributes("aria-expanded")).toBe("true");
  });

  it("un projet replié, une validation repliée", async () => {
    const validation = () => app.get(".camps__item > .camps__chevron");
    await fold(validation());
    const data = await grab("Clients");
    await stopOn(app.get(".camps__item").element, data);
    expect(validation().attributes("aria-expanded")).toBe("true");
    const project = app
      .findAll(".project__row")
      .find((row) => row.text().includes("boutique-tests"));
    if (!project) throw new Error("projet introuvable");
    const chevron = () => project.get("[aria-expanded]").attributes("aria-expanded");
    await fold(project.get(".project__chevron"));
    expect(chevron()).toBe("false");
    await stopOn(project.element, data);
    expect(chevron()).toBe("true");
  });

  it("un onglet en arrière-plan s'affiche : on y dépose plus loin", async () => {
    await openCampaign(app, "Smoke");
    await click(app, ".reqs__row--all", "Toutes les exigences");
    // L'ouverture suivante remplace l'aperçu : on garde les deux.
    const windows = useWindowsStore();
    for (const kind of ["campaign", "requirements"] as const) {
      await windows.openSelection(
        kind === "campaign"
          ? { kind, projectId: BOUTIQUE_TESTS, version: "boutique-v3", id: "smoke" }
          : { kind, projectId: BOUTIQUE_TESTS, folder: "" },
      );
    }
    await flushPromises();
    expect(app.find(".page.camp").exists()).toBe(false);
    const data = await grab("Clients");
    await stopOn(tab("Smoke").element, data);
    expect(app.find(".page.camp").exists()).toBe(true);
  });

  it("un fichier venu de l'explorateur aussi", async () => {
    await fold(line("commandes").get(".row__chevron"));
    await stopOn(line("commandes").element, fileDrag([textFile("contrat.yaml")]));
    expect(isOpen("commandes")).toBe("true");
  });
});

describe("rien ne s'ouvre sans s'y arrêter, ni pour un autre glissé (R9)", () => {
  it("passer dessus, ou quitter la fenêtre avant le délai", async () => {
    await fold(line("commandes").get(".row__chevron"));
    const data = await grab("Clients");
    await drag(line("commandes").element, "dragover", data);
    await wait(SPRING_DELAY_MS / 2);
    await drag(line("paiements").element, "dragover", data);
    await wait(SPRING_DELAY_MS);
    expect(isOpen("commandes")).toBe("false");
    // Quitter la fenêtre : le dernier élément survolé l'annonce, sans qu'un autre le soit.
    await drag(line("commandes").element, "dragover", data);
    await drag(line("commandes").element, "dragleave", data);
    await wait(SPRING_DELAY_MS);
    expect(isOpen("commandes")).toBe("false");
    // Lâcher, ou renoncer.
    await drag(line("commandes").element, "dragover", data);
    await drag(line("Clients").element, "dragend", data);
    await wait(SPRING_DELAY_MS);
    expect(isOpen("commandes")).toBe("false");
  });

  it("le dossier que l'on glisse ne s'ouvre pas sous lui-même", async () => {
    await fold(line("commandes").get(".row__chevron"));
    const data = await grab("commandes");
    await stopOn(line("commandes").element, data);
    expect(isOpen("commandes")).toBe("false");
    await drag(line("commandes").element, "dragend", data);
  });

  it("un texte, un onglet ou une valeur glissés n'ouvrent rien", async () => {
    await fold(line("commandes").get(".row__chevron"));
    const text = dragData();
    text.setData("text/plain", "commandes");
    await stopOn(line("commandes").element, text);
    expect(isOpen("commandes")).toBe("false");
  });
});

/** Onglet dont le titre contient `title`. */
function tab(title: string): DOMWrapper<Element> {
  const found = app.findAll(".zone__tab").find((t) => t.text().includes(title));
  if (!found) throw new Error(`onglet introuvable : ${title}`);
  return found;
}
