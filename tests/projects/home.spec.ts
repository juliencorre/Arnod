/**
 * Accueil d'un projet (docs/plan-accueil-du-projet.md, PA1 à PA8 ; 1.2-d à d septies) : un clic sur le
 * nom du projet le montre, une adresse ou une commande collée y devient un test, ce qui est à corriger
 * s'ouvre sur l'étape fautive et se relance sur place, un contrat glissé rejoint le projet.
 */
import { clearMocks } from "@tauri-apps/api/mocks";
import { flushPromises } from "@vue/test-utils";
import { afterEach, describe, expect, it, vi } from "vitest";

import { useWindowsStore } from "@/stores/windows";
import { useWorkbenchStore } from "@/stores/workbench";
import type { ContentRef } from "@/types/ipc";

import type { FakeCore } from "../fakeCore";
import { replayed, seedHome, TO_FIX } from "../fakeHome";
import { zonesIn } from "../fakeWindows";
import { newRequest } from "../fakeWorkbench";
import { AUTH_SSO, BOUTIQUE_TESTS, boutiqueSnapshot } from "../fixtures";
import type { AppWrapper } from "../mountApp";
import { click, drag, dragData, openProject } from "../workbench/helpers";

let app: AppWrapper;
let core: FakeCore;

afterEach(async () => {
  await useWorkbenchStore().saveAll();
  app.unmount();
  clearMocks();
  document.body.innerHTML = "";
});

/** Projet de l'écran 1.2-d ter, sur son accueil. */
async function home(setup?: (core: FakeCore) => void): Promise<void> {
  ({ app, core } = await openProject((c) => {
    c.workbench.folders.clear();
    c.workbench.requests.clear();
    seedHome(c);
    setup?.(c);
  }));
}

function text(selector: string): string {
  return app.get(selector).text().replace(/\s+/g, " ");
}

/** « nom | détail | date » de chaque ligne d'une liste. */
function rows(title: string): string[] {
  const list = app
    .findAll(".home-list")
    .find((section) => section.get(".home-list__title").text().startsWith(title));
  return (list?.findAll(".home-list__open") ?? []).map((row) =>
    [".home-list__name", ".home-list__detail", ".home-list__when"]
      .map((part) => row.get(part).text())
      .join(" | "),
  );
}

/** Contenus ouverts dans la fenêtre principale, et ceux qui sont en aperçu. */
function tabs(): { contents: ContentRef[]; previews: ContentRef[] } {
  const root = core.windows.windows[0]?.layout?.root;
  const all = root ? zonesIn(root).flatMap((zone) => zone.tabs) : [];
  return {
    contents: all.map((tab) => tab.content),
    previews: all.filter((tab) => tab.preview).map((tab) => tab.content),
  };
}

const HOME: ContentRef = { kind: "home", projectId: BOUTIQUE_TESTS };

describe("un clic sur le projet montre son accueil (PA1)", () => {
  it("à la place de la zone vide, sans ouvrir d'onglet", async () => {
    await home();
    expect(text("main h1")).toBe("boutique-tests");
    await click(app, "aside .project__main", "boutique-tests");
    expect(tabs().contents).toEqual([]);
    expect(app.get("main h1").classes()).not.toContain("visually-hidden");
  });

  it("dans un onglet en aperçu dès qu'il y en a d'autres ; le double-clic le garde", async () => {
    await home();
    await useWorkbenchStore().openTest(BOUTIQUE_TESTS, "Clients/Client inconnu");
    await flushPromises();
    expect(app.find(".home").exists()).toBe(false);

    await click(app, "aside .project__main", "boutique-tests");
    expect(tabs().previews).toEqual([HOME]);
    expect(app.get(".zone__tab--active .zone__name").text()).toBe("boutique-tests");
    // La fenêtre a déjà son titre principal : celui de la page est au-dessous.
    expect(text(".home h2")).toBe("boutique-tests");
    // Un second clic ne l'ouvre pas deux fois.
    await click(app, "aside .project__main", "boutique-tests");
    expect(tabs().contents.filter((content) => content.kind === "home")).toHaveLength(1);

    const name = app
      .findAll("aside .project__main")
      .find((button) => button.text() === "boutique-tests");
    await name?.trigger("dblclick");
    await flushPromises();
    expect(tabs()).toMatchObject({ previews: [], contents: [{ kind: "test" }, HOME] });
  });

  it("« Ouvrir le projet » du menu ⋯ l'ouvre à demeure", async () => {
    await home();
    await useWorkbenchStore().openTest(BOUTIQUE_TESTS, "Clients/Client inconnu");
    await click(app, `[aria-label="Plus d'actions sur boutique-tests"]`);
    await click(app, 'aside [role="menuitem"]', "Ouvrir le projet");
    expect(tabs()).toMatchObject({ previews: [], contents: [{ kind: "test" }, HOME] });
  });

  it("une carte rouvre le projet là où il en était, un autre sur son accueil", async () => {
    await home();
    const windows = useWindowsStore();
    await useWorkbenchStore().openTest(BOUTIQUE_TESTS, "Clients/Client inconnu");
    const { useProjectActions } = await import("@/composables/useProjectActions");
    const { openProject: reopen } = app.vm.$.appContext.app.runWithContext(useProjectActions);
    await reopen(BOUTIQUE_TESTS, null);
    expect(windows.activeTab?.content.kind).toBe("test");
    await reopen(AUTH_SSO, null);
    expect(windows.activeTab?.content).toEqual({ kind: "home", projectId: AUTH_SSO });
    expect(windows.activeTab?.preview).toBe(true);
  });
});

