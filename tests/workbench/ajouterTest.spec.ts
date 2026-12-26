/**
 * « Ajouter à un test ▸ » (docs/plan-creer-en-glissant.md, CG5, CG6, R8 ; écran 3.2-c) : la même
 * chose qu'un endpoint glissé dans un test, depuis les menus ⋯ de l'endpoint, d'une requête liée,
 * d'une opération sans requête et de l'éditeur ; fenêtres « Nouveau test » et « Ajouter à un test ».
 */
import { clearMocks } from "@tauri-apps/api/mocks";
import { type DOMWrapper, flushPromises } from "@vue/test-utils";
import { afterEach, describe, expect, it } from "vitest";

import { useWorkbenchStore } from "@/stores/workbench";
import type { RequestDoc } from "@/types/ipc";

import type { FakeCore } from "../fakeCore";
import { newRequest } from "../fakeWorkbench";
import { BOUTIQUE_TESTS, boutiqueSnapshot } from "../fixtures";
import type { AppWrapper } from "../mountApp";
import { click, openProject } from "./helpers";

let app: AppWrapper | undefined;
let core: FakeCore;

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

/** Endpoint « Suivre une commande » de « API Commandes » et sa seconde requête. */
const ENDPOINT = "API Commandes/suivre.yml";
const SECOND = "API Commandes/tracer.yml";
const LINK = { file: "contracts/commandes.yaml", operation: "GET /orders/{id}/tracking" };

/**
 * Projet : « API Commandes » (un endpoint et une opération sans requête) et le test « Clients » ;
 * `setup` en ajoute d'autres.
 */
async function openShop(
  setup?: (core: FakeCore) => void,
  snapshot = boutiqueSnapshot(),
): Promise<void> {
  ({ app, core } = await openProject((c) => {
    c.contracts.files.set(LINK.file, {
      name: "API Commandes",
      version: "2.4.0",
      source: "openapi: 3.0.3\n",
      operations: [
        {
          key: LINK.operation,
          method: "GET",
          path: "/orders/{id}/tracking",
          summary: "Suivre une commande",
          tag: null,
        },
        {
          key: "DELETE /orders/{id}",
          method: "DELETE",
          path: "/orders/{id}",
          summary: "Annuler une commande",
          tag: null,
        },
      ],
    });
    const url = "{{baseUrl}}/orders/{id}/tracking";
    c.workbench.requests.set(ENDPOINT, newRequest("Suivre une commande", { url, contract: LINK }));
    c.workbench.requests.set(SECOND, newRequest("Suivre, colis perdu", { url, contract: LINK }));
    setup?.(c);
  }, snapshot));
  await click(app, ".contract-row__chevron");
  await click(app, ".crow__resource", "/orders");
}

/** Test `path` d'une étape, et ses dossiers parents. */
function addTest(c: FakeCore, path: string, step: Partial<RequestDoc> = {}): void {
  path.split("/").forEach((_, index, parts) => {
    c.workbench.folders.add(parts.slice(0, index + 1).join("/"));
  });
  c.workbench.requests.set(
    `${path}/etape.yml`,
    newRequest(`Étape de ${path}`, { seq: 1, ...step }),
  );
}

/** Dix tests d'une étape à la racine : « Parcours 01 » à « Parcours 10 ». */
function tenTests(c: FakeCore): void {
  for (let n = 1; n <= 10; n += 1) addTest(c, `Parcours ${String(n).padStart(2, "0")}`);
}

/** Ligne du contrat pour l'opération `method`. */
function operation(method: string): DOMWrapper<Element> {
  const found = page()
    .findAll(".crow--operation")
    .find((row) => row.text().includes(method));
  if (!found) throw new Error(`opération introuvable : ${method}`);
  return found;
}

/** Libellés du menu ouvert, sous-menu compris (`›`), dans l'ordre. */
function menu(): string[] {
  return page()
    .findAll('[role="menuitem"]')
    .map((item) => `${item.attributes("data-level") === "1" ? "› " : ""}${label(item)}`);
}

function label(item: DOMWrapper<Element>): string {
  const hint = item.find(":scope > .menu__text > .menu__hint");
  return [item.get(":scope > .menu__text > .menu__label").text(), hint.exists() && hint.text()]
    .filter(Boolean)
    .join(" | ");
}

