/**
 * Palette Ctrl+K alignée sur 1.5-a (étude des parcours, X10 révisé au § 12, O13) : portée
 * « workspace / Tous les projets » changée par Tab sans quitter la palette, commandes après « > »
 * (exécuter le test de l'onglet actif, changer d'environnement, créer, importer) et bouton
 * « Rechercher… » en tête de la barre latérale.
 */
import { clearMocks } from "@tauri-apps/api/mocks";
import { flushPromises } from "@vue/test-utils";
import { afterEach, describe, expect, it } from "vitest";

import {
  type CommandContext,
  commandQuery,
  filterCommands,
  isCommandText,
  paletteCommands,
} from "@/lib/paletteCommands";
import { SEARCH_DELAY_MS } from "@/stores/search";

import type { FakeCore } from "../fakeCore";
import { BOUTIQUE, BOUTIQUE_TESTS } from "../fixtures";
import type { AppWrapper } from "../mountApp";
import { click, openProject } from "../workbench/helpers";

let app: AppWrapper | undefined;

afterEach(() => {
  app?.unmount();
  app = undefined;
  clearMocks();
  document.body.innerHTML = "";
});

const CONTEXT: CommandContext = {
  target: { projectId: "p", path: "Clients", name: "Clients", test: true, tab: true },
  project: {
    id: "p",
    name: "boutique-tests",
    active: "Local",
    environments: [
      { name: "Local", protected: false },
      { name: "Recette", protected: true },
    ],
  },
  workspaceId: "ws",
  news: 3,
};

describe("commandes de la palette (pur)", () => {
  it("« > » passe en mode commandes ; la suite filtre", () => {
    expect(isCommandText("> exec")).toBe(true);
    expect(isCommandText("  >")).toBe(true);
    expect(isCommandText("POST /orders")).toBe(false);
    expect(commandQuery(">  env  rec ")).toBe("env  rec");
  });

  it("liste ce que l'onglet actif permet, les environnements, puis les créations", () => {
    const commands = paletteCommands(CONTEXT);
    expect(commands.map((c) => [c.label, c.detail])).toEqual([
      ["Exécuter le test « Clients »", "boutique-tests · sur Local"],
      ["Environnement : Local", "boutique-tests · actif"],
      ["Environnement : Recette", "boutique-tests · protégé"],
      ["Gérer les environnements…", "boutique-tests"],
      ["Nouveau projet…", ""],
      ["Importer…", "dans boutique-tests ou un nouveau projet"],
      ["Catalogue des étapes", "3 nouveautés"],
    ]);
    expect(commands[0]?.action).toEqual({
      kind: "run",
      projectId: "p",
      path: "Clients",
      stay: true,
    });
    expect(commands.at(-2)?.action).toEqual({ kind: "import", projectId: "p", workspaceId: "ws" });
    expect(commands.at(-1)?.action).toEqual({ kind: "steps", projectId: "p" });
  });

  it("un dossier, ou le test d'une étape ouverte, s'exécute dans l'onglet du run", () => {
    const folder = paletteCommands({
      ...CONTEXT,
      target: { projectId: "p", path: "Commandes", name: "Commandes", test: false, tab: true },
    });
    expect(folder[0]?.label).toBe("Exécuter le dossier « Commandes »");
    expect(folder[0]?.action).toMatchObject({ stay: false });
    const step = paletteCommands({
      ...CONTEXT,
      target: { projectId: "p", path: "Clients", name: "Clients", test: true, tab: false },
    });
    expect(step[0]?.action).toMatchObject({ stay: false });
  });

  it("sans projet, seulement créer, importer et voir le catalogue", () => {
    const commands = paletteCommands({ target: null, project: null, workspaceId: null, news: 0 });
    expect(commands.map((c) => [c.label, c.detail])).toEqual([
      ["Nouveau projet…", ""],
      ["Importer…", "Bruno, OpenCollection, OpenAPI"],
      ["Catalogue des étapes", ""],
    ]);
  });

  it("filtre par mots, sans casse ni accents, et surligne", () => {
    const commands = paletteCommands(CONTEXT);
    expect(filterCommands(commands, "").length).toBe(commands.length);
    const shown = filterCommands(commands, "EXECUT");
    expect(shown.map((s) => s.command.label)).toEqual(["Exécuter le test « Clients »"]);
    expect(shown[0]?.parts).toEqual([
      { text: "Exécut", hit: true },
      { text: "er le test « Clients »", hit: false },
    ]);
    expect(filterCommands(commands, "env rec").map((s) => s.command.label)).toEqual([
      "Environnement : Recette",
    ]);
    expect(filterCommands(commands, "rien")).toEqual([]);
  });
});

function press(code: string, init: KeyboardEventInit = {}, target: EventTarget = window): void {
  const key = code.startsWith("Key") ? code.slice(3).toLowerCase() : code;
  target.dispatchEvent(new KeyboardEvent("keydown", { code, key, bubbles: true, ...init }));
}

async function openPalette(wrapper: AppWrapper): Promise<HTMLInputElement> {
  press("KeyK", { ctrlKey: true });
  await flushPromises();
  return wrapper.get<HTMLInputElement>(".palette__input").element;
}

