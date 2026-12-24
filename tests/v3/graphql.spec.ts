import { clearMocks } from "@tauri-apps/api/mocks";
import { flushPromises } from "@vue/test-utils";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { FakeCore } from "../fakeCore";
import { graphqlRequest } from "../fakeWorkbench";
import { boutiqueSchema } from "../fakeV3";
import { type AppWrapper } from "../mountApp";
import { click, openProject } from "../workbench/helpers";

/** V3 lot A : requête GraphQL (docs/plan-v3.md, GQ1 à GQ5, R5, R6, écran 4.5-a). */
let app: AppWrapper | undefined;

afterEach(() => {
  app?.unmount();
  app = undefined;
  clearMocks();
  vi.unstubAllGlobals();
  document.body.innerHTML = "";
});

const QUERY = "query Commande($id: ID!) {\n  order(id: $id) {\n    \n  }\n}";

async function openOrder(withSchema = false): Promise<{ app: AppWrapper; core: FakeCore }> {
  const opened = await openProject((core) => {
    core.workbench.requests.set(
      "lire-commande.yml",
      graphqlRequest("Lire une commande (GraphQL)", {
        graphql: { query: QUERY, variables: '{\n  "id": "{{orderId}}"\n}' },
      }),
    );
    if (withSchema) {
      const projectId = core.snapshot().projects.find((p) => p.name === "boutique-tests")?.id;
      core.uploads.schemas.set(`${String(projectId)}\n{{baseUrl}}/graphql`, boutiqueSchema());
    }
  });
  await click(opened.app, '[role="treeitem"]', "Lire une commande (GraphQL)");
  await flushPromises();
  return opened;
}

async function waitSave(): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, 700));
  await flushPromises();
}

describe("requête GraphQL (4.5-a)", () => {
  it("GQ1 : « Requête GraphQL » du menu « + » crée une requête marquée GQL", async () => {
    let core;
    ({ app, core } = await openProject());
    await click(app, '[aria-label="Ajouter au projet boutique-tests"]');
    await click(app, '[role="menuitem"]', "Requête GraphQL");
    expect(core.calls.find((c) => c.cmd === "tree_create_request")?.args).toMatchObject({
      protocol: "graphql",
    });
    const created = [...core.workbench.requests.values()].find(
      (r) => r.name === "Nouvelle requête GraphQL",
    );
    expect(created?.protocol).toBe("graphql");
  });

  it("GQ1 : onglets Requête, En-têtes, Auth ; marque GQL, sans méthode", async () => {
    ({ app } = await openOrder());
    expect(app.findAll(".editor__tab").map((t) => t.text().replace(/\d+$/, "").trim())).toEqual([
      "Requête",
      "En-têtes",
      "Auth",
    ]);
    expect(app.get(".editor__method--gql").text()).toBe("GQL");
    expect(app.find("select.editor__method").exists()).toBe(false);
    expect(app.findAll(".zone__badge").map((b) => b.text())).toContain("GQL");
    // L'éditeur s'ouvre sur la requête et ses variables.
    expect(app.get(".graphql__text--query").element).toHaveProperty("value", QUERY);
    expect(app.get(".graphql__text--variables").element).toHaveProperty(
      "value",
      '{\n  "id": "{{orderId}}"\n}',
    );
  });

  it("GQ2 : la requête et les variables modifiées s'enregistrent", async () => {
    let core;
    ({ app, core } = await openOrder());
    await app.get(".graphql__text--variables").setValue('{ "id": "ord_1" }');
    await waitSave();
    expect(core.workbench.requests.get("lire-commande.yml")?.graphql.variables).toBe(
      '{ "id": "ord_1" }',
    );
  });

  it("GQ5 : l'assertion « errors n'existe pas » est proposée d'office", async () => {
    let core;
    ({ app, core } = await openOrder());
    const request = core.workbench.requests.get("lire-commande.yml");
    expect(request?.assertions[0]).toMatchObject({
      target: "body.errors",
      operator: "isUndefined",
    });
  });

  it("GQ4 : « Lire le schéma » lit par introspection et annonce le nombre de types", async () => {
    let core;
    ({ app, core } = await openOrder());
    expect(app.get(".graphql__schema").text()).toContain("pas encore lu");
    await click(app, ".graphql__schema button", "Lire le schéma");
    await flushPromises();
    const call = core.calls.find((c) => c.cmd === "graphql_introspect");
    expect(call?.args).toMatchObject({ path: "lire-commande.yml" });
    expect(app.get(".graphql__schema").text()).toContain("lu par introspection · 42 types");
  });

  it("GQ4 : une introspection refusée est expliquée, la requête reste utilisable", async () => {
    let core;
    ({ app, core } = await openOrder());
    core.uploads.nextSchema = "Le serveur ne donne pas son schéma (introspection désactivée ?).";
    await click(app, ".graphql__schema button", "Lire le schéma");
    await flushPromises();
    expect(app.get(".graphql__problem").text()).toContain("introspection désactivée");
  });

  it("R6 : la saisie propose les champs du type courant ; Entrée insère, Échap ferme", async () => {
    ({ app } = await openOrder(true));
    await flushPromises();
    const field = app.get(".graphql__text--query");
    const element = field.element as HTMLTextAreaElement;
    const text = "query Commande($id: ID!) {\n  order(id: $id) {\n    st";
    await field.setValue(`${text}\n  }\n}`);
    element.setSelectionRange(text.length, text.length);
    await field.trigger("input");
    await new Promise((resolve) => setTimeout(resolve, 200));
    await flushPromises();
    const options = app.findAll('[role="option"]');
    expect(options.map((o) => o.get(".graphql__name").text())).toEqual(["status"]);
    expect(field.attributes("aria-activedescendant")).toBe(options[0]?.element.id);
    await field.trigger("keydown", { key: "Enter" });
    await flushPromises();
    expect(element.value).toContain("    status\n  }");
    expect(app.findAll('[role="option"]').filter((o) => o.isVisible())).toHaveLength(0);
  });

  it("R6 : entre parenthèses, les arguments du champ", async () => {
    ({ app } = await openOrder(true));
    await flushPromises();
    const field = app.get(".graphql__text--query");
    const element = field.element as HTMLTextAreaElement;
    const text = "query {\n  order(";
    await field.setValue(`${text})\n}`);
    element.setSelectionRange(text.length, text.length);
    await field.trigger("input");
    await new Promise((resolve) => setTimeout(resolve, 200));
    await flushPromises();
    const option = app.get('[role="option"]');
    expect(option.text()).toContain("id");
    expect(option.text()).toContain("argument");
    expect(option.text()).toContain("ID!");
    await field.trigger("keydown", { key: "Escape" });
    await flushPromises();
    expect(field.attributes("aria-activedescendant")).toBeUndefined();
    expect(field.attributes("aria-controls")).toBeUndefined();
  });
});