/** Ouvre le menu ⋯ de l'opération `method`, puis son sous-menu « Ajouter à un test ». */
async function openMenu(method: string): Promise<void> {
  await operation(method).get(".crow__more").trigger("click");
  await flushPromises();
  await click(page(), '[role="menuitem"]', "Ajouter à un test");
}

const sub = (text: string) => click(page(), '[role="menuitem"][data-level="1"]', text);
const toast = () => page().findAll(".toast").at(-1);
const dialog = () => page().get("dialog[open]");
const options = () =>
  dialog()
    .findAll('[role="option"]')
    .map((o) => o.text().replace("✓", "").trim());

describe("menu « Ajouter à un test ▸ » (CG6)", () => {
  it("en tête du ⋯ de l'endpoint : nouveau test, puis les tests du projet", async () => {
    await openShop();
    await openMenu("GET");
    expect(menu()).toEqual([
      "Ajouter à un test",
      "› Nouveau test…",
      "› Clients",
      "Renommer",
      "Dupliquer",
      "Copier ou déplacer…",
      "Mettre à la corbeille",
    ]);
  });

  it("deux clics de plus que ⋯ : l'étape est copiée à la fin, l'endpoint reste (R1, R8)", async () => {
    await openShop();
    await openMenu("GET");
    await sub("Clients");
    const applied = core.calls.filter((c) => c.cmd === "transfer_apply").at(-1)?.args;
    expect({
      destination: applied?.destination,
      mode: applied?.mode,
      linked: core.workbench.requests.get(ENDPOINT)?.contract?.operation,
      toast: toast()?.text(),
      actions: toast()
        ?.findAll("button")
        .map((b) => b.text()),
    }).toEqual({
      destination: { kind: "step", test: "Clients", position: Number.MAX_SAFE_INTEGER },
      mode: "copy",
      linked: LINK.operation,
      toast: expect.stringContaining("« Suivre une commande » ajoutée à « Clients ».") as unknown,
      actions: expect.arrayContaining(["Ouvrir le test", "Annuler"]) as unknown,
    });
  });

  it("les tests ouverts d'abord, huit au plus, puis « Autre test… »", async () => {
    await openShop(tenTests);
    const workbench = useWorkbenchStore();
    // Un test ouvert, puis l'étape d'un autre : le plus récent d'abord.
    await workbench.openTest(BOUTIQUE_TESTS, "Parcours 07");
    await workbench.openRequest(BOUTIQUE_TESTS, "Parcours 09/etape.yml");
    await flushPromises();
    await openMenu("GET");
    expect(menu().filter((item) => item.startsWith("›"))).toEqual([
      "› Nouveau test…",
      "› Parcours 09",
      "› Parcours 07",
      "› Clients",
      "› Parcours 01",
      "› Parcours 02",
      "› Parcours 03",
      "› Parcours 04",
      "› Parcours 05",
      "› Autre test…",
    ]);
  });

  it("deux tests du même nom disent leur dossier ; une utilisation de template est absente (R6)", async () => {
    await openShop((c) => {
      addTest(c, "achat/Payer");
      addTest(c, "retour/v2/Payer");
      c.workbench.folders.add("Relance");
      c.workbench.instances.set("Relance", "templates/Commande");
    });
    await openMenu("GET");
    expect(menu().filter((item) => item.startsWith("›"))).toEqual([
      "› Nouveau test…",
      "› Payer | achat",
      "› Clients",
      "› Payer | retour / v2",
    ]);
  });

  it("une opération sans requête a le même menu, et « Créer la requête » (CG5)", async () => {
    await openShop();
    await openMenu("DELETE");
    const items = menu();
    await sub("Clients");
    const linked = [...core.workbench.requests.values()].filter(
      (r) => r.contract?.operation === "DELETE /orders/{id}",
    );
    const added = [...core.workbench.requests].filter(
      ([path, r]) => path.startsWith("Clients/") && r.method === "DELETE",
    );
    expect({
      items,
      linked: linked.length,
      added: added.map(([, r]) => r.contract ?? null),
    }).toEqual({
      items: ["Ajouter à un test", "› Nouveau test…", "› Clients", "Créer la requête"],
      linked: 1,
      added: [null],
    });
  });

  it("« Créer la requête » la crée et l'ouvre, comme un clic sur l'opération", async () => {
    await openShop();
    await operation("DELETE").get(".crow__more").trigger("click");
    await flushPromises();
    await click(page(), '[role="menuitem"]', "Créer la requête");
    const editor = page().get<HTMLInputElement>('input[aria-label="Nom de la requête"]');
    expect(editor.element.value).toBe("Annuler une commande");
  });

  it("une requête liée et l'éditeur de l'endpoint commencent par la même entrée (R8)", async () => {
    await openShop();
    await click(page(), ".crow__toggle");
    const linked = page()
      .findAll(".linked__row")
      .find((r) => r.text().includes("Suivre, colis perdu"));
    await linked?.get(".linked__more").trigger("click");
    await flushPromises();
    const row = menu()[0];
    await click(page(), '[role="menuitem"]', "Ajouter à un test");
    await sub("Clients");
    const added = toast()?.text();
    await useWorkbenchStore().openRequest(BOUTIQUE_TESTS, ENDPOINT);
    await flushPromises();
    await click(page(), ".editor__menu");
    expect({ row, added, editor: menu().slice(0, 1), items: menu() }).toEqual({
      row: "Ajouter à un test",
      added: expect.stringContaining("« Suivre, colis perdu » ajoutée à « Clients ».") as unknown,
      editor: ["Ajouter à un test"],
      items: expect.not.arrayContaining(["Transférer au référentiel de tests…"]) as unknown,
    });
  });

  it("depuis l'éditeur, la modification en cours part avec la copie", async () => {
    await openShop();
    await useWorkbenchStore().openRequest(BOUTIQUE_TESTS, ENDPOINT);
    await flushPromises();
    await page().get(".editor__url").setValue("{{baseUrl}}/orders/42/tracking");
    await click(page(), ".editor__menu");
    await click(page(), '[role="menuitem"]', "Ajouter à un test");
    await sub("Clients");
    expect(core.workbench.requests.get("Clients/suivre.yml")?.url).toBe(
      "{{baseUrl}}/orders/42/tracking",
    );
  });

  it("« Non classés » garde « Ranger ▾ » : pas de second chemin", async () => {
    await openShop(undefined, { ...boutiqueSnapshot(), inboxProjectId: BOUTIQUE_TESTS });
    await operation("GET").get(".crow__more").trigger("click");
    await flushPromises();
    expect(menu()).toEqual([
      "Renommer",
      "Dupliquer",
      "Copier ou déplacer…",
      "Mettre à la corbeille",
    ]);
  });

  it("au clavier : Maj+F10 sur la ligne, → pour les tests, Entrée (R8)", async () => {
    await openShop();
    const main = operation("GET").get(".crow__main");
    (main.element as HTMLElement).focus();
    await main.trigger("contextmenu");
    await flushPromises();
    const press = async (key: string): Promise<void> => {
      document.activeElement?.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true }));
      await flushPromises();
    };
    await press("ArrowRight");
    await press("ArrowDown");
    const chosen = document.activeElement?.textContent.trim();
    await press("Enter");
    expect({ chosen, toast: toast()?.text() }).toEqual({
      chosen: "Clients",
      toast: expect.stringContaining("ajoutée à « Clients ».") as unknown,
    });
  });
});

