/**
 * Page d'un contrat (docs/plan-contrat-une-page.md, CO1 à CO12 ; écrans 3.1-e à 3.1-g), sur le faux
 * cœur : une barre, les endpoints à gauche, l'endpoint choisi et sa réponse à droite. Ce que l'onglet
 * retient est testé dans le cœur (`layout/tests.rs`), les lignes et le filtre dans
 * `endpoints.spec.ts`.
 */
import { clearMocks } from "@tauri-apps/api/mocks";
import { type DOMWrapper, flushPromises } from "@vue/test-utils";
import { afterEach, describe, expect, it, vi } from "vitest";

import { EVENTS } from "@/lib/ipc";
import { useWindowsStore } from "@/stores/windows";
import { AUTOSAVE_MS, requestKey, useWorkbenchStore } from "@/stores/workbench";
import type { HttpMethod, RequestDoc, RunView } from "@/types/ipc";

import type { FakeContract, FakeOperation } from "../fakeContracts";
import type { FakeCore } from "../fakeCore";
import { filesChangeLotI } from "../fakeFiles";
import { activeRequest } from "../fakeWindows";
import { newRequest, okOutcome, runOf } from "../fakeWorkbench";
import { BOUTIQUE_TESTS, boutiqueSnapshot } from "../fixtures";
import type { AppWrapper } from "../mountApp";
import { click, drag, dragData, openProject } from "../workbench/helpers";
import {
  barAction,
  detailAction,
  endpointIds,
  endpointRow,
  openEndpoint,
  shownName,
} from "./helpers";

let app: AppWrapper | undefined;
let core: FakeCore;

/** Application montée par le test en cours. */
function page(): AppWrapper {
  if (!app) throw new Error("application non montée");
  return app;
}

afterEach(async () => {
  // Une modification encore en attente ne s'écrit pas dans le faux cœur du test suivant.
  if (app) await useWorkbenchStore().saveAll();
  app?.unmount();
  app = undefined;
  vi.unstubAllGlobals();
  clearMocks();
  document.body.innerHTML = "";
});

const CONTRACT = "contracts/commandes.yaml";
/** Endpoints qui ont leur requête. */
const LISTER = "API Commandes/lister.yml";
const CREER = "API Commandes/creer.yml";

/** Quatre opérations : les deux premières ont leur requête, les deux autres l'attendent. */
const OPERATIONS: FakeOperation[] = [
  operation("GET /orders", "Lister les commandes"),
  operation("POST /orders", "Créer une commande"),
  operation("GET /orders/{id}", "Lire une commande"),
  operation("DELETE /orders/{id}", "Annuler une commande"),
];

function operation(key: string, summary: string, more: Partial<FakeOperation> = {}): FakeOperation {
  const [method = "GET", path = "/"] = key.split(" ");
  return { key, method, path, summary, tag: null, ...more };
}

function linked(name: string, key: string, more: Partial<RequestDoc> = {}): RequestDoc {
  const [method = "GET", path = "/"] = key.split(" ");
  return newRequest(name, {
    method: method as HttpMethod,
    url: `{{baseUrl}}${path}`,
    contract: { file: CONTRACT, operation: key },
    ...more,
  });
}

/** Ouvre la page du contrat « API Commandes », en aperçu, comme un clic sur sa ligne. */
async function openPage(
  contract: Partial<FakeContract> = {},
  setup?: (core: FakeCore) => void,
  snapshot = boutiqueSnapshot(),
): Promise<void> {
  ({ app, core } = await openProject((c) => {
    c.contracts.files.set(CONTRACT, {
      name: "API Commandes",
      version: "2.4.0",
      source: "openapi: 3.0.3\n",
      operations: structuredClone(OPERATIONS),
      ...contract,
    });
    c.workbench.folders.add("API Commandes");
    c.workbench.requests.set(LISTER, linked("Lister les commandes", "GET /orders"));
    c.workbench.requests.set(CREER, linked("Créer une commande", "POST /orders"));
    setup?.(c);
  }, snapshot));
  await click(app, ".contract-row__main", "API Commandes");
}

/** Sans aucune requête liée. */
function noRequest(c: FakeCore): void {
  c.workbench.requests.delete(LISTER);
  c.workbench.requests.delete(CREER);
}

/** Texte d'un élément, espaces ramenés à un seul. */
function flat(text: string): string {
  return text.replace(/\s+/g, " ").trim();
}

function texts(selector: string): string[] {
  return page()
    .findAll(selector)
    .map((element) => flat(element.text()));
}

/** Textes des éléments posés l'un à côté de l'autre dans `selector`. */
function parts(selector: string): string[] {
  return texts(`${selector} > *`).filter((text) => text !== "");
}

/** Identité de la ligne montrée à droite ; aucune tant que le contrat n'a pas de requête. */
function shown(): string | undefined {
  const row = page().find('.endpoint__row[aria-current="true"]');
  return row.exists() ? row.attributes("data-endpoint") : undefined;
}

const tabCount = (): number => page().findAll(".zone__tab-button").length;
const callsOf = (cmd: string) => core.calls.filter((c) => c.cmd === cmd);
const send = (): Promise<void> => click(page(), ".contract__detail button", "Envoyer");
const runAll = (): Promise<void> => click(page(), ".contract-bar__run");
const lastToast = () => page().findAll(".toast").at(-1);