async function type(wrapper: AppWrapper, text: string): Promise<void> {
  await wrapper.get(".palette__input").setValue(text);
  await new Promise((resolve) => setTimeout(resolve, SEARCH_DELAY_MS + 20));
  await flushPromises();
}

function commandLabels(wrapper: AppWrapper): string[] {
  return wrapper.findAll('.palette__hit[role="option"] .palette__label').map((l) => l.text());
}

function lastSearch(core: FakeCore): Record<string, unknown> | undefined {
  return core.calls.filter((c) => c.cmd === "search_query").at(-1)?.args;
}

describe("palette Ctrl+K (1.5-a)", () => {
  it("Tab change la portée sans quitter la palette ; un clic aussi (X10)", async () => {
    let core: FakeCore;
    ({ app, core } = await openProject());
    const input = await openPalette(app);
    const scopes = () =>
      app?.findAll(".palette__scope button").map((r) => [r.text(), r.attributes("aria-pressed")]);
    expect(scopes()).toEqual([
      ["Boutique", "true"],
      ["Tous les projets", "false"],
    ]);
    // La portée est dite au lecteur d'écran avec le champ.
    const hint = app.get(`#${input.getAttribute("aria-describedby") ?? ""}`).text();
    expect(hint).toContain("Boutique");

    await type(app, "lister");
    expect(lastSearch(core)).toMatchObject({ workspace: BOUTIQUE, text: "lister" });

    press("Tab", {}, input);
    await flushPromises();
    expect(document.activeElement).toBe(input);
    expect(scopes()?.[1]).toEqual(["Tous les projets", "true"]);
    expect(lastSearch(core)).toMatchObject({ workspace: null, text: "lister" });

    await app.findAll(".palette__scope button")[0]?.trigger("click");
    await flushPromises();
    expect(lastSearch(core)).toMatchObject({ workspace: BOUTIQUE });
    expect(scopes()?.[0]).toEqual(["Boutique", "true"]);
    // Une nouvelle ouverture repart du workspace.
    press("Escape", {}, input);
    await flushPromises();
    await openPalette(app);
    expect(scopes()?.[0]).toEqual(["Boutique", "true"]);
  });

  it("« > » liste les commandes ; Entrée exécute le test de l'onglet actif (O13)", async () => {
    let core: FakeCore;
    ({ app, core } = await openProject());
    await click(app, '.tree [role="treeitem"]', "Clients");
    expect(app.get(".zone__tab--active").text()).toContain("Clients");

    const input = await openPalette(app);
    await type(app, ">");
    expect(app.get(".palette__group-title").text()).toBe("Commandes");
    expect(commandLabels(app)).toEqual([
      "Exécuter le test « Clients »",
      "Environnement : Local",
      "Gérer les environnements…",
      "Nouveau projet…",
      "Importer…",
      "Catalogue des étapes",
    ]);
    expect(app.get(".palette__keys").text()).toContain("Entrée exécuter");
    // Les éléments du projet ne se mêlent pas aux commandes.
    expect(core.calls.filter((c) => c.cmd === "search_query")).toEqual([]);

    await type(app, "> exec");
    expect(commandLabels(app)).toEqual(["Exécuter le test « Clients »"]);
    expect(input.getAttribute("aria-activedescendant")).toBe(
      app.get('.palette__hit[aria-selected="true"]').attributes("id"),
    );
    press("Enter", {}, input);
    await flushPromises();
    expect(app.find(".palette").exists()).toBe(false);
    expect(core.calls.find((c) => c.cmd === "run_start")?.args).toMatchObject({
      project: BOUTIQUE_TESTS,
      folder: "Clients",
    });
  });

  it("« > env » change l'environnement du projet ; aucune commande le dit", async () => {
    let core: FakeCore;
    ({ app, core } = await openProject((core) => {
      core.workbench.envs.push({
        name: "Recette",
        color: "green",
        protected: false,
        variables: [],
        locals: [],
      });
    }));
    const input = await openPalette(app);
    await type(app, "> rien de tel");
    expect(app.get(".palette__empty").text()).toBe("Aucune commande pour « rien de tel ».");

    await type(app, "> env");
    expect(commandLabels(app)).toEqual([
      "Environnement : Local",
      "Environnement : Recette",
      "Gérer les environnements…",
    ]);
    press("ArrowDown", {}, input);
    await flushPromises();
    press("Enter", {}, input);
    await flushPromises();
    expect(core.calls.find((c) => c.cmd === "environment_select")?.args).toMatchObject({
      project: BOUTIQUE_TESTS,
      name: "Recette",
    });
    expect(app.get(".project__env .chip__name").text()).toBe("Recette");
  });

  it("« Rechercher… » en tête de la barre latérale ouvre la palette ; Échap rend le focus", async () => {
    ({ app } = await openProject());
    const button = app.get(".sidebar__search");
    expect(button.attributes("aria-label")).toBe("Rechercher, Ctrl+K");
    expect(button.get("kbd").text()).toBe("Ctrl+K");
    (button.element as HTMLElement).focus();
    await button.trigger("click");
    await flushPromises();
    const input = app.get<HTMLInputElement>(".palette__input").element;
    expect(document.activeElement).toBe(input);
    press("Escape", {}, input);
    await flushPromises();
    expect(app.find(".palette").exists()).toBe(false);
    expect(document.activeElement).toBe(button.element);
  });
});