describe("fenêtre « Nouveau test » (3.2-c)", () => {
  /** Deux tests de « commandes/v2 » appellent déjà l'opération. */
  function calling(c: FakeCore): void {
    for (const test of ["Suivre", "Relancer"])
      addTest(c, `commandes/v2/${test}`, { url: "{{baseUrl}}/orders/42/tracking" });
  }

  it("propose un nom et le dossier des tests de l'opération ; l'endpoint reste (R1)", async () => {
    await openShop(calling);
    await openMenu("GET");
    await sub("Nouveau test…");
    const name = dialog().get<HTMLInputElement>("input");
    const proposal = {
      title: dialog().get("h2").text(),
      text: dialog().get(".dialog__description").text(),
      name: name.element.value,
      focused: document.activeElement === name.element,
      first: options()[0],
      primary: dialog().get('button[type="submit"]').text(),
    };
    await name.setValue("Suivi");
    await dialog().get("form").trigger("submit");
    await flushPromises();
    expect({
      proposal,
      steps: [...core.workbench.requests.keys()].filter((p) => p.includes("/Suivi/")),
      linked: core.workbench.requests.get(ENDPOINT)?.contract?.operation,
      open: page().find("dialog[open]").exists(),
      toast: toast()?.text(),
    }).toEqual({
      proposal: {
        title: "Nouveau test",
        text: "Une copie de « Suivre une commande » en devient la première étape ; l'endpoint reste dans son contrat.",
        name: "GET orders {id} tracking",
        focused: true,
        first: "commandes / v2proposé",
        primary: "Créer le test",
      },
      steps: ["commandes/v2/Suivi/suivre.yml"],
      linked: LINK.operation,
      open: false,
      toast: expect.stringContaining("Test « Suivi » créé.") as unknown,
    });
  });

  it("un nom déjà pris est dit dans la fenêtre ; vide, « Créer le test » attend", async () => {
    await openShop();
    await openMenu("GET");
    await sub("Nouveau test…");
    await dialog().get("input").setValue("Clients");
    await dialog().get("form").trigger("submit");
    await flushPromises();
    const error = dialog().get('[role="alert"]').text();
    await dialog().get("input").setValue("  ");
    const submit = dialog().get<HTMLButtonElement>('button[type="submit"]');
    expect({ error, waits: submit.element.disabled }).toEqual({
      error: "« Clients » existe déjà dans ce dossier.",
      waits: true,
    });
  });

  it("une opération sans requête a aussi ses propositions ; annuler n'écrit rien (CG5)", async () => {
    await openShop((c) => {
      addTest(c, "commandes/Annuler", { method: "DELETE", url: "{{baseUrl}}/orders/42" });
    });
    const before = core.workbench.requests.size;
    await openMenu("DELETE");
    await sub("Nouveau test…");
    const name = dialog().get<HTMLInputElement>("input").element.value;
    const first = options()[0];
    await click(page(), "dialog[open] button", "Annuler");
    expect({ name, first, written: core.workbench.requests.size - before }).toEqual({
      name: "DELETE orders {id}",
      first: "commandesproposé",
      written: 0,
    });
  });
});