describe("barre de l'accueil (PA2)", () => {
  async function menu(): Promise<string[]> {
    await click(app, ".home-bar__more");
    return app.findAll('.home-bar [role="menuitem"]').map((item) => item.text());
  }

  it("un seul bouton plein, « + Nouveau test » ; le reste sous « ⋯ »", async () => {
    await home();
    const filled = app.findAll(".home__page .button--primary").map((b) => b.text());
    expect(filled).toEqual(["+ Nouveau test"]);
    expect(await menu()).toEqual([
      "Ajouter un contrat…",
      "Importer…",
      "Nouvel environnement…",
      "Partager avec l'équipe…",
    ]);

    await click(app, '.home-bar [role="menuitem"]', "Ajouter un contrat…");
    expect(app.findAll("dialog[open]")).toHaveLength(1);
    await click(app, "dialog[open] button", "Annuler");
    await menu();
    await click(app, '.home-bar [role="menuitem"]', "Importer…");
    expect(text("dialog[open] h2")).toBe("Importer");
    await click(app, "dialog[open] button", "Annuler");
    await menu();
    await click(app, '.home-bar [role="menuitem"]', "Nouvel environnement…");
    expect(text("dialog[open] h2")).toBe("Nouvel environnement");
    await click(app, "dialog[open] button", "Annuler");

    await click(app, ".home-bar .button--primary", "+ Nouveau test");
    expect(core.calls.find((c) => c.cmd === "tree_create_test")?.args).toMatchObject({
      project: BOUTIQUE_TESTS,
      parent: "",
    });
  });

  it("« Dernier run » dès qu'il y en a un, « Nouvelle campagne… » dès qu'il y a un produit (R6)", async () => {
    await home((c) => {
      c.recette.products[BOUTIQUE_TESTS] = [{ id: "boutique", name: "Boutique", versions: [] }];
    });
    await replayed(core, { "Clients/Client inconnu": "passed" });
    await flushPromises();
    expect((await menu()).slice(0, 2)).toEqual(["Dernier run", "Nouvelle campagne…"]);
    await click(app, '.home-bar [role="menuitem"]', "Nouvelle campagne…");
    expect(app.find("dialog[open]").exists()).toBe(true);
    await click(app, "dialog[open] button", "Annuler");
    await menu();
    await click(app, '.home-bar [role="menuitem"]', "Dernier run");
    expect(tabs().contents).toEqual([{ kind: "run", projectId: BOUTIQUE_TESTS }]);
  });
});

