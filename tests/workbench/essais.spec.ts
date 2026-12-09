import { clearMocks } from "@tauri-apps/api/mocks";
import { flushPromises } from "@vue/test-utils";
import { afterEach, describe, expect, it, vi } from "vitest";

import { useDialogStore } from "@/stores/dialogs";
import { useNavigationStore } from "@/stores/navigation";
import { useWorkbenchStore } from "@/stores/workbench";

import type { FakeCore } from "../fakeCore";
import { newRequest } from "../fakeWorkbench";
import { AUTH_SSO, BOUTIQUE, BOUTIQUE_TESTS, boutiqueSnapshot } from "../fixtures";
import type { AppWrapper } from "../mountApp";
import { click, openProject } from "./helpers";

/** Essais de « Non classés » : chemin généralisé (2.2-c), transfert au référentiel (2.2-b). */
let app: AppWrapper | undefined;

afterEach(() => {
  app?.unmount();
  app = undefined;
  clearMocks();
  vi.unstubAllGlobals();
  document.body.innerHTML = "";
});

const FILE = "contracts/api-boutique-dev.yaml";
const PATH = "api.boutique.dev/essai-3.yml";

/** Ouvre l'essai 3 (`GET /orders/42/tracking`) d'un projet tenu pour « Non classés ». */
/** `inbox` : le projet tient lieu de « Non classés » (2.2-b), sinon la requête est celle d'un
 * contrat du projet (3.2-c) ; `assertions` : nombre d'assertions actives de la requête. */
async function openTrial(
  options: { inbox?: boolean; assertions?: number } = {},
): Promise<{ app: AppWrapper; core: FakeCore }> {
  const snapshot = boutiqueSnapshot();
  // Le projet ouvert tient lieu de « Non classés » : ses essais montrent « Requête au point ? ».
  snapshot.inboxProjectId = options.inbox === false ? null : BOUTIQUE_TESTS;
  const opened = await openProject((core) => {
    core.contracts.files.set(FILE, {
      name: "api.boutique.dev",
      version: "0.0.0",
      deduced: true,
      wsdl: false,
      source: "openapi: 3.1.0\n",
      operations: [
        {
          key: "GET /orders/42/tracking",
          method: "GET",
          path: "/orders/42/tracking",
          summary: null,
          tag: null,
        },
      ],
    });
    core.workbench.folders.add("api.boutique.dev");
    core.workbench.requests.set(
      PATH,
      newRequest("Essai 3", {
        url: "https://api.boutique.dev/orders/42/tracking",
        contract: { file: FILE, operation: "GET /orders/42/tracking" },
      }),
    );
    const request = core.workbench.requests.get(PATH);
    if (request && options.assertions !== undefined) {
      const first = request.assertions[0];
      request.assertions = first
        ? Array.from({ length: options.assertions }, (_, i) => ({ ...first, id: `a${String(i)}` }))
        : [];
    }
  }, snapshot);
  await useWorkbenchStore().openRequest(BOUTIQUE_TESTS, PATH);
  await flushPromises();
  return opened;
}

describe("chemin généralisé d'un essai (2.2-c)", () => {
  it("propose /orders/{id}/tracking ; « Généraliser » change l'adresse et l'opération", async () => {
    let core: FakeCore;
    ({ app, core } = await openTrial());
    const banner = app.get(".generalize");
    const text = banner.text().replace(/\s+/g, " ");
    await click(app, ".generalize button", "Généraliser");
    const saved = core.workbench.requests.get(PATH);
    expect({
      proposed: text.includes("/orders/{id}/tracking") && text.includes("42"),
      url: saved?.url,
      operation: saved?.contract?.operation,
      param: saved?.params.find((p) => p.kind === "path"),
      banner: app.find(".generalize").exists(),
    }).toEqual({
      proposed: true,
      url: "https://api.boutique.dev/orders/{id}/tracking",
      operation: "GET /orders/{id}/tracking",
      param: { name: "id", value: "42", enabled: true, kind: "path", description: "" },
      banner: false,
    });
  });

  it("« Garder tel quel » retire la proposition sans rien changer", async () => {
    let core: FakeCore;
    ({ app, core } = await openTrial());
    await click(app, ".generalize button", "Garder tel quel");
    expect({
      banner: app.find(".generalize").exists(),
      url: core.workbench.requests.get(PATH)?.url,
      kept: core.commands().includes("trial_keep_path"),
    }).toEqual({
      banner: false,
      url: "https://api.boutique.dev/orders/42/tracking",
      kept: true,
    });
  });
});

/** Une option de « Ranger dans » : début estompé, nom et note, séparés par « | ». */
function option(o: { find: AppWrapper["find"]; get: AppWrapper["get"] }): string {
  const part = (selector: string): string =>
    o.find(selector).exists() ? o.get(selector).text() : "";
  return [part(".choices__prefix"), part(".choices__name"), part(".choices__note")].join("|");
}

