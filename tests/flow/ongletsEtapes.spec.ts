/**
 * Onglets et étapes d'un test (docs/plan-test-une-page.md, PT2, PT16, R2) : une requête ouverte qui
 * devient une étape rejoint la page de son test, et en ressort quand elle n'en est plus une, sans
 * perdre une frappe ; l'onglet du test répond de son schéma et de ses étapes ouvertes.
 */
import { clearMocks } from "@tauri-apps/api/mocks";
import { flushPromises } from "@vue/test-utils";
import { setActivePinia } from "pinia";
import { afterEach, describe, expect, it } from "vitest";

import { EVENTS } from "@/lib/ipc";
import { AUTOSAVE_MS, requestKey, useWorkbenchStore } from "@/stores/workbench";
import type { ContentTab, Flow, ProjectChange } from "@/types/ipc";

import type { FakeCore } from "../fakeCore";
import { newWindow, tab, zonesIn } from "../fakeWindows";
import { BOUTIQUE_TESTS } from "../fixtures";
import type { AppWrapper } from "../mountApp";
import { click, openProject, plainClients } from "../workbench/helpers";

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

const LISTER = "Clients/lister.yml";
const EDITED = "{{baseUrl}}/clients?actifs=1";

async function open(setup?: (core: FakeCore) => void): Promise<FakeCore> {
  let core: FakeCore;
  ({ app, core } = await openProject(setup));
  setActivePinia(app.vm.$.appContext.config.globalProperties.$pinia);
  return core;
}

/** Attend que l'enregistrement automatique soit passé. */
async function saved(): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, AUTOSAVE_MS + 50));
  await flushPromises();
}

/** Modification de l'arborescence faite dans une autre fenêtre. */
function elsewhere(core: FakeCore): Promise<void> {
  return core.emit(EVENTS.project, {
    projectId: BOUTIQUE_TESTS,
    scope: "tree",
    path: null,
    origin: "fenetre-autre",
    renamed: [],
    removed: [],
  } satisfies ProjectChange);
}

/** Onglets de la fenêtre principale, tels que le cœur les tient. */
function tabsOf(core: FakeCore): Pick<ContentTab, "content" | "step">[] {
  const root = core.windows.windows.find((w) => w.kind === "main")?.layout?.root;
  if (!root) throw new Error("fenêtre principale attendue");
  return zonesIn(root)
    .flatMap((zone) => zone.tabs)
    .map(({ content, step }) => (step ? { content, step } : { content }));
}

function writes(core: FakeCore): string[] {
  return core.calls.filter((c) => c.cmd === "request_save").map((c) => String(c.args.path));
}

describe("une requête ouverte devient une étape, ou cesse de l'être (R2)", () => {
  it("son onglet devient celui du test, la frappe en cours est gardée et écrite à sa place", async () => {
    const core = await open(plainClients);
    await click(page(), '[role="treeitem"]', "Lister");
    expect(tabsOf(core)).toEqual([
      { content: { kind: "request", projectId: BOUTIQUE_TESTS, path: LISTER } },
    ]);
    await page().get(".editor__url").setValue(EDITED);

    // Le sous-dossier retiré ailleurs, « Clients » devient un test dont « Lister » est une étape.
    core.workbench.folders.delete("Clients/Archives");
    await elsewhere(core);
    await flushPromises();

    expect(tabsOf(core)).toEqual([
      {
        content: { kind: "test", projectId: BOUTIQUE_TESTS, path: "Clients" },
        step: { kind: "request", path: LISTER },
      },
    ]);
    expect(page().get<HTMLInputElement>(".test__detail .editor__url").element.value).toBe(EDITED);
    await saved();
    expect(writes(core)).toEqual([LISTER]);
    expect(core.workbench.requests.get(LISTER)?.url).toBe(EDITED);
  });

  it("à l'inverse, la requête montrée qui n'est plus une étape reprend son onglet", async () => {
    const core = await open();
    await click(page(), '[role="treeitem"]', "Lister");
    expect(tabsOf(core)[0]?.content.kind).toBe("test");
    await page().get(".test__detail .editor__url").setValue(EDITED);

    // Un sous-dossier créé ailleurs : « Clients » n'est plus un test.
    core.workbench.folders.add("Clients/Archives");
    await elsewhere(core);
    await flushPromises();

    expect(tabsOf(core)).toEqual([
      { content: { kind: "request", projectId: BOUTIQUE_TESTS, path: LISTER } },
    ]);
    expect(page().get<HTMLInputElement>(".editor__url").element.value).toBe(EDITED);
    await saved();
    expect(writes(core)).toEqual([LISTER]);
  });
});