describe("coller une adresse ou une commande cURL (PA3)", () => {
  async function paste(value: string): Promise<void> {
    await app.get(".paste__input").setValue(value);
    await app.get(".paste").trigger("submit");
    await flushPromises();
  }

  it("crée le test à la racine, l'ouvre et envoie son étape", async () => {
    await home();
    expect(app.get(".paste button[type=submit]").attributes("disabled")).toBeDefined();
    await paste("  https://api.boutique.dev/orders/42  ");

    expect(core.calls.find((c) => c.cmd === "tree_create_from_text")?.args).toEqual({
      project: BOUTIQUE_TESTS,
      text: "https://api.boutique.dev/orders/42",
      environment: "Local",
    });
    const test = "GET orders 42";
    expect(tabs().contents).toEqual([
      expect.objectContaining({ kind: "test", projectId: BOUTIQUE_TESTS, path: test }),
    ]);
    const step = `${test}/get-orders-42.yml`;
    expect(core.workbench.requests.get(step)?.url).toBe("https://api.boutique.dev/orders/42");
    expect(core.calls.find((c) => c.cmd === "request_send")?.args).toMatchObject({ path: step });
    expect(app.find(".toast").exists()).toBe(false);
  });

  it("range les secrets d'une commande cURL et dit ce qui est ignoré", async () => {
    await home();
    await paste(
      "curl --http2 https://api.boutique.dev/orders -H 'Authorization: Bearer eyJhbGciOi.abc'",
    );
    const step = [...core.workbench.requests.keys()].find((path) => path.startsWith("GET orders/"));
    const request = core.workbench.requests.get(step ?? "");
    expect(JSON.stringify(request)).not.toContain("eyJhbGciOi");
    expect(request?.headers.map((h) => h.value)).toEqual(["Bearer {{token}}"]);
    expect(text(".toast")).toContain(
      "Authorization : la valeur est dans le coffre du système, la requête lit {{token}}.",
    );
    // La variable qui la lit est celle de l'environnement actif : elle n'est pas inconnue.
    expect(core.calls.map((c) => c.cmd)).toContain("environments_load");
  });

  it("une saisie refusée reste dans le champ, la raison dessous ; Échap la vide", async () => {
    await home();
    await paste("bonjour");
    const input = app.get<HTMLInputElement>(".paste__input");
    const error = app.get(".paste__error");
    expect(error.text()).toBe(
      "« bonjour » n'est ni une adresse complète (https://…) ni une commande cURL.",
    );
    expect(input.element.value).toBe("bonjour");
    expect(input.attributes()).toMatchObject({
      "aria-invalid": "true",
      "aria-describedby": error.attributes("id"),
    });
    expect(tabs().contents).toEqual([]);

    // Corriger la saisie retire le refus ; Échap la retire.
    await input.setValue("bonjour !");
    expect(app.find(".paste__error").exists()).toBe(false);
    await input.trigger("keydown", { key: "Escape" });
    expect(input.element.value).toBe("");
  });
});

describe("coller dans « Non classés » (PA8)", () => {
  async function inbox(): Promise<void> {
    const snapshot = boutiqueSnapshot();
    snapshot.inboxProjectId = BOUTIQUE_TESTS;
    ({ app, core } = await openProject(undefined, snapshot));
  }

  async function submit(value: string): Promise<void> {
    await app.get(".paste__input").setValue(value);
    await app.get(".paste").trigger("submit");
    await flushPromises();
  }

  it("envoie d'abord : c'est un essai, rangé avec son contrat déduit", async () => {
    await inbox();
    await submit("https://api.boutique.dev/products");
    expect(core.calls.find((c) => c.cmd === "trial_send")?.args).toMatchObject({
      nature: "rest",
      subject: "https://api.boutique.dev/products",
    });
    expect(core.commands()).not.toContain("tree_create_from_text");
    expect(tabs().contents.map((content) => content.kind)).toEqual(["request"]);
  });

  it("« Annuler » arrête l'envoi et garde la saisie, sans message d'erreur", async () => {
    await inbox();
    const release = core.holdNext("trial_send");
    const sending = submit("https://api.boutique.dev/lent");
    await vi.waitFor(() => {
      expect(app.findAll(".paste button").map((b) => b.text())).toEqual(["Annuler"]);
    });
    await click(app, ".paste button", "Annuler");
    expect(core.commands()).toContain("request_cancel");
    core.failNext("trial_send", { kind: "cancelled", message: "Envoi annulé." });
    release();
    await sending;
    await flushPromises();
    expect(app.get<HTMLInputElement>(".paste__input").element.value).toBe(
      "https://api.boutique.dev/lent",
    );
    expect(app.find(".paste__error").exists()).toBe(false);
  });

  it("une nature que ce champ n'essaie pas est refusée sur place", async () => {
    await inbox();
    await submit("bonjour");
    expect(app.get(".paste__error").text()).toBe(
      "Ce n'est ni une adresse complète (https://…) ni une commande cURL.",
    );
  });
});