/** « Ranger ▾ » de la ligne de titre d'un essai (2.2-a), puis l'entrée `label`. */
async function ranger(app: AppWrapper, label: string): Promise<void> {
  await click(app, ".trial-filing");
  await click(app, '[role="menuitem"]', label);
}

describe("« Ranger ▾ » d'un essai (2.2-a ; étude des parcours, D6, D7)", () => {
  it("un seul « Ranger ▾ » dans la ligne de titre ; plus de carte « Requête au point ? »", async () => {
    ({ app } = await openTrial());
    expect({
      buttons: app.findAll(".editor__title .trial-filing").map((b) => b.text()),
      card: app.text().includes("Requête au point ?"),
    }).toEqual({ buttons: ["Ranger ▾"], card: false });
    // Au clavier : ↓ sur le bouton ouvre le menu, Échap le referme et rend le focus au bouton.
    const button = app.get(".trial-filing");
    (button.element as HTMLElement).focus();
    await button.trigger("keydown", { key: "ArrowDown" });
    await flushPromises();
    expect(app.findAll('[role="menuitem"]').map((i) => i.text())).toEqual([
      "Comme test du référentiel…",
      "Dans un projet…",
    ]);
    const menu = app.get('[role="menu"]');
    await menu.trigger("keydown", { key: "Escape" });
    await flushPromises();
    expect(app.find('[role="menu"]').exists()).toBe(false);
    expect(document.activeElement?.classList.contains("trial-filing")).toBe(true);
  });

  it("hors de « Non classés », une requête liée n'a pas de « Ranger ▾ »", async () => {
    ({ app } = await openTrial({ inbox: false }));
    expect(app.find(".trial-filing").exists()).toBe(false);
  });
});

describe("transfert au référentiel de tests (2.2-b)", () => {
  it("nom tiré de l'opération ; l'essai devient l'étape 1 sans lien au contrat ; « Annuler »", async () => {
    let core: FakeCore;
    ({ app, core } = await openTrial());
    await ranger(app, "Comme test du référentiel…");
    const dialog = app.get(".transfer");
    const proposed = (dialog.get("input").element as HTMLInputElement).value;
    await dialog.get("input").setValue("Suivre une commande");
    await dialog.trigger("submit");
    await flushPromises();
    const step = core.workbench.requests.get("Suivre une commande/essai-3.yml");
    const toast = app.get(".toast");
    const moved = {
      proposed,
      call: core.calls.find((c) => c.cmd === "transfer_apply")?.args,
      contract: step?.contract,
      seq: step?.seq,
      gone: !core.workbench.requests.has(PATH),
      toast: toast.find(".toast__message").text(),
      actions: toast.findAll(".toast__action").map((b) => b.text()),
    };
    await click(app, ".toast__action", "Annuler");
    expect({
      ...moved,
      undone: core.workbench.requests.has(PATH),
      folder: core.workbench.folders.has("Suivre une commande"),
    }).toEqual({
      proposed: "GET orders 42 tracking",
      call: {
        project: BOUTIQUE_TESTS,
        path: PATH,
        target: BOUTIQUE_TESTS,
        destination: { kind: "newTest", folder: "", name: "Suivre une commande" },
        mode: "move",
      },
      contract: undefined,
      seq: 1,
      gone: true,
      toast: "« Suivre une commande » rejoint le référentiel de tests.",
      actions: ["Ouvrir le test", "Annuler"],
      undone: true,
      folder: false,
    });
  });

  it("« Ouvrir le test » de la notification ouvre le test créé", async () => {
    ({ app } = await openTrial());
    await ranger(app, "Comme test du référentiel…");
    await app.get(".transfer").trigger("submit");
    await flushPromises();
    await click(app, ".toast__action", "Ouvrir le test");
    expect(app.get(".zone__tab--active").text()).toContain("GET orders 42 tracking");
  });

  it("AM8 : l'essai rejoint le référentiel ; « et son assertion » accordé", async () => {
    ({ app } = await openTrial());
    await ranger(app, "Comme test du référentiel…");
    expect(app.get("dialog[open] .dialog__description").text()).toBe(
      "« Essai 3 » devient l'étape 1 d'un nouveau test.",
    );
    expect(app.get(".transfer__summary").text()).toContain(
      "Repris tels quels : la requête et son assertion deviennent la première étape du test.",
    );
    expect(app.get(".transfer__summary").text().replace(/\s+/g, " ")).toContain(
      "elle quitte l'endpoint GET /orders/42/tracking et ne sera plus vérifiée contre lui.",
    );
  });

  it("« Ranger dans » groupe les dossiers par projet ; ↑ ↓ choisissent au clavier", async () => {
    let core: FakeCore;
    ({ app, core } = await openTrial());
    await ranger(app, "Comme test du référentiel…");
    const list = app.get('.transfer [role="listbox"]');
    const groups = list.findAll('[role="group"]').map((g) => g.attributes("aria-label"));
    // Le référentiel seulement : le dossier où « Non classés » range ses essais n'en est pas.
    const offered = list.findAll('[role="option"]').map((o) => option(o));
    const selected = (): string => option(list.get('[role="option"][aria-selected="true"]'));
    const first = selected();
    await list.trigger("keydown", { key: "ArrowDown" });
    const next = selected();
    await list.trigger("keydown", { key: "End" });
    const last = list.findAll('[role="option"]').at(-1);
    await app.get(".transfer").trigger("submit");
    await flushPromises();
    expect({
      groups,
      offered,
      first,
      next,
      lastSelected: last?.attributes("aria-selected"),
      target: core.calls.find((c) => c.cmd === "transfer_apply")?.args.target,
    }).toEqual({
      groups: ["boutique-tests", "auth-sso"],
      offered: ["|Référentiel de tests|", "|Référentiel de tests|"],
      first: "|Référentiel de tests|",
      next: "|Référentiel de tests|",
      lastSelected: "true",
      target: "p-auth-sso",
    });
  });

  it("un nom déjà pris reste affiché dans la fenêtre, rien n'est déplacé", async () => {
    let core: FakeCore;
    ({ app, core } = await openTrial());
    core.workbench.folders.add("Clients");
    await ranger(app, "Comme test du référentiel…");
    const dialog = app.get(".transfer");
    await dialog.get("input").setValue("Clients");
    await dialog.trigger("submit");
    await flushPromises();
    expect({
      error: app.find(".transfer__error").text(),
      kept: core.workbench.requests.has(PATH),
    }).toEqual({ error: "« Clients » existe déjà dans ce dossier.", kept: true });
  });
});

