/**
 * Page d'une requête selon docs/plan-requete-allegee.md (RA1, RA3, RA12) et l'étude des parcours
 * (X1, X4, X8, X9 ; écrans 5.1-b, 4.2-b bis, 3.2-a, 3.3-0, 3.3-c) : ligne de titre et son ⋯, onglets
 * de l'envoi fixes par nature et leur ⋯, onglet gardé par requête, environnement montré seulement
 * quand la barre latérale ne le montre pas, « Envoyer » vers un environnement protégé, assertions
 * marquées ✓ ou ✕ à côté de la réponse, curseur dans la ligne ajoutée.
 */
import { clearMocks } from "@tauri-apps/api/mocks";
import { flushPromises, mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { afterEach, describe, expect, it } from "vitest";

import EnvironmentChip from "@/components/workbench/EnvironmentChip.vue";
import { carriesBody, defaultTab, editorTabs } from "@/lib/editorTabs";
import { useWindowsStore } from "@/stores/windows";
import { useWorkbenchStore } from "@/stores/workbench";

import { installFakeCore } from "../fakeCore";
import { linked } from "../fakeSync";
import { boutiqueSnapshot, BOUTIQUE_TESTS } from "../fixtures";
import { newRequest } from "../fakeWorkbench";
import type { AppWrapper } from "../mountApp";
import { click, openEditorTab, openProject, openResponseTab } from "./helpers";

let app: AppWrapper | undefined;

afterEach(() => {
  app?.unmount();
  app = undefined;
  clearMocks();
  document.body.innerHTML = "";
});

/** Libellés des onglets de l'envoi, sans leur compteur. */
function rowTabs(wrapper: AppWrapper): string[] {
  return wrapper.findAll(".editor__tab").map((t) => t.text().replace(/\s*\d+$/, ""));
}

/** Entrées du « ⋯ » des onglets de l'envoi. */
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

describe("onglets de l'envoi, fixes par nature (R3, RA3)", () => {
  it("règles d'affichage : ce qui part, puis ⋯ ; assertions et variables quand la réponse est ailleurs", () => {
    expect(editorTabs("request", { team: false })).toEqual({
      shown: ["params", "headers", "body", "auth"],
      more: ["settings", "data", "docs"],
    });
    // Une étape a son enchaînement (PT6) et ne lit jamais de jeu de données (T11) ; « Équipe » pour
    // un projet relié.
    expect(editorTabs("step", { team: true })).toEqual({
      shown: ["params", "headers", "body", "auth"],
      more: ["flow", "settings", "docs", "team"],
    });
    expect(editorTabs("endpoint", { team: false })).toEqual(editorTabs("request", { team: false }));
    // RA12 : la réponse dans sa fenêtre, ce qui la lit se règle ici.
    expect(editorTabs("request", { team: false, alone: true })).toEqual({
      shown: ["params", "headers", "body", "auth", "assertions", "variables"],
      more: ["settings", "data", "docs"],
    });
    const methods = ["GET", "POST", "PUT", "PATCH", "DELETE", "HEAD", "OPTIONS"] as const;
    expect(methods.filter(carriesBody)).toEqual(["POST", "PUT", "PATCH"]);
    expect(methods.map((m) => defaultTab(m))).toEqual([
      "params",
      "body",
      "body",
      "body",
      "params",
      "params",
      "params",
    ]);
  });

  it("une requête libre : quatre onglets ; Réglages, Données et Documentation dans ⋯", async () => {
    ({ app } = await openProject());
    await click(app, '[role="treeitem"]', "Santé");
    expect(rowTabs(app)).toEqual(["Paramètres", "En-têtes", "Corps", "Auth"]);
    expect(await moreItems(app)).toEqual(["Réglages", "Données", "Documentation"]);
    expect(app.get(".editor__more").attributes("aria-label")).toBe("Plus de sections");
    // Un onglet vide est estompé, jamais retiré ; l'onglet choisi ne l'est pas.
    const tab = (label: string) =>
      app?.findAll(".editor__tab").find((t) => t.text().startsWith(label));
    expect(tab("Corps")?.classes()).toContain("editor__tab--empty");
    expect(tab("Paramètres")?.classes()).not.toContain("editor__tab--empty");
  });

  it("un endpoint : ⋯ compte ses sections remplies ; la section choisie rejoint la rangée", async () => {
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
    expect(rowTabs(app)).toEqual(["Paramètres", "En-têtes", "Corps", "Auth"]);
    // Réglages et Documentation ont du contenu : ⋯ les compte.
    const more = app.get(".editor__more");
    expect(more.attributes("aria-label")).toBe("Plus de sections, dont 2 avec du contenu");
    expect(await moreItems(app)).toEqual(["Réglagesrempli", "Données", "Documentationrempli"]);
    await openEditorTab(app, "Réglages");
    expect(rowTabs(app)).toEqual(["Paramètres", "En-têtes", "Corps", "Auth", "Réglages"]);
    expect(app.get(".editor__tab[aria-selected='true']").text()).toBe("Réglages");
    // La rangée la montre : ⋯ ne la compte plus.
    expect(more.attributes("aria-label")).toBe("Plus de sections, dont 1 avec du contenu");
    // Quittée, elle retourne dans ⋯.
    await openEditorTab(app, "Corps");
    expect(rowTabs(app)).toEqual(["Paramètres", "En-têtes", "Corps", "Auth"]);
  });

  it("un projet relié : « Équipe » est dans ⋯, qui ne la compte pas comme une section remplie", async () => {
    ({ app } = await openProject((core) => {
      core.sync.views.set(BOUTIQUE_TESTS, linked(BOUTIQUE_TESTS));
    }));
    await click(app, '[role="treeitem"]', "Santé");
    expect(await moreItems(app)).toEqual(["Réglages", "Données", "Documentation", "Équipe"]);
    expect(app.get(".editor__more").attributes("aria-label")).toBe("Plus de sections");
  });

  it("X9 : l'onglet choisi est gardé quand on revient ; à défaut, Corps pour un POST", async () => {
    ({ app } = await openProject());
    await click(app, '[role="treeitem"]', "Créer");
    // « Créer » est un POST : Corps à la première ouverture.
    expect(app.get(".editor__tab[aria-selected='true']").text()).toBe("Corps");
    await openEditorTab(app, "En-têtes");
    await click(app, '[role="treeitem"]', "Santé");
    expect(app.get(".editor__tab[aria-selected='true']").text()).toBe("Paramètres");
    await click(app, '[role="treeitem"]', "Créer");
    expect(app.get(".editor__tab[aria-selected='true']").text()).toMatch(/^En-têtes/);
  });
});

describe("la méthode ouvre un corps prêt à remplir (RA4)", () => {
  const chosen = (wrapper: AppWrapper) => ({
    tab: wrapper.get(".editor__tab[aria-selected='true']").text().split(" ")[0],
    type: wrapper.find<HTMLSelectElement>(".body__type").exists()
      ? wrapper.get<HTMLSelectElement>(".body__type").element.value
      : null,
  });

  it("GET devient POST : « Corps » s'ouvre en JSON ; revenir à GET sans rien écrire rend tout", async () => {
    let core;
    ({ app, core } = await openProject());
    await click(app, '[role="treeitem"]', "Santé");
    await openEditorTab(app, "En-têtes");
    await app.get(".editor__method").setValue("POST");
    await flushPromises();
    expect(chosen(app)).toEqual({ tab: "Corps", type: "json" });
    expect(app.get<HTMLTextAreaElement>(".body__content").element.value).toBe("");
    // Une autre méthode qui porte un corps ne change rien à ce qui est ouvert.
    await app.get(".editor__method").setValue("PUT");
    await flushPromises();
    expect(chosen(app)).toEqual({ tab: "Corps", type: "json" });

    await app.get(".editor__method").setValue("GET");
    await flushPromises();
    expect(chosen(app).tab).toBe("En-têtes");
    expect(await useWorkbenchStore().saveAll()).toEqual([]);
    expect(core.workbench.requests.get("sante.yml")?.body.kind).toBe("none");
  });

  it("un corps écrit reste, quelle que soit la méthode choisie ensuite", async () => {
    let core;
    ({ app, core } = await openProject());
    await click(app, '[role="treeitem"]', "Santé");
    await app.get(".editor__method").setValue("PATCH");
    await flushPromises();
    await app.get(".body__content").setValue('{"nom": "Léa"}');
    await app.get(".editor__method").setValue("GET");
    await flushPromises();
    expect(chosen(app)).toEqual({ tab: "Corps", type: "json" });
    expect(await useWorkbenchStore().saveAll()).toEqual([]);
    expect(core.workbench.requests.get("sante.yml")?.body).toMatchObject({
      kind: "json",
      variants: [{ content: '{"nom": "Léa"}' }],
    });
  });

  it("un POST enregistré sans corps le reste : l'ouvrir n'écrit rien", async () => {
    let core;
    ({ app, core } = await openProject());
    await click(app, '[role="treeitem"]', "Créer");
    expect(chosen(app)).toEqual({ tab: "Corps", type: "none" });
    expect(core.calls.some((c) => c.cmd === "request_save")).toBe(false);
  });
});

describe("ligne de titre (X1, RA1, RA2)", () => {
  it("le dossier précède le titre ; étiquettes et ⋯ sur la même ligne, rien d'autre", async () => {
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
    expect(line.find(".editor__menu").exists()).toBe(true);
    // Tout est enregistré : rien ne le dit (Q4), l'état reste lisible sur la ligne.
    const state = line.get(".editor__state");
    expect(state.attributes("data-save")).toBe("saved");
    expect(state.text()).toBe("");
    // Plus de rangée Nom / Description / Étiquettes ni de fil d'Ariane.
    expect(app.find(".editor__meta").exists()).toBe(false);
    expect(app.find(".editor__crumbs").exists()).toBe(false);
  });

  it("R7 : l'environnement n'est là que si la barre latérale ne le montre pas", async () => {
    ({ app } = await openProject());
    await click(app, '[role="treeitem"]', "Santé");
    expect(app.find(".editor__title .chip").exists()).toBe(false);
    await useWindowsStore().toggleSidebar();
    await flushPromises();
    const chip = app.get(".editor__title .chip");
    expect(chip.classes()).toContain("chip--title");
    expect(chip.attributes("title")).toBe("Environnement du projet : Local");
  });

  it("un endpoint : le contrat précède le titre et « Délier » est dans le menu ⋯ (3.2-a, S6)", async () => {
    ({ app } = await openProject((core) => {
      core.workbench.requests.set("commande.yml", structuredClone(ORDER));
    }));
    await click(app, '[role="treeitem"]', "Créer une commande");
    const contract = app.get(".editor__title .editor__contract");
    // L'opération se lit dans l'adresse : elle reste dans l'infobulle et pour un lecteur d'écran.
    expect(contract.text()).toBe("contracts/commandes.yaml · POST /orders");
    expect(contract.get(".visually-hidden").text()).toBe("· POST /orders");
    expect(contract.attributes("title")).toBe(
      "Ouvrir le contrat (contracts/commandes.yaml) · POST /orders",
    );
    await app.get(".editor__menu").trigger("click");
    await flushPromises();
    expect(app.findAll('[role="menuitem"]').map((i) => i.text())).toEqual([
      // 3.2-c : une copie de l'endpoint entre dans un test.
      "Ajouter à un test▸",
      "Copier en cURLCtrl+Maj+C",
      "Ajouter une description",
      "Renommer",
      "Dupliquer",
      "Copier ou déplacer…",
      "Transférer vers les templates…",
      "Délier du contrat",
      "Mettre à la corbeille",
    ]);
  });

  it("une étape : sa place dans le test au menu ⋯ (PT6) ; « Renommer » met le curseur dans le titre", async () => {
    let core;
    ({ app, core } = await openProject());
    await click(app, '[role="treeitem"]', "Lister");
    await app.get(".editor__menu").trigger("click");
    await flushPromises();
    const labels = app
      .findAll('.menu__list > [role="menuitem"]')
      .map((i) => i.get(".menu__label").text());
    expect(labels).toEqual([
      "Copier en cURL",
      "Ajouter une description",
      "Étiquettes…",
      "Renommer",
      "Dupliquer",
      "Copier ou déplacer…",
      "Monter",
      "Descendre",
      "Déplacer vers",
      "Supprimer l'étape",
    ]);
    await click(app, '[role="menuitem"]', "Renommer");
    const title = app.get('input[aria-label="Nom de l\'étape"]');
    expect(document.activeElement).toBe(title.element);
    // « Supprimer l'étape » passe par le schéma du test, qui reconnecte ses voisines.
    await app.get(".editor__menu").trigger("click");
    await flushPromises();
    await click(app, '[role="menuitem"]', "Supprimer l'étape");
    expect(core.calls.find((c) => c.cmd === "flow_remove_step")?.args).toMatchObject({
      project: BOUTIQUE_TESTS,
      path: "Clients",
    });
    expect(core.workbench.requests.has("Clients/lister.yml")).toBe(false);
    expect(app.get(".toast").text()).toContain("Annuler");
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

describe("dans les onglets (5.1-b, X4, RA7, RA8, RA9)", () => {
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
    await openResponseTab(app, "Assertions");
    // Rien d'envoyé : la règle seule, sans marque.
    expect(app.findAll(".assertion")).toHaveLength(2);
    expect(app.find(".assertion__mark").exists()).toBe(false);
    await app.get(".editor__line").trigger("submit");
    await flushPromises();
    expect(app.findAll(".assertion__lead").map((m) => m.text())).toEqual([
      "✓Réussie au dernier envoi",
      "✕En échec au dernier envoi",
    ]);
    const [passed, failed] = app.findAll(".assertion");
    expect(passed?.classes()).toContain("assertion--ok");
    expect(failed?.classes()).toContain("assertion--ko");
    // Ce que le serveur a rendu est sous la ligne en échec, une fois.
    expect(failed?.get(".check__message").text()).toBe("reçu 200");
    expect(passed?.find(".check__failure").exists()).toBe(false);
  });

  it("« + Assertion » et « + Variable » mettent le curseur dans la ligne ajoutée ; un en-tête s'écrit dans la ligne prête", async () => {
    ({ app } = await openProject());
    await click(app, '[role="treeitem"]', "Santé");
    await openResponseTab(app, "Assertions");
    await click(app, ".assertions__add");
    const targets = app.findAll(".assertion__target");
    expect(document.activeElement).toBe(targets[targets.length - 1]?.element);

    // R5 : la dernière ligne du tableau est vide et prête, sans bouton d'ajout.
    await openEditorTab(app, "En-têtes");
    expect(app.findAll(".pairs__row")).toHaveLength(1);
    expect(app.find('.pairs__row--ready [aria-label="Nom, nouvelle ligne"]').exists()).toBe(true);
    expect(app.find(".editor__send button.button").exists()).toBe(false);

    await openResponseTab(app, "Variables");
    // X3 : sans variable, l'aide tient lieu d'état vide ; plus de note en bas de l'onglet.
    const hint = "les étapes suivantes du test la reçoivent";
    expect(app.get(".vars").text().replace(/\s+/g, " ")).toContain(hint);
    await click(app, ".vars__add");
    expect(document.activeElement).toBe(app.get(".vars__name").element);
    expect(app.get(".vars").text().replace(/\s+/g, " ")).not.toContain(hint);
  });
});