describe("un contrat glissé sur l'accueil (PA4)", () => {
  const SOURCE = "openapi: 3.0.0\ninfo:\n  title: Paiements\n";

  /** Fichiers glissés depuis l'explorateur ; `folder` : un dossier. */
  function files(contents: Record<string, string>, folder?: string) {
    const list = Object.entries(contents).map(([name, content]) => new File([content], name));
    const items = folder
      ? [{ webkitGetAsEntry: () => ({ isDirectory: true, name: folder }) }]
      : list.map(() => ({ webkitGetAsEntry: () => ({ isDirectory: false }) }));
    return { ...dragData(), types: ["Files"], files: list, items };
  }

  function drop(data: ReturnType<typeof files>): Promise<boolean> {
    return drag(app.get(".home").element, "drop", data);
  }

  it("dit où il va pendant le survol, puis l'ajoute et l'ouvre", async () => {
    await home();
    const data = files({ "paiements.yaml": SOURCE });
    const target = app.get(".home-list").element;
    expect(await drag(target, "dragover", data)).toBe(true);
    expect(data.dropEffect).toBe("copy");
    expect(app.get(".home").classes()).toContain("home--dropping");
    expect(text(".paste__drop")).toBe("Déposez pour ajouter ce contrat à « boutique-tests »");
    await drag(app.get(".home").element, "dragleave", data);
    expect(app.find(".paste__drop").exists()).toBe(false);

    await drop(data);
    await vi.waitFor(() => {
      expect(core.calls.find((c) => c.cmd === "contract_add")?.args).toEqual({
        project: BOUTIQUE_TESTS,
        source: { kind: "file", name: "paiements.yaml", text: SOURCE },
      });
    });
    await flushPromises();
    expect(text(".toast")).toContain("ajouté.");
    expect(tabs().contents.map((content) => content.kind)).toEqual(["contract"]);
  });

  it("un fichier qui n'est pas du texte, ou trop gros, est refusé sans appeler le cœur", async () => {
    await home();
    const binary = files({});
    binary.files = [new File([new Uint8Array([0xff, 0xfe, 0x00])], "contrat.yaml")];
    await drop(binary);
    await vi.waitFor(() => {
      expect(text(".toast")).toContain(
        "« contrat.yaml » n'est pas un contrat : ce n'est pas un texte UTF-8.",
      );
    });

    const huge = new File(["x"], "export.json");
    Object.defineProperty(huge, "size", { value: 51 * 1024 * 1024 });
    const heavy = files({});
    heavy.files = [huge];
    await drop(heavy);
    await vi.waitFor(() => {
      expect(app.findAll(".toast").map((t) => t.text())).toContainEqual(
        expect.stringContaining("« export.json » est trop gros pour être un contrat"),
      );
    });
    expect(core.commands()).not.toContain("contract_add");
  });

  it("refuse un glissé d'Arnod dès le survol", async () => {
    await home();
    const data = dragData();
    data.setData("application/x-arnod-request", "{}");
    expect(await drag(app.get(".home").element, "dragover", data)).toBe(false);
    expect(app.get(".home").classes()).not.toContain("home--dropping");
  });

  it("un dossier ou un fichier refusé le dit et propose « Importer… »", async () => {
    await home();
    await drop(files({}, "boutique-api"));
    expect(text(".toast")).toContain("« boutique-api » est un dossier, pas un contrat.");
    expect(core.commands()).not.toContain("contract_add");
    await click(app, ".toast__action", "Importer…");
    expect(text("dialog[open] h2")).toBe("Importer");
    await click(app, "dialog[open] button", "Annuler");

    const message = "« photo.png » n'est pas un contrat lisible : ce n'est ni du YAML ni du JSON.";
    core.failNext("contract_add", { kind: "invalidRequest", message });
    await drop(files({ "photo.png": "x" }));
    await vi.waitFor(() => {
      expect(app.findAll(".toast").map((t) => t.text())).toEqual(
        expect.arrayContaining([expect.stringContaining(message)]),
      );
    });
  });
});