describe("transfert d'un endpoint au référentiel de tests (3.2-c)", () => {
  it("part du menu ⋯ ; accord au pluriel et sans assertion", async () => {
    ({ app } = await openTrial({ inbox: false, assertions: 2 }));
    await click(app, ".editor__menu");
    expect(app.findAll('[role="menuitem"]').map((i) => i.text())).toEqual(
      expect.arrayContaining([
        "Transférer au référentiel de tests…",
        "Transférer vers les templates…",
      ]),
    );
    await click(app, '[role="menuitem"]', "Transférer au référentiel de tests…");
    expect(app.get("dialog[open] .dialog__description").text()).toBe(
      "La requête « Essai 3 » devient l'étape 1 d'un nouveau test.",
    );
    expect(app.get(".transfer__summary").text()).toContain(
      "Repris tels quels : la requête et ses 2 assertions deviennent la première étape du test.",
    );
    app.unmount();
    ({ app } = await openTrial({ inbox: false, assertions: 0 }));
    await click(app, ".editor__menu");
    await click(app, '[role="menuitem"]', "Transférer au référentiel de tests…");
    expect(app.get(".transfer__summary").text()).toContain(
      "Repris tels quels : la requête, sans assertion, devient la première étape du test.",
    );
  });

  it("propose le dossier des autres tests de l'opération et les tests qui l'appellent", async () => {
    let core: FakeCore;
    ({ app, core } = await openTrial({ inbox: false }));
    // Deux tests de « commandes/v2 » appellent déjà GET /orders/{id}/tracking.
    for (const test of ["Suivre", "Relancer"]) {
      core.workbench.requests.set(
        `commandes/v2/${test}/etape.yml`,
        newRequest(`${test} : étape`, { url: "{{baseUrl}}/orders/42/tracking", seq: 1 }),
      );
    }
    core.workbench.requests.set(
      "commandes/autre/Lister/etape.yml",
      newRequest("Lister", { url: "{{baseUrl}}/orders", seq: 1 }),
    );
    await click(app, ".editor__menu");
    await click(app, '[role="menuitem"]', "Transférer au référentiel de tests…");
    const list = app.get('.transfer [role="listbox"]');
    const options = list.findAll('[role="option"]').map(option);
    const groups = list.findAll('[role="group"]').map((g) => g.attributes("aria-label"));
    const description = app.get("dialog[open] .dialog__description").text();
    // Le test existant : le nom est celui du test, l'étape va à la fin.
    const relancer = list.findAll('[role="option"]').find((o) => o.text().includes("Relancer"));
    await relancer?.trigger("click");
    const disabled = (app.get(".transfer input").element as HTMLInputElement).disabled;
    await app.get(".transfer").trigger("submit");
    await flushPromises();
    expect({
      first: options[0],
      groups,
      steps: options.filter((o) => o.includes("devient l'étape")),
      description,
      disabled,
      call: core.calls.find((c) => c.cmd === "transfer_apply")?.args.destination,
      toast: app.get(".toast__message").text(),
    }).toEqual({
      first: "commandes /|v2|proposé",
      groups: ["Un nouveau test dans", "Comme étape d'un test existant"],
      steps: [
        "commandes / v2 /|Relancer|1 étape · devient l'étape 2",
        "commandes / v2 /|Suivre|1 étape · devient l'étape 2",
      ],
      description:
        "La requête « Essai 3 » devient une étape d'un nouveau test ou d'un test existant.",
      disabled: true,
      call: { kind: "step", test: "commandes/v2/Relancer", position: 1 },
      toast: "« Essai 3 » rejoint le test « Relancer ».",
    });
  });
});

