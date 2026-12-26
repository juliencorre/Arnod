/**
 * V5 lot A : étape et requête SOAP (docs/plan-v5.md, SO1 à SO6, écran 4.3-f), sur le faux cœur.
 */
import { clearMocks } from "@tauri-apps/api/mocks";
import { flushPromises } from "@vue/test-utils";
import { afterEach, describe, expect, it } from "vitest";

import { defaultTab, editorTabs } from "@/lib/editorTabs";
import { entryKind, entryProtocol, paletteLabel, soapDetail } from "@/lib/flow";
import { AUTOSAVE_MS } from "@/stores/workbench";
import type { RequestDoc, StepView } from "@/types/ipc";

import type { FakeContract } from "../fakeContracts";
import type { FakeCore } from "../fakeCore";
import { soapRequest } from "../fakeWorkbench";
import type { AppWrapper } from "../mountApp";
import { click, openProject, openResponseTab } from "../workbench/helpers";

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

function wait(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** Contrat WSDL « Scoring » du faux cœur. */
const SCORING: FakeContract = {
  name: "Scoring",
  version: "1.2",
  wsdl: true,
  source: '<wsdl:definitions name="Scoring" xmlns:wsdl="http://schemas.xmlsoap.org/wsdl/"/>',
  operations: [
    { key: "CheckCredit", method: "POST", path: "/ws/scoring", summary: null, tag: null },
    { key: "GetScore", method: "POST", path: "/ws/scoring", summary: null, tag: null },
  ],
};

const ENVELOPE =
  '<soap:Envelope xmlns:soap="http://schemas.xmlsoap.org/soap/envelope/">\n  <soap:Body>\n    <CheckCredit><customerId>{{tplCust}}</customerId></CheckCredit>\n  </soap:Body>\n</soap:Envelope>\n';

function lastSaved(core: FakeCore): RequestDoc | undefined {
  return core.calls.filter((c) => c.cmd === "request_save").at(-1)?.args.request as
    RequestDoc | undefined;
}

describe("SOAP : affichage (pur)", () => {
  it("onglets Enveloppe, En-têtes, Auth, puis Enchaînement, Réglages et Documentation sous ⋯ ; ouverte sur Enveloppe", () => {
    expect(editorTabs("step", { team: false, protocol: "soap" })).toEqual({
      shown: ["envelope", "headers", "auth"],
      more: ["flow", "settings", "docs"],
    });
    expect(defaultTab("POST", "soap")).toBe("envelope");
  });

  it("« SOAP » de la palette est une étape requête dont la requête est SOAP (Q3)", () => {
    expect(paletteLabel("soap")).toBe("SOAP");
    expect(entryKind("soap")).toBe("request");
    expect(entryProtocol("soap")).toBe("soap");
    expect(entryProtocol("request")).toBeNull();
  });

  it("le détail d'une étape SOAP : « Scoring · CheckCredit »", () => {
    const step = {
      url: "{{baseUrl}}/ws/scoring",
      soap: {
        service: "contracts/scoring.wsdl",
        operation: "CheckCredit",
        version: "1.1",
        action: "",
        addressing: false,
        attachments: [],
      },
    } as unknown as StepView;
    expect(soapDetail(step, { "contracts/scoring.wsdl": "Scoring" })).toBe("Scoring · CheckCredit");
    expect(soapDetail(step, {})).toBe("CheckCredit");
  });
});

describe("étape SOAP d'un test (4.3-f)", () => {
  async function openTest(): Promise<FakeCore> {
    let core: FakeCore;
    ({ app, core } = await openProject((c) => {
      c.contracts.files.set("contracts/scoring.wsdl", structuredClone(SCORING));
    }));
    await click(app, '[role="treeitem"]', "Clients");
    return core;
  }

  it("SO5 : « + Étape », nature SOAP, service WSDL et opération, puis la ligne « SOAP »", async () => {
    const core = await openTest();
    await click(page(), ".split__other");
    const input = page().get(".picker__input");
    await input.setValue("soap");
    await input.trigger("keydown", { key: "Enter" });
    await flushPromises();
    expect(core.calls.find((c) => c.cmd === "flow_add_step")?.args).toMatchObject({
      path: "Clients",
      kind: "request",
      protocol: "soap",
    });
    // Le détail est l'éditeur de la requête SOAP, dans la page du test (PT1).
    expect(page().get(".test__detail .editor__title input").element).toHaveProperty(
      "value",
      "Nouvelle requête",
    );
    await openResponseTab(page(), "Assertions");
    expect(page().get<HTMLInputElement>(".assertion__target").element.value).toBe("//Fault");
    const [service, operation] = page().findAll("select.operation__select");
    expect(
      service
        ?.findAll("option")
        .map((o) => o.text())
        .slice(1),
    ).toEqual(["Scoring v1.2"]);
    expect(operation?.attributes("disabled")).toBeDefined();
    await service?.setValue("contracts/scoring.wsdl");
    await page().findAll("select.operation__select")[1]?.setValue("CheckCredit");
    await flushPromises();
    expect(core.calls.find((c) => c.cmd === "flow_step_operation")?.args).toMatchObject({
      contract: "contracts/scoring.wsdl",
      operation: "CheckCredit",
    });
    expect(
      page()
        .findAll(".editor__tab")
        .map((t) => t.text()),
    ).toEqual(expect.arrayContaining(["Enveloppe", "En-têtes", "Auth"]));
    const row = page()
      .findAll(".step")
      .find((s) => s.text().includes("CheckCredit"));
    expect(row?.get(".summary__nature").text()).toBe("SOAP");
    expect(row?.get(".summary__detail").text()).toBe("Scoring · CheckCredit");
  });
});

describe("requête SOAP (4.3-f)", () => {
  it("SO3 : « Requête SOAP » du menu « + » crée une requête SOAP", async () => {
    let core: FakeCore;
    ({ app, core } = await openProject());
    await click(app, '[aria-label="Ajouter au projet boutique-tests"]');
    await click(app, '[role="menuitem"]', "Requête SOAP");
    expect(core.calls.find((c) => c.cmd === "tree_create_request")?.args).toMatchObject({
      protocol: "soap",
    });
    const created = [...core.workbench.requests.values()].find(
      (r) => r.name === "Nouvelle requête SOAP",
    );
    expect(created?.protocol).toBe("soap");
  });

  it("SO3, SO4, SO6 : marque SOAP, enveloppe, extraction XPath et options enregistrées", async () => {
    let core: FakeCore;
    ({ app, core } = await openProject((c) => {
      c.workbench.requests.set(
        "verifier.yml",
        soapRequest("Vérifier la solvabilité", {
          url: "{{baseUrl}}/ws/scoring",
          body: {
            kind: "xml",
            selected: 0,
            other: "",
            variants: [
              {
                title: "",
                content: ENVELOPE,
                form: [],
                parts: [],
                file: "",
                contentType: "",
              },
            ],
          },
        }),
      );
    }));
    await click(app, '[role="treeitem"]', "Vérifier la solvabilité");
    await flushPromises();
    expect(page().get(".editor__line .editor__method").text()).toBe("SOAP");
    expect(page().find("select.editor__method").exists()).toBe(false);
    expect(
      page()
        .findAll(".zone__badge")
        .map((b) => b.text()),
    ).toContain("SOAP");
    expect(
      page()
        .findAll(".editor__tab")
        .map((t) => t.text().replace(/\d+$/, "").trim()),
    ).toEqual(["Enveloppe", "En-têtes", "Auth"]);
    const envelope = page().get<HTMLTextAreaElement>(".soap__envelope");
    expect(envelope.element.value).toContain("{{tplCust}}");

    // RA9 : une extraction XPath se règle comme les autres, à côté de la réponse.
    await openResponseTab(page(), "Variables");
    expect(page().get(".vars__hint").text()).toContain("//element");
    await click(page(), ".vars__add", "+ Variable");
    await page().get('[aria-label="Nom de la variable, ligne 1"]').setValue("creditOk");
    const source = page().get<HTMLInputElement>('[aria-label="Vient de, ligne 1"]');
    expect(source.element.value).toBe("//");
    expect(source.attributes("placeholder")).toBe("//creditOk");
    await source.setValue("//creditOk");
    await page().get(".soap__check input").setValue(true);
    await page().get(".soap select").setValue("1.2");
    await page()
      .get('.soap input[placeholder="urn:service#Operation"]')
      .setValue("urn:CheckCredit");
    await wait(AUTOSAVE_MS + 100);
    await flushPromises();
    const saved = lastSaved(core);
    expect(saved?.protocol).toBe("soap");
    expect(saved?.soap).toMatchObject({
      version: "1.2",
      action: "urn:CheckCredit",
      addressing: true,
    });
    expect(saved?.extractions[0]).toMatchObject({ name: "creditOk", source: "//creditOk" });

    // WS-Security se règle dans l'onglet Auth.
    await click(page(), ".soap button", "réglée dans Authentification");
    expect(page().get('.editor__tab[aria-selected="true"]').text()).toContain("Auth");
  });
});