/** Une touche sur la ligne qui a le focus. */
async function press(key: string): Promise<void> {
  const row = document.activeElement;
  row?.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }));
  await flushPromises();
}

function wait(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** Entrées du « ⋯ » de la barre, puis le referme. */
async function barMenu(): Promise<string[]> {
  await click(page(), ".contract-bar__more");
  const labels = texts('.contract-bar [role="menuitem"] .menu__label');
  await click(page(), ".contract-bar__more");
  return labels;
}

/** Entrées du « ⋯ » de l'endpoint montré, puis le referme. */
async function detailMenu(): Promise<string[]> {
  await click(page(), ".contract__detail .editor__menu");
  const labels = texts('.contract__detail [role="menuitem"][data-level="0"] .menu__label');
  await click(page(), ".contract__detail .editor__menu");
  return labels;
}

describe("barre du contrat (CO1, CO8, R3, R4, R8)", () => {
  it("nom et version, puis « ⋯ » et « ▶ Exécuter tout » ; « Envoyer » est le seul bouton plein", async () => {
    await openPage();
    expect(parts(".contract-bar")).toEqual([
      "Contrats ›",
      "API Commandes",
      "v2.4.0",
      "⋯",
      "▶ Exécuter tout",
    ]);
    expect(page().get(".contract-bar__name").attributes("title")).toBe(
      "contracts/commandes.yaml · OpenAPI 3.0.3",
    );
    expect(page().get(".contract-bar__run").attributes("title")).toBe(
      "Exécuter les 2 requêtes du contrat sur Local",
    );
    expect(texts("main .button--primary")).toEqual(["Envoyer"]);
  });

  it.each<[string, Partial<FakeContract>, string[]]>([
    ["OpenAPI", {}, ["Générer des tests…", "Créer un mock", "Sécurité…", "Source"]],
    ["WSDL", { wsdl: true }, ["Générer des tests…", "Créer un mock", "Source"]],
    ["sans opération", { operations: [] }, ["Créer un mock", "Source"]],
    ["illisible", { error: "YAML invalide, ligne 3." }, ["Source"]],
  ])("« ⋯ » range le reste, selon le contrat : %s", async (_, contract, entries) => {
    await openPage(contract);
    expect(await barMenu()).toEqual(entries);
  });

  it("la version d'un contrat déduit des essais ne se montre pas", async () => {
    await openPage({ deduced: true, version: "0.0.0" });
    expect(page().find(".contract-bar__version").exists()).toBe(false);
  });

  it("l'environnement, seulement quand la barre latérale ne le montre pas ; jamais dans l'endpoint", async () => {
    await openPage();
    expect(page().find(".contract .chip").exists()).toBe(false);
    await useWindowsStore().toggleSidebar();
    await flushPromises();
    expect(page().get(".contract-bar .chip").attributes("title")).toBe(
      "Environnement du projet : Local",
    );
    expect(page().find(".contract__detail .chip").exists()).toBe(false);
  });
});

describe("endpoints (CO2, CO3, R5, R6)", () => {
  it("nom et dernier résultat, méthode et chemin ; les autres requêtes suivent la première", async () => {
    await openPage({}, (c) => {
      c.workbench.requests.set("API Commandes/page-2.yml", linked("Page 2", "GET /orders"));
      c.workbench.requests.set("API Commandes/vieux.yml", linked("Ancienne", "GET /vieux"));
      c.workbench.statuses[LISTER] = { passed: true, at: 1, httpStatus: 200 };
      c.workbench.statuses[CREER] = { passed: false, at: 1, httpStatus: 409 };
    });
    expect(texts(".endpoint__row")).toEqual([
      "Lister les commandes ✓ 200, réussie GET /orders",
      "Page 2 GET /orders",
      "Créer une commande ✕ 409, en échec POST /orders",
      "Lire une commande Créer sa requête GET /orders/{id}",
      "Annuler une commande Créer sa requête DELETE /orders/{id}",
      "Ancienne GET /vieux",
    ]);
    // Un seul tag : pas de titre ; l'opération disparue se range à la fin.
    expect(texts(".endpoints__title")).toEqual(["Hors contrat"]);
    // Rien de choisi : le premier en échec (R5).
    expect([shown(), shownName(page())]).toEqual(["POST /orders", "Créer une commande"]);
  });

  it("↑ ↓, Début et Fin passent de l'un à l'autre sans rien écrire", async () => {
    await openPage();
    const stops = () =>
      page()
        .findAll('.endpoint__row[tabindex="0"]')
        .map((row) => row.attributes("data-endpoint"));
    expect(stops()).toEqual(["GET /orders"]);
    (endpointRow(page(), "GET /orders").element as HTMLElement).focus();
    const seen: (string | undefined)[] = [];
    for (const key of ["ArrowDown", "ArrowDown", "End", "ArrowDown", "ArrowUp", "Home"]) {
      await press(key);
      seen.push(shown());
      // Le focus et l'arrêt de tabulation suivent la ligne montrée.
      expect(document.activeElement?.getAttribute("data-endpoint")).toBe(shown());
      expect(stops()).toEqual([shown()]);
    }
    expect(seen).toEqual([
      "POST /orders",
      "GET /orders/{id}",
      "DELETE /orders/{id}",
      "DELETE /orders/{id}",
      "GET /orders/{id}",
      "GET /orders",
    ]);
    expect(core.commands()).not.toContain("contract_generate");
    expect(core.commands()).not.toContain("request_save");
  });

  it("deux endpoints s'essaient sans ouvrir d'onglet, chacun garde sa réponse", async () => {
    await openPage();
    const opened = callsOf("layout_open_selection").length;
    const body = (): string => page().get(".contract__detail .code").text();
    core.workbench.nextSend = okOutcome();
    await send();
    expect(body()).toContain("Alice");

    await openEndpoint(page(), "POST /orders");
    expect(shownName(page())).toBe("Créer une commande");
    const created = okOutcome();
    created.response = { ...created.response, status: 201, body: '{"id":"cmd_7"}' };
    core.workbench.nextSend = created;
    await send();
    expect(body()).toContain("cmd_7");
    expect(callsOf("request_send").map((c) => c.args.path)).toEqual([LISTER, CREER]);
    expect(texts(".endpoint__mark")).toEqual(["✓ 200, réussie", "✓ 201, réussie"]);

    // Y revenir ne le relit pas du disque et montre la réponse reçue.
    const reads = callsOf("request_read").length;
    await openEndpoint(page(), "GET /orders");
    expect(body()).toContain("Alice");
    expect(callsOf("request_read")).toHaveLength(reads);
    expect(tabCount()).toBe(1);
    expect(callsOf("layout_open_selection")).toHaveLength(opened);
  });

  it("ce que la barre dit déjà n'est pas répété devant le nom de l'endpoint", async () => {
    await openPage();
    expect(page().find(".contract__detail .editor__contract").exists()).toBe(false);
    expect(page().find(".contract__detail .editor__sep").exists()).toBe(false);
    await detailAction(page(), "Ouvrir dans un onglet");
    expect(page().get(".editor__contract").text()).toContain("API Commandes");
  });

  it("un autre tag : les endpoints sont séparés, chaque groupe crée les siens", async () => {
    await openPage({
      operations: [
        operation("GET /orders", "Lister les commandes", { tag: "commandes" }),
        operation("GET /orders/{id}", "Lire une commande", { tag: "commandes" }),
        operation("DELETE /orders/{id}", "Annuler une commande", { tag: "commandes" }),
        operation("GET /products", "Lister les produits", { tag: "produits" }),
      ],
    });
    expect(texts(".endpoints__title")).toEqual(["commandes", "produits", "Hors contrat"]);
    // Un groupe où il n'en manque qu'une laisse sa ligne la créer.
    expect(texts(".endpoints__create")).toEqual(["Créer (2)"]);
    expect(texts(".endpoints__generate")).toEqual(["+ Créer les requêtes (3)"]);
    await click(page(), ".endpoints__create", "Créer (2)");
    expect(callsOf("contract_generate").at(-1)?.args.operations).toEqual([
      "GET /orders/{id}",
      "DELETE /orders/{id}",
    ]);
  });
});

describe("requêtes à créer (CO4, R6)", () => {
  it("un clic sur la ligne la crée et la montre ; le focus reste sur elle", async () => {
    await openPage();
    const row = endpointRow(page(), "GET /orders/{id}");
    expect(row.attributes("title")).toBe("Créer la requête de cette opération");
    (row.element as HTMLElement).focus();
    await row.trigger("click");
    await flushPromises();
    expect(callsOf("contract_generate").map((c) => c.args)).toEqual([
      {
        project: BOUTIQUE_TESTS,
        path: CONTRACT,
        operations: ["GET /orders/{id}"],
        environment: "Local",
      },
    ]);
    expect([shown(), shownName(page())]).toEqual(["GET /orders/{id}", "Lire une commande"]);
    expect(document.activeElement?.getAttribute("data-endpoint")).toBe("GET /orders/{id}");
    expect(tabCount()).toBe(1);
    // Prête à partir : l'adresse vient du contrat.
    await send();
    expect(callsOf("request_send").at(-1)?.args).toMatchObject({
      path: "API Commandes/lire-une-commande.yml",
    });
  });

  it("atteinte au clavier, l'opération dit ce qui manque ; le bouton la crée", async () => {
    await openPage();
    (endpointRow(page(), "GET /orders").element as HTMLElement).focus();
    await press("End");
    const panel = page().get(".operation");
    expect(panel.get(".operation__name").text()).toBe("Annuler une commande");
    expect(parts(".operation__route")).toEqual(["DELETE", "/orders/{id}"]);
    expect(panel.get(".operation__text").text()).toBe("Cette opération n'a pas encore de requête.");
    expect(texts(".operation__actions button")).toEqual([
      "Créer la requête",
      "Ajouter à un test ▾",
    ]);
    // Rien à envoyer : ce qui manque est le bouton plein (R3).
    expect(texts("main .button--primary")).toEqual(["Créer la requête"]);
    const create = panel.get<HTMLButtonElement>(".button--primary");
    create.element.focus();
    await create.trigger("click");
    await flushPromises();
    expect(shownName(page())).toBe("Annuler une commande");
    // Le bouton est parti avec le panneau : le focus passe à la ligne.
    expect(document.activeElement?.getAttribute("data-endpoint")).toBe("DELETE /orders/{id}");
  });

  it("« + Créer les requêtes (N) » crée tout ce qui manque ; à une seule, la ligne suffit", async () => {
    await openPage();
    await click(page(), ".endpoints__generate", "+ Créer les requêtes (2)");
    expect(callsOf("contract_generate").at(-1)?.args.operations).toEqual([
      "GET /orders/{id}",
      "DELETE /orders/{id}",
    ]);
    expect(lastToast()?.text()).toContain("2 requêtes créées sous le contrat « API Commandes ».");
    expect(page().find(".endpoints__generate, .endpoint__create").exists()).toBe(false);
    // L'endpoint montré n'a pas changé (R5).
    expect(shown()).toBe("GET /orders");

    await useWorkbenchStore().remove(BOUTIQUE_TESTS, CREER, "Créer une commande");
    await flushPromises();
    expect(texts(".endpoint__create")).toEqual(["Créer sa requête"]);
    expect(page().find(".endpoints__generate").exists()).toBe(false);
  });

  it("aucune requête : le détail le propose en grand, puis montre la première", async () => {
    await openPage({}, noRequest);
    expect(shown()).toBeUndefined();
    expect(texts("main .button--primary")).toEqual(["Créer les requêtes (4)"]);
    expect(page().find(".endpoints__generate").exists()).toBe(false);
    const create = page().get<HTMLButtonElement>(".contract__start .button--primary");
    create.element.focus();
    await create.trigger("click");
    await flushPromises();
    expect(shown()).toBe("GET /orders");
    expect(document.activeElement?.getAttribute("data-endpoint")).toBe("GET /orders");
    expect(texts("main .button--primary")).toEqual(["Envoyer"]);
  });

  it("une seule opération, sans requête : « Créer la requête »", async () => {
    await openPage({ operations: OPERATIONS.slice(0, 1) }, noRequest);
    expect(texts(".contract__start button")).toEqual(["Créer la requête"]);
  });

  it("une méthode qu'Arnod n'envoie pas : dite, jamais proposée à la création", async () => {
    await openPage({
      operations: [
        ...OPERATIONS.slice(0, 2),
        operation("TRACE /orders", "Tracer", { supported: false }),
      ],
    });
    expect(page().find(".endpoint__create, .endpoints__generate").exists()).toBe(false);
    await openEndpoint(page(), "TRACE /orders");
    expect(page().get(".operation__text").text()).toBe("Arnod n'envoie pas la méthode TRACE.");
    expect(page().find(".operation button").exists()).toBe(false);
    expect(core.commands()).not.toContain("contract_generate");
  });

  it("un refus du cœur est notifié ; l'endpoint montré reste", async () => {
    await openPage();
    core.failNext("contract_generate", { kind: "io", message: "Disque plein." });
    await openEndpoint(page(), "GET /orders/{id}");
    expect(lastToast()?.text()).toContain("Disque plein.");
    expect(shown()).toBe("GET /orders");
    // Rien n'est resté bloqué : le second essai passe.
    await openEndpoint(page(), "GET /orders/{id}");
    expect(shownName(page())).toBe("Lire une commande");
  });
});

describe("exécuter le contrat dans sa page (CO5, R5)", () => {
  /** Le run rendu par le cœur, avec d'autres états. */
  function change(run: RunView, more: Partial<RunView>): Promise<void> {
    return core.emit(EVENTS.run, {
      projectId: BOUTIQUE_TESTS,
      origin: "",
      run: { ...structuredClone(run), ...more },
    });
  }

  it("la barre dit où en est le run, « Arrêter » remplace « Exécuter tout », les lignes suivent", async () => {
    await openPage({}, (c) => {
      c.workbench.now = Date.now();
    });
    await runAll();
    const finished = structuredClone(core.workbench.lastRun);
    if (!finished) throw new Error("run absent");
    expect(tabCount()).toBe(1);
    expect(flat(page().get(".contract-bar__last").text())).toBe(
      "✓ Réussi à l'instant, voir le run",
    );
    expect(page().get(".contract-bar__last").attributes("title")).toBe("Voir le run");
    expect(page().find(".zone__running").exists()).toBe(false);

    const items = finished.items.map((item) =>
      item.path === LISTER ? item : { ...item, status: "running" as const, httpStatus: null },
    );
    const live = { ...finished, items, finished: false, finishedAt: null };
    await change(live, { revision: finished.revision + 1 });
    await flushPromises();
    expect(flat(page().get(".contract-bar__last").text())).toBe("◐ En cours · 1/2, voir le run");
    expect(texts(".endpoint__mark")).toEqual(["✓ 200, réussie", "en cours…"]);
    // L'onglet le dit aussi (1.3-a).
    expect(page().find(".zone__running").exists()).toBe(true);
    const stop = page().get(".contract-bar__run");
    expect(stop.text()).toBe("Arrêter");
    await stop.trigger("click");
    await flushPromises();
    expect(core.commands()).toContain("run_cancel");

    await change(finished, { revision: finished.revision + 2, cancelled: true });
    await flushPromises();
    expect(flat(page().get(".contract-bar__last").text())).toMatch(/^Annulé /);
    expect(page().get(".contract-bar__run").text()).toBe("▶ Exécuter tout");
  });

  it("rien de choisi : le premier en échec et sa réponse ; choisi, l'endpoint le reste", async () => {
    await openPage({}, (c) => {
      c.workbench.runStatus.set(CREER, "failed");
      c.workbench.runCodes.set(CREER, 409);
      c.workbench.runBodies.set(CREER, '{"code":"STOCK"}');
    });
    expect(shown()).toBe("GET /orders");
    await runAll();
    expect(flat(page().get(".contract-bar__last").text())).toMatch(/^✕ 1 en échec sur 2 /);
    expect(shown()).toBe("POST /orders");
    expect(page().get(".contract__detail .code").text()).toContain("STOCK");

    await openEndpoint(page(), "GET /orders");
    await runAll();
    expect(shown()).toBe("GET /orders");
  });

  it("agir dans l'endpoint montré le choisit : le run n'en change pas", async () => {
    await openPage({}, (c) => {
      c.workbench.runStatus.set(CREER, "failed");
    });
    await page().get(".contract__detail .editor__url").trigger("focusin");
    await runAll();
    expect(shown()).toBe("GET /orders");
  });

  it("environnement protégé : confirmé, le run reste dans la page", async () => {
    await openPage();
    core.failNext("contract_run", { kind: "protectedEnvironment", message: "Protégé." });
    await runAll();
    const dialog = page().get("dialog[open]");
    await dialog.get(".button--primary, .button--danger").trigger("click");
    await flushPromises();
    expect(callsOf("contract_run").map((c) => c.args.confirmed)).toEqual([false, true]);
    expect(page().find(".run__title").exists()).toBe(false);
    expect(page().find(".contract-bar__last").exists()).toBe(true);
  });

  it("le run d'un dossier n'est pas celui du contrat", async () => {
    await openPage();
    const run = runOf(core.workbench, "Clients", undefined, BOUTIQUE_TESTS);
    await change(run, {});
    await flushPromises();
    expect(page().find(".contract-bar__last").exists()).toBe(false);
  });

  it("une modification en attente est enregistrée avant l'exécution", async () => {
    await openPage();
    await page().get(".contract__detail .editor__url").setValue("{{baseUrl}}/v2/orders");
    await runAll();
    const order = core.commands().filter((c) => ["request_save", "contract_run"].includes(c));
    expect(order).toEqual(["request_save", "contract_run"]);
    expect(core.workbench.requests.get(LISTER)?.url).toBe("{{baseUrl}}/v2/orders");
  });
});

describe("ajouter à un test (CO6, R7)", () => {
  it("« Ajouter à un test ▾ » dans la ligne de titre : copié, l'endpoint reste", async () => {
    await openPage();
    await page().get(".contract__detail .editor__url").setValue("{{baseUrl}}/orders?limit=5");
    await click(page(), ".contract__detail .add-to-test", "Ajouter à un test");
    await click(page(), '.contract__detail [role="menuitem"]', "Clients");
    expect(callsOf("transfer_apply").at(-1)?.args).toMatchObject({
      destination: { kind: "step", test: "Clients" },
      mode: "copy",
    });
    // La modification en cours part avec la copie, qui n'est pas liée au contrat.
    expect(core.workbench.requests.get("Clients/lister-2.yml")).toMatchObject({
      name: "Lister les commandes",
      url: "{{baseUrl}}/orders?limit=5",
    });
    expect(core.workbench.requests.get("Clients/lister-2.yml")?.contract).toBeUndefined();
    expect(core.workbench.requests.get(LISTER)?.contract).toEqual({
      file: CONTRACT,
      operation: "GET /orders",
    });
    // La page du contrat reste affichée ; l'entrée n'est pas en double sous « ⋯ ».
    expect(shown()).toBe("GET /orders");
    expect(await detailMenu()).not.toContain("Ajouter à un test");
  });

  /** Ligne « Clients » du référentiel de tests. */
  function clients(): Element | undefined {
    return page()
      .findAll(".tree .row")
      .find((row) => row.text().includes("Clients"))?.element;
  }

  async function dropOnClients(id: string): Promise<string> {
    const data = dragData();
    const row = endpointRow(page(), id);
    expect(row.attributes("draggable")).toBe("true");
    await drag(row.element, "dragstart", data);
    expect(await drag(clients(), "dragover", data)).toBe(true);
    const announced = data.dropEffect;
    await drag(clients(), "drop", data);
    return announced;
  }

  it("une ligne se glisse dans un test : elle y est copiée", async () => {
    await openPage();
    expect(await dropOnClients("GET /orders")).toBe("copy");
    expect(callsOf("transfer_apply").at(-1)?.args).toMatchObject({
      destination: { kind: "step", test: "Clients" },
      mode: "copy",
    });
    expect(core.workbench.requests.has(LISTER)).toBe(true);
  });

  it("sans requête, l'opération glissée en reçoit une d'abord (CG5)", async () => {
    await openPage();
    await dropOnClients("GET /orders/{id}");
    expect(callsOf("contract_generate").at(-1)?.args.operations).toEqual(["GET /orders/{id}"]);
    expect(callsOf("transfer_apply")).toHaveLength(1);
    expect(core.workbench.requests.has("API Commandes/lire-une-commande.yml")).toBe(true);
  });

  it("« Non classés » : un essai se range par « Ranger ▾ », sans second chemin", async () => {
    await openPage({ deduced: true }, undefined, {
      ...boutiqueSnapshot(),
      inboxProjectId: BOUTIQUE_TESTS,
    });
    expect(page().find(".contract .add-to-test").exists()).toBe(false);
    expect(page().get(".contract__detail .editor__title").text()).toContain("Ranger");
    expect(await detailMenu()).not.toContain("Ajouter à un test");
  });
});

describe("un endpoint et son onglet (CO7, R2)", () => {
  it("« Ouvrir dans un onglet » : même brouillon, même réponse ; fermé, la page les garde", async () => {
    await openPage();
    await send();
    await page().get(".contract__detail .editor__url").setValue("{{baseUrl}}/orders?page=2");
    await detailAction(page(), "Ouvrir dans un onglet");
    expect(tabCount()).toBe(2);
    expect(page().find(".contract").exists()).toBe(false);
    const url = (): string => page().get<HTMLInputElement>(".editor__url").element.value;
    expect(url()).toBe("{{baseUrl}}/orders?page=2");
    expect(page().get(".code").text()).toContain("Alice");

    await click(page(), '[aria-label="Fermer Lister les commandes"]');
    expect(shown()).toBe("GET /orders");
    expect(url()).toBe("{{baseUrl}}/orders?page=2");
    expect(page().get(".contract__detail .code").text()).toContain("Alice");
  });

  it("depuis son onglet, le nom du contrat ouvre la page sur lui, un autre choisi avant", async () => {
    await openPage();
    await openEndpoint(page(), "POST /orders");
    await detailAction(page(), "Ouvrir dans un onglet");
    await click(page(), ".zone__tab-button", "API Commandes");
    await openEndpoint(page(), "GET /orders");
    await click(page(), ".zone__tab-button", "Créer une commande");
    await click(page(), ".editor__contract");
    expect(tabCount()).toBe(2);
    expect([shown(), shownName(page())]).toEqual(["POST /orders", "Créer une commande"]);
  });

  it("« Dupliquer » montre la copie à la place de l'original", async () => {
    await openPage();
    await openEndpoint(page(), "POST /orders");
    await detailAction(page(), "Dupliquer");
    expect(shownName(page())).toBe("Créer une commande (copie)");
    expect(texts('.endpoint__row[aria-current="true"] .endpoint__name')).toEqual([
      "Créer une commande (copie)",
    ]);
    expect(texts(".endpoint__name")).toContain("Créer une commande");
    expect(tabCount()).toBe(1);
  });

  it("« Délier du contrat » laisse l'opération montrée ; « Annuler » la relie", async () => {
    await openPage();
    await openEndpoint(page(), "POST /orders");
    await detailAction(page(), "Délier du contrat");
    await wait(AUTOSAVE_MS + 50);
    await flushPromises();
    expect(core.workbench.requests.get(CREER)?.contract).toBeUndefined();
    expect(shown()).toBe("POST /orders");
    expect(page().get(".operation__text").text()).toContain("n'a pas encore de requête");

    await click(page(), ".toast button", "Annuler");
    expect(await useWorkbenchStore().saveAll()).toEqual([]);
    await flushPromises();
    expect(core.workbench.requests.get(CREER)?.contract).toEqual({
      file: CONTRACT,
      operation: "POST /orders",
    });
    expect(shownName(page())).toBe("Créer une commande");
  });

  it("mis à la corbeille : son opération reste montrée, « Annuler » le retrouve", async () => {
    await openPage();
    await openEndpoint(page(), "POST /orders");
    await detailAction(page(), "Mettre à la corbeille");
    expect([shown(), tabCount()]).toEqual(["POST /orders", 1]);
    expect(page().find(".operation").exists()).toBe(true);
    await click(page(), ".toast button", "Annuler");
    expect(shownName(page())).toBe("Créer une commande");
  });

  it("renommé ici ou dans la barre latérale, il garde sa place et reste montré", async () => {
    await openPage();
    await openEndpoint(page(), "POST /orders");
    const name = page().get(".contract__detail .editor__name input");
    await name.setValue("Passer commande");
    await name.trigger("blur");
    await flushPromises();
    expect(shown()).toBe("POST /orders");
    expect(texts(".endpoint__name").slice(0, 2)).toEqual([
      "Lister les commandes",
      "Passer commande",
    ]);
  });
});

describe("source du contrat (CO8)", () => {
  it("prend la place des endpoints ; « ‹ Endpoints » y ramène, le focus sur l'endpoint montré", async () => {
    await openPage();
    await openEndpoint(page(), "POST /orders");
    await barAction(page(), "Source");
    expect(page().find(".endpoints").exists()).toBe(false);
    expect(flat(page().get(".source__facts").text())).toBe("OpenAPI 3.0.3 · http://127.0.0.1:8080");
    // Rien à enregistrer : le seul bouton plein attend une modification.
    expect(page().get(".source .button--primary").attributes("disabled")).toBeDefined();
    const back = page().get<HTMLButtonElement>(".source__back");
    back.element.focus();
    await back.trigger("click");
    await flushPromises();
    expect(shown()).toBe("POST /orders");
    expect(document.activeElement?.getAttribute("data-endpoint")).toBe("POST /orders");
  });

  it("modifiée, elle attend : la barre et « ⋯ » le disent, et y mènent", async () => {
    await openPage();
    await barAction(page(), "Source");
    await page().get(".source__editor").setValue("openapi: 3.0.3\n# à finir\n");
    // Sur la page de la source, elle le dit elle-même.
    expect(page().get(".source__state").text()).toBe("● Modifiée");
    expect(page().get(".contract-bar").text()).not.toContain("Source modifiée");
    await click(page(), ".source__back");
    const waiting = page()
      .findAll(".contract-bar__last")
      .find((b) => b.text().includes("Source modifiée"));
    await click(page(), ".contract-bar__more");
    expect(flat(page().get('.contract-bar [role="menuitem"]:last-of-type').text())).toContain(
      "● Modifiée",
    );
    await waiting?.trigger("click");
    await flushPromises();
    expect(page().get<HTMLTextAreaElement>(".source__editor").element.value).toContain("à finir");
  });

  it("un contrat sans opération le dit et mène à sa source", async () => {
    await openPage({ operations: [] }, noRequest);
    expect(page().get(".contract__hint").text()).toBe("Ce contrat ne décrit aucune opération.");
    await click(page(), ".contract__start button", "Compléter la source");
    expect(page().find(".source__editor").exists()).toBe(true);
  });

  it("illisible, le contrat s'ouvre sur sa source ; ses requêtes restent dans la liste", async () => {
    await openPage({ error: "YAML invalide, ligne 3." });
    expect(page().get(".source__error").text()).toBe(
      "Contrat illisible : YAML invalide, ligne 3. Corrigez la source.",
    );
    await click(page(), ".source__back");
    expect(flat(page().get(".contract__alert").text())).toBe(
      "Contrat illisible : YAML invalide, ligne 3. Corriger la source",
    );
    expect(texts(".endpoint__name")).toEqual(["Créer une commande", "Lister les commandes"]);
    await send();
    expect(callsOf("request_send")).toHaveLength(1);
    await click(page(), ".contract__link", "Corriger la source");
    expect(page().find(".source__editor").exists()).toBe(true);
  });
});

describe("place de la réponse et largeur (CO11, R8)", () => {
  it("Ctrl+J la met dessous ; dans sa fenêtre, elle suit l'endpoint choisi", async () => {
    await openPage();
    const response = (): DOMWrapper<Element> =>
      page().find('.contract__detail [role="tablist"][aria-label="Réponse"]');
    expect(page().find(".contract__detail .editor--stacked").exists()).toBe(false);
    window.dispatchEvent(new KeyboardEvent("keydown", { code: "KeyJ", key: "j", ctrlKey: true }));
    await flushPromises();
    expect(page().find(".contract__detail .editor--stacked").exists()).toBe(true);
    expect(response().exists()).toBe(true);

    await useWindowsStore().detachResult();
    await flushPromises();
    expect(response().exists()).toBe(false);
    // Le cœur donne la requête active à la fenêtre de la réponse (R1).
    for (const [id, path] of [
      ["POST /orders", CREER],
      ["GET /orders", LISTER],
    ] as const) {
      await openEndpoint(page(), id);
      expect(callsOf("layout_show_step").at(-1)?.args.step).toEqual({ kind: "request", path });
      expect(activeRequest(core.windows)).toEqual({ projectId: BOUTIQUE_TESTS, path });
    }
  });

  it("étroite : endpoints au-dessus ; ce qui n'a plus la place passe sous « ⋯ » ou en infobulle", async () => {
    // happy-dom ne mesure rien : chaque élément observé reçoit la même largeur.
    vi.stubGlobal(
      "ResizeObserver",
      class {
        constructor(private readonly notify: (entries: unknown[]) => void) {}
        observe(): void {
          this.notify([{ contentRect: { width: 480 } }]);
        }
        unobserve(): void {
          return;
        }
        disconnect(): void {
          return;
        }
      },
    );
    await openPage({}, (c) => {
      c.workbench.now = Date.now();
    });
    expect(page().find(".contract__body--stacked").exists()).toBe(true);
    expect(page().find(".contract-bar__crumb, .contract-bar__version").exists()).toBe(false);
    expect(page().find(".contract__detail .add-to-test").exists()).toBe(false);
    expect((await detailMenu())[0]).toBe("Ajouter à un test");
    await runAll();
    const last = page().get(".contract-bar__last");
    expect(flat(last.text())).toBe("✓ Réussi, voir le run");
    expect(last.attributes("title")).toBe("✓ Réussi à l'instant · Voir le run");
  });
});

describe("brouillons et fichiers (CO12)", () => {
  it("chaque endpoint s'enregistre seul ; l'onglet dit qu'une modification attend", async () => {
    await openPage();
    await page().get(".contract__detail .editor__url").setValue("{{baseUrl}}/v2/orders");
    await flushPromises();
    expect(page().find(".zone__tab--preview").exists()).toBe(false);
    expect(page().find(".zone__dirty").exists()).toBe(true);
    // Un autre endpoint montré entre-temps : la modification s'enregistre quand même.
    await openEndpoint(page(), "POST /orders");
    await wait(AUTOSAVE_MS + 50);
    await flushPromises();
    expect(core.workbench.requests.get(LISTER)?.url).toBe("{{baseUrl}}/v2/orders");
    expect(page().find(".zone__dirty").exists()).toBe(false);
  });

  it("fermer l'onglet enregistre ses endpoints et sa source ; un refus le garde ouvert", async () => {
    await openPage();
    await page().get(".contract__detail .editor__url").setValue("{{baseUrl}}/v2/orders");
    await barAction(page(), "Source");
    const relue = "openapi: 3.0.3\ninfo:\n  title: API Commandes\n  version: 2.4.1\n";
    await page().get(".source__editor").setValue(relue);
    core.failNext("request_save", { kind: "io", message: "Disque plein." });
    await click(page(), '[aria-label="Fermer API Commandes"]');
    expect(page().find(".contract").exists()).toBe(true);
    expect(lastToast()?.text()).toContain("Lister les commandes");
    expect(lastToast()?.text()).toContain("Disque plein.");

    await click(page(), '[aria-label="Fermer API Commandes"]');
    expect(page().find(".contract").exists()).toBe(false);
    expect(core.workbench.requests.get(LISTER)?.url).toBe("{{baseUrl}}/v2/orders");
    expect(core.contracts.files.get(CONTRACT)?.source).toBe(relue);
    // Rien ne montre plus ses endpoints : ils sont oubliés.
    expect(useWorkbenchStore().editors[requestKey(BOUTIQUE_TESTS, LISTER)]).toBeUndefined();
  });

  it("supprimé hors d'Arnod sans modification : son opération reste montrée", async () => {
    await openPage();
    await openEndpoint(page(), "POST /orders");
    core.workbench.requests.delete(CREER);
    await core.emit(EVENTS.files, filesChangeLotI(BOUTIQUE_TESTS, { removed: [CREER] }));
    await core.emit(EVENTS.project, {
      projectId: BOUTIQUE_TESTS,
      scope: "tree",
      path: null,
      origin: "",
      renamed: [],
      removed: [],
    });
    await flushPromises();
    expect(shown()).toBe("POST /orders");
    expect(page().find(".operation").exists()).toBe(true);
    expect(tabCount()).toBe(1);
  });

  it("supprimé avec une modification : le brouillon attend une décision, dans la page", async () => {
    await openPage();
    await openEndpoint(page(), "POST /orders");
    await page().get(".contract__detail .editor__url").setValue("{{baseUrl}}/brouillon");
    core.workbench.requests.delete(CREER);
    await core.emit(EVENTS.files, filesChangeLotI(BOUTIQUE_TESTS, { removed: [CREER] }));
    await core.emit(EVENTS.project, {
      projectId: BOUTIQUE_TESTS,
      scope: "tree",
      path: null,
      origin: "",
      renamed: [],
      removed: [],
    });
    await flushPromises();
    expect(page().get(".contract__detail .conflict__title").text()).toContain(
      "supprimée hors d'Arnod",
    );
    expect(texts(".endpoint__row").at(-1)).toBe("Créer une commande Supprimée hors d'Arnod");
    expect(shown()).toBe(CREER);
    expect(texts(".conflict__actions button")).toContain("Abandonner le brouillon");
    // Un autre endpoint reste à portée ; y revenir retrouve le brouillon.
    await openEndpoint(page(), "GET /orders");
    expect(shownName(page())).toBe("Lister les commandes");
    await openEndpoint(page(), CREER);
    await click(page(), ".conflict__actions button", "Abandonner le brouillon");
    expect(shown()).toBe("POST /orders");
    expect(page().find(".operation").exists()).toBe(true);
    expect(endpointIds(page())).not.toContain(CREER);
    expect(page().find(".contract").exists()).toBe(true);
  });

  it("illisible, il le dit à la place de son détail ; la liste reste utilisable", async () => {
    await openPage();
    core.failNext("request_read", { kind: "invalidRequest", message: "YAML invalide." });
    await openEndpoint(page(), "POST /orders");
    const missing = page().get(".request-pane__missing");
    expect(missing.text()).toBe("YAML invalide.");
    await openEndpoint(page(), "GET /orders");
    expect(shownName(page())).toBe("Lister les commandes");
  });

  it("deux pages du même endpoint : la saisie de l'une est lue par l'autre", async () => {
    await openPage();
    await detailAction(page(), "Ouvrir dans un onglet");
    await page().get(".editor__url").setValue("{{baseUrl}}/{{inconnue}}");
    await flushPromises();
    await click(page(), ".zone__tab-button", "API Commandes");
    await wait(300);
    await flushPromises();
    expect(page().get(".contract__detail .unknown__name").text()).toBe("inconnue");
  });

  it("côte à côte, la page et l'onglet du même endpoint partagent la saisie et son envoi", async () => {
    await openPage();
    await detailAction(page(), "Ouvrir dans un onglet");
    await page().get('[aria-label="Diviser à droite"]').trigger("click");
    await flushPromises();
    const urls = (): string[] =>
      page()
        .findAll<HTMLInputElement>(".editor__url")
        .map((input) => input.element.value);
    expect(page().find(".contract").exists()).toBe(true);
    expect(urls()).toEqual(["{{baseUrl}}/orders", "{{baseUrl}}/orders"]);

    await page().findAll(".editor__url")[1]?.setValue("{{baseUrl}}/orders?page=3");
    expect(urls()).toEqual(["{{baseUrl}}/orders?page=3", "{{baseUrl}}/orders?page=3"]);
    await page().findAll(".editor__url")[0]?.setValue("{{baseUrl}}/{{inconnue}}");
    await wait(300);
    await flushPromises();
    expect(texts(".unknown__name")).toEqual(["inconnue", "inconnue"]);

    core.workbench.nextSend = okOutcome();
    await page().findAll(".editor__line button[type=submit]")[1]?.trigger("submit");
    await flushPromises();
    expect(core.calls.filter((c) => c.cmd === "request_send")).toHaveLength(1);
    expect(page().findAll(".code")).toHaveLength(2);
  });
});