describe("ranger les essais dans un projet (2.2-d)", () => {
  it("le menu d'un contrat déduit range ses essais ; la notification propose « Annuler »", async () => {
    let core: FakeCore;
    ({ app, core } = await openTrial());
    await click(app, 'button[aria-label="Actions pour le contrat api.boutique.dev"]');
    await click(app, '[role="menuitem"]', "Ranger dans un projet…");
    const dialog = app.get(".filing");
    const options = dialog.findAll('[role="option"]').map((o) => option(o));
    await dialog.trigger("submit");
    await flushPromises();
    const call = core.calls.find((c) => c.cmd === "trial_file")?.args;
    const toast = app.get(".toast").text();
    await click(app, ".toast button", "Annuler");
    expect({
      options,
      call,
      toast: toast.includes("1 essai rangé dans auth-sso › api.boutique.dev"),
      undone: core.workbench.requests.has(PATH),
    }).toEqual({
      options: ["|auth-sso|"],
      call: { project: BOUTIQUE_TESTS, contract: FILE, target: "p-auth-sso", into: null },
      toast: true,
      undone: true,
    });
  });
});

describe("« Ranger ▾ › Dans un projet… » (2.2-d ; étude des parcours, D7)", () => {
  it("propose le dernier projet ouvert du workspace ; range les essais du contrat déduit", async () => {
    let core: FakeCore;
    ({ app, core } = await openTrial());
    const navigation = useNavigationStore();
    navigation.showProject(AUTH_SSO, BOUTIQUE);
    navigation.showProject(BOUTIQUE_TESTS, BOUTIQUE);
    await flushPromises();
    await ranger(app, "Dans un projet…");
    const dialog = app.get(".filing");
    const projects = dialog.findAll('[role="option"]').map(option);
    const selected = dialog.get('[role="option"][aria-selected="true"]');
    await dialog.trigger("submit");
    await flushPromises();
    expect({
      projects,
      selected: option(selected),
      call: core.calls.find((c) => c.cmd === "trial_file")?.args,
      toast: app.get(".toast__message").text(),
    }).toEqual({
      projects: ["|auth-sso|dernier ouvert"],
      selected: "|auth-sso|dernier ouvert",
      call: { project: BOUTIQUE_TESTS, contract: FILE, target: AUTH_SSO, into: null },
      toast: "1 essai rangé dans auth-sso › api.boutique.dev.",
    });
  });

  it("« Créer un projet… » ferme la fenêtre et ouvre celle du nouveau projet", async () => {
    ({ app } = await openTrial());
    await ranger(app, "Dans un projet…");
    await click(app, ".filing__create");
    expect({
      filing: app.find("dialog[open] .filing").exists(),
      created: useDialogStore().newProject,
    }).toEqual({ filing: false, created: { workspaceId: BOUTIQUE } });
  });
});

describe("résultat d'un essai (2.2-a ; étude des parcours, X2)", () => {
  it("un essai de « Non classés » garde déjà sa réponse : pas de « Garder comme réponse attendue »", async () => {
    ({ app } = await openTrial());
    await app.get(".editor__line").trigger("submit");
    await flushPromises();
    expect(app.get(".result__status").text()).toContain("200 OK");
    expect(app.find(".result__keep").exists()).toBe(false);
    // L'essai est lié à un contrat : « Réponses attendues » est dans la rangée, pas « Plus ▾ ».
    expect(app.findAll(".result__tab").map((t) => t.text())).toContain("Réponses attendues");
    await click(app, ".result__more");
    expect(app.findAll('[role="menu"] [role^="menuitem"]').map((i) => i.text())).toEqual([
      "Chronologie",
    ]);
  });

  it("la même requête liée hors de « Non classés » propose de garder sa réponse", async () => {
    ({ app } = await openTrial({ inbox: false }));
    await app.get(".editor__line").trigger("submit");
    await flushPromises();
    expect(app.get(".result__keep").text()).toBe("Garder comme réponse attendue");
  });
});
