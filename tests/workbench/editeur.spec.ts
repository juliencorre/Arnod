/**
 * Éditeur d'une requête selon l'étude des parcours (X1, X4, X8, X9 ; écrans 5.1-b, 4.2-b bis,
 * 3.2-a, 3.3-0, 3.3-c) : ligne de titre, onglets fixes par nature et « Plus ▾ », onglet gardé par
 * onglet de zone, pastille d'environnement, « Envoyer » vers un environnement protégé, assertions
 * marquées ✓ ou ✕, curseur dans la ligne ajoutée.
 */
import { clearMocks } from "@tauri-apps/api/mocks";
import { flushPromises, mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { afterEach, describe, expect, it } from "vitest";

import EnvironmentChip from "@/components/workbench/EnvironmentChip.vue";
import { defaultTab, editorTabs } from "@/lib/editorTabs";
import { useWorkbenchStore } from "@/stores/workbench";

import { installFakeCore } from "../fakeCore";
import { boutiqueSnapshot, BOUTIQUE_TESTS } from "../fixtures";
import { newRequest } from "../fakeWorkbench";
import type { AppWrapper } from "../mountApp";
import { click, openEditorTab, openProject } from "./helpers";

let app: AppWrapper | undefined;

afterEach(() => {
  app?.unmount();
  app = undefined;
  clearMocks();
  document.body.innerHTML = "";
});

/** Libellés des onglets de la rangée, sans leur compteur. */
function rowTabs(wrapper: AppWrapper): string[] {
  return wrapper.findAll(".editor__tab").map((t) => t.text().replace(/\s*\d+$/, ""));
}

/** Entrées du menu « Plus ▾ ». */
async function moreItems(wrapper: AppWrapper): Promise<string[]> {
  await wrapper.get(".editor__more").trigger("click");
  await flushPromises();
  const items = wrapper.findAll('[role="menuitem"]').map((i) => i.text());
  await wrapper.get(".editor__more").trigger("click");
  await flushPromises();
  return items;
}

const ORDER = newRequest("Créer une commande", {
  method: "POST",
  url: "{{baseUrl}}/orders",
  contract: { file: "contracts/commandes.yaml", operation: "POST /orders" },
  docs: "Crée une commande.",
});

describe("onglets fixes par nature (X1)", () => {
  it("règles d'affichage : six onglets par nature, le reste dans « Plus ▾ », Corps pour un POST", () => {
    expect(editorTabs("request", false)).toEqual({
      shown: ["params", "body", "headers", "auth", "assertions", "variables"],
      more: ["settings", "data", "docs"],
    });
    expect(editorTabs("step", true)).toEqual({
      shown: ["params", "body", "headers", "auth", "assertions", "variables"],
      more: ["settings", "docs", "team"],
    });
    expect(editorTabs("endpoint", false)).toEqual({
      shown: ["params", "body", "headers", "auth", "assertions", "docs"],
      more: ["settings", "data", "variables"],
    });
    expect(["GET", "POST", "PUT", "PATCH", "DELETE"].map((m) => defaultTab(m as "GET"))).toEqual([
      "params",
      "body",
      "body",
      "body",
      "params",
    ]);
  });

  it("une requête libre : Variables visible, Réglages, Données et Docs dans « Plus ▾ »", async () => {
    ({ app } = await openProject());
    await click(app, '[role="treeitem"]', "Santé");
    expect(rowTabs(app)).toEqual([
      "Paramètres",
      "Corps",
      "En-têtes",
      "Auth",
      "Assertions",
      "Variables",
    ]);
    expect(await moreItems(app)).toEqual(["Réglages", "Données", "Docs"]);
    // Un onglet vide est estompé, jamais retiré ; un onglet rempli ne l'est pas.
    const tab = (label: string) =>
      app?.findAll(".editor__tab").find((t) => t.text().startsWith(label));
    expect(tab("Corps")?.classes()).toContain("editor__tab--empty");
    expect(tab("Assertions")?.classes()).not.toContain("editor__tab--empty");
  });

  it("un endpoint : Docs visible ; « Plus ▾ » compte ses onglets remplis ; l'onglet choisi rejoint la rangée", async () => {
    ({ app } = await openProject((core) => {
      core.workbench.requests.set(
        "commande.yml",
        newRequest("Créer une commande", {
          ...ORDER,
          settings: { timeoutMs: 5000, followRedirects: null, maxRedirects: null, encodeUrl: null },
        }),
      );
    }));
    await click(app, '[role="treeitem"]', "Créer une commande");
    expect(rowTabs(app)).toEqual(["Paramètres", "Corps", "En-têtes", "Auth", "Assertions", "Docs"]);
    // Réglages a du contenu : « Plus » le compte.
    expect(app.get(".editor__more").attributes("aria-label")).toBe(
      "Plus de sections, dont 1 avec du contenu",
    );
    expect(await moreItems(app)).toEqual(["Réglagesrempli", "Données", "Variables"]);
    await openEditorTab(app, "Réglages");
    expect(rowTabs(app)).toEqual([
      "Paramètres",
      "Corps",
      "En-têtes",
      "Auth",
      "Assertions",
      "Docs",
      "Réglages",
    ]);
    expect(app.get(".editor__tab[aria-selected='true']").text()).toBe("Réglages");
  });

  it("X9 : l'onglet choisi est gardé quand on revient ; à défaut, Corps pour un POST", async () => {
    ({ app } = await openProject());
    await click(app, '[role="treeitem"]', "Créer");
    // « Créer » est un POST : Corps à la première ouverture.
    expect(app.get(".editor__tab[aria-selected='true']").text()).toBe("Corps");
    await click(app, ".editor__tab", "Assertions");
    await click(app, '[role="treeitem"]', "Santé");
    expect(app.get(".editor__tab[aria-selected='true']").text()).toBe("Paramètres");
    // Changer de méthode ne change pas l'onglet retenu.
    await app.get(".editor__method").setValue("POST");
    expect(app.get(".editor__tab[aria-selected='true']").text()).toBe("Paramètres");
    await click(app, '[role="treeitem"]', "Créer");
    expect(app.get(".editor__tab[aria-selected='true']").text()).toMatch(/^Assertions/);
    // Enregistrée ici : sinon l'enregistrement automatique, encore attendu, écrirait « Santé » en
    // POST dans le faux cœur du test suivant.
    expect(await useWorkbenchStore().saveAll()).toEqual([]);
  });
});

describe("ligne de titre (X1, X8)", () => {
  it("le dossier précède le titre ; étiquettes, pastille, état et ⋯ sur la même ligne", async () => {
    ({ app } = await openProject((core) => {
      // Un dossier qui en range un autre n'est pas un test : sa requête n'est pas une étape.
      core.workbench.folders.add("Admin");
      core.workbench.folders.add("Admin/Archives");
      core.workbench.requests.set("Admin/purge.yml", newRequest("Purger", { tags: ["lent"] }));
    }));
    await click(app, '[role="treeitem"]', "Purger");
    const line = app.get(".editor__title");
    expect(line.get(".editor__folder").text()).toBe("Admin");
    expect(line.get(".editor__sep").text()).toBe("›");
    expect(line.findAll(".tag").map((t) => t.text().replace("×", "").trim())).toEqual(["lent"]);
    expect(line.find('[aria-label="Ajouter une étiquette"]').exists()).toBe(true);
    const chip = line.get(".chip");
    expect(chip.classes()).toContain("chip--title");
    expect(chip.attributes("title")).toBe("Environnement du projet : Local");
    expect(line.get(".editor__saved").text()).toBe("✓ Enregistré");
    expect(line.find(".editor__menu").exists()).toBe(true);
    // Plus de rangée Nom / Description / Étiquettes ni de fil d'Ariane.
    expect(app.find(".editor__meta").exists()).toBe(false);
    expect(app.find(".editor__crumbs").exists()).toBe(false);
  });

  it("un endpoint : le contrat précède le titre et « Délier » est dans le menu ⋯ (3.2-a, S6)", async () => {
    ({ app } = await openProject((core) => {
      core.workbench.requests.set("commande.yml", structuredClone(ORDER));
    }));
    await click(app, '[role="treeitem"]', "Créer une commande");
    expect(app.get(".editor__title .editor__contract").text()).toBe(
      "contracts/commandes.yaml · POST /orders",
    );
    await app.get(".editor__menu").trigger("click");
    await flushPromises();
    expect(app.findAll('[role="menuitem"]').map((i) => i.text())).toEqual([
      "Ajouter une description",
      "Renommer",
      "Dupliquer",
      "Copier ou déplacer…",
      // 3.2-c, 3.2-d : le transfert d'un endpoint part de son menu ⋯.
      "Transférer au référentiel de tests…",
      "Transférer vers les templates…",
      "Délier du contrat",
      "Mettre à la corbeille",
    ]);
  });

  it("une étape : « Ajouter une étape » au menu ⋯ ; « Renommer » met le curseur dans le titre", async () => {
    let core;
    ({ app, core } = await openProject());
    await click(app, '[role="treeitem"]', "Lister");
    await app.get(".editor__menu").trigger("click");
    await flushPromises();
    const labels = app.findAll('[role="menuitem"]').map((i) => i.text());
    expect(labels.slice(0, 3)).toEqual([
      "Ajouter une description",
      "Ajouter une étape",
      "Renommer",
    ]);
    await click(app, '[role="menuitem"]', "Renommer");
    const title = app.get('input[aria-label="Nom de la requête"]');
    expect(document.activeElement).toBe(title.element);
    await app.get(".editor__menu").trigger("click");
    await flushPromises();
    await click(app, '[role="menuitem"]', "Ajouter une étape");
    expect(core.calls.find((c) => c.cmd === "tree_add_step")?.args).toMatchObject({
      project: BOUTIQUE_TESTS,
      test: "Clients",
    });
  });

  it("une description existante est sous le titre ; Échap rend le texte d'avant", async () => {
    ({ app } = await openProject((core) => {
      core.workbench.requests.set(
        "sante.yml",
        newRequest("Santé", { description: "Le service répond." }),
      );
    }));
    await click(app, '[role="treeitem"]', "Santé");
    const description = app.get(".editor__description");
    expect((description.element as HTMLInputElement).value).toBe("Le service répond.");
    await description.trigger("focus");
    await description.setValue("Autre");
    await description.trigger("keydown", { key: "Escape" });
    expect((description.element as HTMLInputElement).value).toBe("Le service répond.");
    // Elle existe : « Ajouter une description » n'est pas au menu.
    await app.get(".editor__menu").trigger("click");
    await flushPromises();
    expect(app.findAll('[role="menuitem"]').map((i) => i.text())).not.toContain(
      "Ajouter une description",
    );
  });
});

describe("pastille d'environnement de la ligne de titre (X8, Q13)", () => {
  it("variante de titre bordée ; réduite, le carré de couleur seul, le nom dans son nom accessible", async () => {
    setActivePinia(createPinia());
    installFakeCore(boutiqueSnapshot());
    await useWorkbenchStore().loadProject(BOUTIQUE_TESTS);
    const chip = mount(EnvironmentChip, {
      props: { projectId: BOUTIQUE_TESTS, variant: "title", reduced: true },
      attachTo: document.body,
    });
    const button = chip.get("button.chip");
    expect(button.classes()).toEqual(expect.arrayContaining(["chip--title", "chip--reduced"]));
    expect(button.find(".chip__name").exists()).toBe(false);
    expect(button.find(".chip__swatch").exists()).toBe(true);
    expect(button.attributes("aria-label")).toContain("Local");
    expect(button.attributes("title")).toBe("Environnement du projet : Local");
    await chip.setProps({ reduced: false });
    expect(button.get(".chip__name").text()).toBe("Local");
    chip.unmount();
  });
});

describe("« Envoyer » vers un environnement protégé (X8, 3.3-c)", () => {
  it("porte le cadenas et se nomme « Envoyer vers <nom> » ; la confirmation reste", async () => {
    let core;
    ({ app, core } = await openProject((c) => {
      const local = c.workbench.envs[0];
      if (local) local.protected = true;
      c.workbench.nextSend = { kind: "protectedEnvironment", message: "Environnement protégé." };
    }));
    await click(app, '[role="treeitem"]', "Santé");
    const send = app.get('.editor__line button[type="submit"]');
    expect(send.attributes("aria-label")).toBe("Envoyer vers Local");
    expect(send.find(".lock").exists()).toBe(true);
    expect(send.text()).toBe("Envoyer");
    await app.get(".editor__line").trigger("submit");
    await flushPromises();
    expect(app.find("dialog[open]").exists()).toBe(true);
    expect(core.calls.filter((c) => c.cmd === "request_send")[0]?.args.confirmed).toBe(false);
  });

  it("un environnement ordinaire : « Envoyer », sans cadenas", async () => {
    ({ app } = await openProject());
    await click(app, '[role="treeitem"]', "Santé");
    const send = app.get('.editor__line button[type="submit"]');
    expect(send.attributes("aria-label")).toBeUndefined();
    expect(send.find(".lock").exists()).toBe(false);
  });
});

describe("dans les onglets (5.1-b, X4)", () => {
  it("chaque assertion est marquée ✓ ou ✕ d'après le dernier envoi, jamais par la couleur seule", async () => {
    ({ app } = await openProject((c) => {
      c.workbench.requests.set(
        "sante.yml",
        newRequest("Santé", {
          assertions: [
            {
              id: "a0",
              target: "responseTime",
              operator: "lessThan",
              value: 500,
              origin: "default",
              enabled: true,
            },
            {
              id: "a1",
              target: "status",
              operator: "equals",
              value: 201,
              origin: "manual",
              enabled: true,
            },
          ],
        }),
      );
      c.workbench.nextSend = {
        ...c.workbench.nextSend,
        assertions: [
          {
            id: "a0",
            target: "responseTime",
            passed: true,
            message: null,
            actual: "45",
            ignored: false,
          },
          {
            id: "a1",
            target: "status",
            passed: false,
            message: "reçu 200",
            actual: "200",
            ignored: false,
          },
        ],
        passed: false,
      };
    }));
    await click(app, '[role="treeitem"]', "Santé");
    await click(app, ".editor__tab", "Assertions");
    expect(app.findAll(".assertion__mark").map((m) => m.text())).toEqual(["", ""]);
    await app.get(".editor__line").trigger("submit");
    await flushPromises();
    const marks = app.findAll(".assertion__mark");
    expect(marks.map((m) => m.text())).toEqual([
      "✓Réussie au dernier envoi",
      "✕En échec au dernier envoi",
    ]);
    expect(marks[1]?.classes()).toContain("assertion__mark--ko");
  });

  it("« + Assertion », « + En-tête » et « + Variable » mettent le curseur dans la ligne ajoutée", async () => {
    ({ app } = await openProject());
    await click(app, '[role="treeitem"]', "Santé");
    await click(app, ".editor__tab", "Assertions");
    await click(app, ".assertions__add");
    const targets = app.findAll(".assertion__target");
    expect(document.activeElement).toBe(targets[targets.length - 1]?.element);

    await click(app, ".editor__tab", "En-têtes");
    await click(app, ".pairs__add", "+ En-tête");
    expect(document.activeElement).toBe(app.get('[aria-label="Nom, ligne 1"]').element);

    await click(app, ".editor__tab", "Variables");
    // X3 : sans variable, l'aide tient lieu d'état vide ; plus de note en bas de l'onglet.
    expect(app.get(".editor__panel").text()).toContain("les étapes suivantes du test la reçoivent");
    expect(app.find(".vars__note").exists()).toBe(false);
    await click(app, ".editor__panel button", "+ Variable");
    expect(document.activeElement).toBe(app.get(".vars__name").element);
    expect(app.get(".editor__panel").text()).not.toContain(
      "les étapes suivantes du test la reçoivent",
    );
  });
});