describe("à corriger, puis récents (PA5)", () => {
  it("montre l'échec et la date de chaque test, le lieu des tests réussis", async () => {
    await home();
    expect(app.findAll(".home-list__title").map((t) => t.text())).toEqual([
      "À corriger · 3",
      "Récents",
    ]);
    expect(rows("À corriger")).toEqual([
      "Créer puis lire un client | Étape 2 · Lire le client · code 404 | il y a 6 min",
      "Payer une commande | Étape 1 · Créer une commande · code 500 | il y a 1 h",
      "Parcours d'achat | Étape 4 · Calculer la remise · le total doit être positif | il y a 1 h",
    ]);
    expect(rows("Récents")[0]).toBe("Client inconnu | Clients | il y a 7 min");
    // Lue à voix haute, la ligne dit son résultat, jamais par sa seule marque.
    expect(text(".home-list__open")).toContain("Créer puis lire un client, en échec,");
  });

  it("ouvre le test sur l'étape fautive, requête ou script", async () => {
    await home();
    await click(app, ".home-list__open", "Créer puis lire un client");
    expect(app.get(".zone__tab--active .zone__name").text()).toBe("Créer puis lire un client");
    expect(app.get(".step--shown").text()).toContain("Lire le client");

    await click(app, "aside .project__main", "boutique-tests");
    await click(app, ".home-list__open", "Parcours d'achat");
    expect(app.get(".step--shown").text()).toContain("Calculer la remise");
    // Une ligne s'ouvre à demeure ; l'accueil, en aperçu, reste à côté.
    expect(tabs().previews).toEqual([HOME]);
  });

  it("cinq lignes d'abord, « Voir les N autres » montre la suite", async () => {
    await home((c) => {
      for (const name of ["a", "b", "c", "d"]) {
        c.workbench.requests.set(`${name}.yml`, newRequest(name));
        c.workbench.statuses[`${name}.yml`] = { passed: false, at: 1, httpStatus: 500 };
      }
    });
    expect(rows("À corriger")).toHaveLength(5);
    const more = app.get(".home-list__others");
    expect([more.text(), more.attributes("aria-expanded")]).toEqual(["Voir les 2 autres", "false"]);
    await more.trigger("click");
    expect(rows("À corriger")).toHaveLength(7);
    expect([more.text(), more.attributes("aria-expanded")]).toEqual(["Voir moins", "true"]);
  });
});