describe("fenêtre « Ajouter à un test » (3.2-c)", () => {
  it("cherche parmi tous les tests, ceux qui appellent l'opération en tête", async () => {
    await openShop((c) => {
      tenTests(c);
      addTest(c, "Suivi", { url: "{{baseUrl}}/orders/42/tracking" });
    });
    await openMenu("GET");
    await sub("Autre test…");
    const groups = dialog()
      .findAll('[role="group"]')
      .map((g) => g.attributes("aria-label"));
    const first = options()[0];
    const search = dialog().get<HTMLInputElement>('input[type="search"]');
    const focused = document.activeElement === search.element;
    await search.setValue("parcours 0");
    // ↓ choisit la suivante, le curseur reste dans la recherche ; Entrée ajoute.
    await search.trigger("keydown", { key: "ArrowDown" });
    const chosen = dialog().get('[role="option"][aria-selected="true"]').text();
    await dialog().get("form").trigger("submit");
    await flushPromises();
    expect({
      groups,
      first,
      focused,
      found: chosen.includes("Parcours 02"),
      added: core.workbench.requests.has("Parcours 02/suivre.yml"),
      linked: core.workbench.requests.get(ENDPOINT)?.contract?.operation,
      open: page().find("dialog[open]").exists(),
    }).toEqual({
      groups: ["Appellent déjà cette opération", "Autres tests"],
      first: "Suivi1 étape",
      focused: true,
      found: true,
      added: true,
      linked: LINK.operation,
      open: false,
    });
  });

  it("sans résultat, le dit et n'ajoute rien", async () => {
    await openShop(tenTests);
    await openMenu("GET");
    await sub("Autre test…");
    await dialog().get('input[type="search"]').setValue("introuvable");
    expect({
      text: dialog().text().includes("Aucun test ne correspond."),
      waits: dialog().get<HTMLButtonElement>('button[type="submit"]').element.disabled,
    }).toEqual({ text: true, waits: true });
  });
});