describe("l'onglet du test répond de ses étapes (PT16)", () => {
  /** Une condition après « Lister » : son schéma est écrit. */
  const FLOW: Flow = {
    onFailure: "stop",
    steps: [
      { id: "r:lister.yml", name: "", kind: "request", file: "lister.yml" },
      {
        id: "c",
        name: "Trouvée ?",
        kind: "condition",
        check: { target: "status", operator: "equals", value: 200 },
      },
      { id: "r:creer.yml", name: "", kind: "request", file: "creer.yml" },
    ],
  };

  const withFlow = (core: FakeCore): void => {
    core.workbench.flows.set("Clients", structuredClone(FLOW));
  };

  function answers(core: FakeCore): unknown[] {
    return core.calls.filter((c) => c.cmd === "window_quit_ready").map((c) => c.args.saved);
  }

  it("● tant qu'une étape ou le schéma n'est pas enregistré, puis plus rien", async () => {
    await open(withFlow);
    await click(page(), '[role="treeitem"]', "Lister");
    expect(page().find(".zone__dirty").exists()).toBe(false);
    await page().get(".test__detail .editor__url").setValue(EDITED);
    expect(page().find(".zone__dirty").exists()).toBe(true);
    await saved();
    expect(page().find(".zone__dirty").exists()).toBe(false);

    await click(page(), ".step__row", "Trouvée ?");
    await page().get(".def__value").setValue("404");
    expect(page().find(".zone__dirty").exists()).toBe(true);
    await saved();
    expect(page().find(".zone__dirty").exists()).toBe(false);
  });

  it("une étape ajoutée ou retirée garde l'onglet : l'aperçu devient permanent (lot F, R3)", async () => {
    const core = await open();
    const preview = (): boolean => page().find(".zone__tab--preview").exists();
    await click(page(), '[role="treeitem"]', "Clients");
    expect(preview()).toBe(true);
    await click(page(), ".add__request");
    expect(preview()).toBe(false);
    // La requête suivante ouverte en aperçu ne remplace donc pas le test.
    await click(page(), '[role="treeitem"]', "Santé");
    expect(tabsOf(core).map((t) => t.content.kind)).toEqual(["test", "request"]);
  });

  it("◐ pendant l'envoi d'une de ses étapes", async () => {
    const core = await open();
    await click(page(), '[role="treeitem"]', "Lister");
    const release = core.holdNext("request_send");
    await click(page(), ".editor button", "Envoyer");
    expect(page().find(".zone__running").exists()).toBe(true);
    release();
    await flushPromises();
    expect(page().find(".zone__running").exists()).toBe(false);
  });

  it("quitter enregistre le schéma ; un refus garde Arnod ouvert et le dit", async () => {
    const core = await open(withFlow);
    await click(page(), '[role="treeitem"]', "Clients");
    await click(page(), ".step__row", "Trouvée ?");
    await page().get(".def__value").setValue("404");
    core.failNext("flow_save", { kind: "io", message: "Disque plein." });
    await core.emit(EVENTS.quit, null);
    await flushPromises();
    expect(answers(core)).toEqual([false]);
    expect(page().get(".toast").text()).toContain("Le schéma de « Clients » n'est pas enregistré");

    await core.emit(EVENTS.quit, null);
    await flushPromises();
    expect(answers(core)).toEqual([false, true]);
    expect(core.workbench.flows.get("Clients")?.steps[1]).toMatchObject({
      check: { value: 404 },
    });
  });

  it("« Déplacer vers » une autre fenêtre s'arrête si une étape ne peut pas être enregistrée (R6)", async () => {
    const other = newWindow("content", [
      tab({ kind: "request", projectId: BOUTIQUE_TESTS, path: "sante.yml" }),
    ]);
    const core = await open((c) => {
      c.windows.windows.push(other);
    });
    await click(page(), '[role="treeitem"]', "Lister");
    // Un secret en clair attend un choix : la requête n'est pas enregistrable.
    await click(page(), ".editor__tab", "Auth");
    await page().get(".auth select").setValue("bearer");
    await page().get('.auth input[type="text"]').setValue("eyJhbGciOi.xyz");
    await saved();
    const move = async (): Promise<void> => {
      await page().get(".zone__tab-button").trigger("contextmenu");
      await flushPromises();
      await click(page(), '[role="menuitem"]', "Déplacer vers");
      await click(page(), '.menu__list--sub [role="menuitem"]', "Fenêtre");
    };
    await move();
    expect(core.commands()).not.toContain("layout_move");
    expect(page().get(".toast").text()).toContain("« Lister » n'est pas enregistrée");

    const editor = useWorkbenchStore().editors[requestKey(BOUTIQUE_TESTS, LISTER)];
    if (editor?.draft) editor.draft.auth.type = "none";
    await saved();
    await move();
    expect(core.commands()).toContain("layout_move");
  });
});

describe("le focus reste où il est (AC2)", () => {
  it("une diffusion des fenêtres sans changement d'onglet ne le prend pas", async () => {
    const core = await open();
    await click(page(), '[role="treeitem"]', "Lister");
    const active = document.activeElement;
    if (active instanceof HTMLElement) active.blur();
    expect(document.activeElement).toBe(document.body);
    await core.emitWindows();
    await flushPromises();
    expect(document.activeElement).toBe(document.body);
  });
});