describe("relancer depuis l'accueil (PA6)", () => {
  const button = (label: string) => {
    const found = app.findAll(".home-list__head button").find((b) => b.text().startsWith(label));
    if (!found) throw new Error(`« ${label} » introuvable`);
    return found;
  };

  it("rejoue les tests à corriger sur leurs lignes, sans quitter l'accueil", async () => {
    await home();
    await button("Relancer").trigger("click");
    await flushPromises();
    expect(core.calls.find((c) => c.cmd === "run_selection")?.args).toMatchObject({
      project: BOUTIQUE_TESTS,
      paths: TO_FIX,
      confirmed: false,
    });
    expect(tabs().contents).toEqual([]);
  });

  it("garde chaque ligne à sa place jusqu'à la fin, puis refait les listes", async () => {
    await home();
    const [first = "", second = "", third = ""] = TO_FIX;
    await replayed(core, { [first]: "running", [second]: "pending", [third]: "pending" });
    await flushPromises();
    expect(text(".home__progress")).toBe("◐ En cours · 0/3");
    expect(rows("À corriger")).toEqual([
      "Créer puis lire un client | Étape 2 · Lire le client · code 404 | en cours",
      "Payer une commande | Étape 1 · Créer une commande · code 500 | à venir",
      "Parcours d'achat | Étape 4 · Calculer la remise · le total doit être positif | à venir",
    ]);
    // ▶ s'efface pendant l'exécution, et « Relancer » devient « Arrêter ».
    expect(app.find(".home-list__run").exists()).toBe(false);
    expect(button("Arrêter").text()).toBe("Arrêter l'exécution");

    await replayed(core, { [first]: "passed", [second]: "failed", [third]: "running" }, 2);
    await flushPromises();
    expect(text(".home__progress")).toBe("◐ En cours · 2/3");
    expect(rows("À corriger")).toEqual([
      "Créer puis lire un client | Réussi | à l'instant",
      "Payer une commande | Étape 1 · Créer une commande · code 500 | à l'instant",
      "Parcours d'achat | Étape 4 · Calculer la remise · le total doit être positif | en cours",
    ]);
    expect(rows("Récents")[0]).toMatch(/^Client inconnu/);

    await replayed(core, { [first]: "passed", [second]: "failed", [third]: "passed" }, 3);
    await flushPromises();
    expect(app.find(".home__progress").exists()).toBe(false);
    expect(rows("À corriger")).toEqual([
      "Payer une commande | Étape 1 · Créer une commande · code 500 | à l'instant",
    ]);
    expect(rows("Récents").slice(0, 2).sort()).toEqual([
      "Créer puis lire un client | Clients | à l'instant",
      "Parcours d'achat | Référentiel | à l'instant",
    ]);
    expect(text(".home__page > [role=status]")).toBe("2 réussis, 1 en échec");
  });

  it("un test supprimé pendant l'exécution quitte la liste, les autres gardent leur place", async () => {
    await home();
    const [first = "", second = "", third = ""] = TO_FIX;
    await replayed(core, { [first]: "running", [second]: "pending", [third]: "pending" });

    core.workbench.folders.delete(second);
    for (const path of [...core.workbench.requests.keys()])
      if (path.startsWith(`${second}/`)) core.workbench.requests.delete(path);
    await core.emit("arnod://projet", {
      projectId: BOUTIQUE_TESTS,
      scope: "tree",
      path: null,
      origin: "",
      renamed: [],
      removed: [second],
    });
    await flushPromises();

    expect(rows("À corriger").map((row) => row.split(" | ")[0])).toEqual([
      "Créer puis lire un client",
      "Parcours d'achat",
    ]);
  });

  it("« Arrêter » annule le run ; « En cours » l'ouvre", async () => {
    await home();
    await replayed(core, { [TO_FIX[0] ?? ""]: "running" });
    await flushPromises();
    await button("Arrêter").trigger("click");
    expect(core.commands()).toContain("run_cancel");
    await click(app, ".home__progress");
    expect(tabs().contents).toEqual([{ kind: "run", projectId: BOUTIQUE_TESTS }]);
  });

  it("▶ rejoue une seule ligne, à corriger ou récente ; le focus la suit d'une liste à l'autre", async () => {
    await home();
    const path = "Commandes/Payer une commande";
    const run = app.get(`[data-home-row="${path}"] .home-list__run`);
    expect(run.attributes("aria-label")).toBe("Relancer « Payer une commande »");
    (run.element as HTMLElement).focus();
    await run.trigger("click");
    await flushPromises();
    expect(core.calls.filter((c) => c.cmd === "run_selection").at(-1)?.args).toMatchObject({
      paths: [path],
    });

    // Réussi, il passe dans « Récents » : le focus l'y suit.
    const row = () => app.get(`[data-home-row="${path}"] .home-list__open`).element;
    expect(rows("Récents")[0]).toMatch(/^Payer une commande/);
    expect(document.activeElement).toBe(row());
  });

  it("▶ s'en va pendant l'exécution : le focus reste sur la ligne", async () => {
    await home();
    const path = "Clients/Client inconnu";
    (app.get(`[data-home-row="${path}"] .home-list__run`).element as HTMLElement).focus();
    await replayed(core, { [path]: "running" });
    await flushPromises();
    expect(rows("Récents")[0]).toBe("Client inconnu | Clients | en cours");
    const row = app.get(`[data-home-row="${path}"] .home-list__open`);
    expect(document.activeElement).toBe(row.element);
    // Un run qui ne rejoue rien « à corriger » : « Relancer » attend sa fin.
    expect(app.find(".home__progress").exists()).toBe(false);
    expect(button("Relancer").attributes("disabled")).toBeDefined();
  });

  it("sans environnement actif, le dit et propose de les ouvrir", async () => {
    await home((c) => {
      c.workbench.envs = [];
      c.workbench.active = "";
    });
    await button("Relancer").trigger("click");
    await flushPromises();
    expect(core.commands()).not.toContain("run_selection");
    expect(text(".toast")).toContain("Aucun environnement actif : choisissez-en un pour relancer.");
    await click(app, ".toast__action", "Environnements");
    expect(tabs().contents.map((content) => content.kind)).toEqual(["environments"]);
  });

  it("demande confirmation sur un environnement protégé, puis reste sur l'accueil", async () => {
    await home();
    core.failNext("run_selection", {
      kind: "protectedEnvironment",
      message: "« Production » est protégé.",
    });
    await button("Relancer").trigger("click");
    await flushPromises();
    expect(app.find("dialog[open]").exists()).toBe(true);
    await app.get("dialog[open] .button--primary, dialog[open] .button--danger").trigger("click");
    await flushPromises();
    expect(core.calls.filter((c) => c.cmd === "run_selection").at(-1)?.args).toMatchObject({
      paths: TO_FIX,
      confirmed: true,
    });
    expect(tabs().contents).toEqual([]);
  });
});
