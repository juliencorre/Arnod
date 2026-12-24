/**
 * V5 lot B : WS-Security d'une requête ou d'une étape SOAP (docs/plan-v5.md, WS1, R7, R8,
 * écran 3.4-c), sur le faux cœur.
 */
import { clearMocks } from "@tauri-apps/api/mocks";
import { flushPromises } from "@vue/test-utils";
import { afterEach, describe, expect, it } from "vitest";

import { authKindLabel, authSentIn } from "@/lib/auth";
import { AUTOSAVE_MS } from "@/stores/workbench";
import type { RequestDoc } from "@/types/ipc";

import type { FakeCore } from "../fakeCore";
import { defaultWsSecurity, newRequest, soapRequest } from "../fakeWorkbench";
import type { AppWrapper } from "../mountApp";
import { click, openProject } from "../workbench/helpers";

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

function lastSaved(core: FakeCore): RequestDoc | undefined {
  return core.calls.filter((c) => c.cmd === "request_save").at(-1)?.args.request as
    RequestDoc | undefined;
}

describe("WS-Security : affichage (pur)", () => {
  it("nature et place de l'authentification « wsse »", () => {
    const auth = { ...newRequest("x").auth, type: "wsse" as const };
    expect(authKindLabel(auth)).toBe("WS-Security");
    expect(authSentIn(auth)).toBe("<wsse:Security> de l'enveloppe");
  });
});

describe("WS-Security dans l'éditeur (3.4-c)", () => {
  async function openSoap(): Promise<FakeCore> {
    let core: FakeCore;
    ({ app, core } = await openProject((c) => {
      c.workbench.requests.set(
        "verifier.yml",
        soapRequest("Vérifier la solvabilité", { url: "{{baseUrl}}/ws/scoring" }),
      );
      c.workbench.requests.set("lire.yml", newRequest("Lire", { url: "{{baseUrl}}/a" }));
    }));
    return core;
  }

  it("WS1 : « WS-Security » n'est proposé qu'à une requête SOAP", async () => {
    await openSoap();
    await click(page(), '[role="treeitem"]', "Lire");
    await click(page(), ".editor__tab", "Auth");
    expect(
      page()
        .findAll(".auth select option")
        .map((o) => o.text()),
    ).not.toContain("WS-Security");
  });

  it("WS1, R7 : identifiants et options WS-Security enregistrés, au clavier", async () => {
    const core = await openSoap();
    await click(page(), '[role="treeitem"]', "Vérifier la solvabilité");
    await click(page(), ".editor__tab", "Auth");
    const type = page().get(".auth select");
    expect(type.findAll("option").map((o) => o.text())).toContain("WS-Security");
    await type.setValue("wsse");
    await flushPromises();
    expect(page().get(".auth .help__text").text()).toContain("Ajouté à l'enveloppe à chaque envoi");
    const [user, password] = page().findAll(".auth .field input");
    await user?.setValue("{{tplScoUser}}");
    await password?.setValue("{{tplScoPass}}");
    const checks = page().findAll<HTMLInputElement>(".wsse input[type='checkbox']");
    expect(checks.map((c) => c.element.checked)).toEqual([true, true, true, false, false]);
    expect(checks.at(-1)?.attributes("disabled")).toBeDefined();
    // Signature cochée par la barre d'espace, comme au clavier.
    const sign = checks[3];
    sign?.element.focus();
    await sign?.setValue(true);
    await page().get(".wsse input[type='number']").setValue("120");
    await wait(AUTOSAVE_MS + 100);
    await flushPromises();
    const saved = lastSaved(core);
    expect(saved?.auth).toMatchObject({
      type: "wsse",
      username: "{{tplScoUser}}",
      password: "{{tplScoPass}}",
    });
    expect(saved?.soap.security).toEqual({ ...defaultWsSecurity(), sign: true, ttl: 120 });
  });
});

describe("WS-Security d'une étape SOAP (3.4-c)", () => {
  it("se règle dans l'onglet « Auth » de l'étape, sans quitter le test (PT1, WS1)", async () => {
    let core: FakeCore;
    ({ app, core } = await openProject((c) => {
      const request = soapRequest("Vérifier la solvabilité", { url: "{{baseUrl}}/ws/scoring" });
      request.auth = { ...request.auth, type: "wsse", username: "{{tplScoUser}}" };
      request.soap.security = { ...defaultWsSecurity(), digest: false, sign: true };
      c.workbench.requests.set("Clients/verifier.yml", {
        ...request,
        seq: 2,
      });
    }));
    await click(page(), '[role="treeitem"]', "Clients");
    await click(page(), ".step__row", "Vérifier la solvabilité");
    await click(page(), ".test__detail .editor__tab", "Auth");
    const auth = page().get(".test__detail .auth");
    expect(auth.get<HTMLSelectElement>("select").element.value).toBe("wsse");
    expect(auth.get(".help__text").text()).toContain("Ajouté à l'enveloppe à chaque envoi");
    const checks = page().findAll<HTMLInputElement>(".test__detail .wsse input[type='checkbox']");
    // Jeton d'identité, sans condensé, horodatage, signature ; le chiffrement est à venir.
    expect(checks.map((c) => c.element.checked)).toEqual([true, false, true, true, false]);
    expect(checks.at(-1)?.attributes("disabled")).toBeDefined();
    await checks[1]?.setValue(true);
    await wait(AUTOSAVE_MS + 100);
    await flushPromises();
    expect(core.workbench.requests.get("Clients/verifier.yml")?.soap.security).toEqual({
      ...defaultWsSecurity(),
      digest: true,
      sign: true,
    });
    // Toujours la page du test : aucun onglet ouvert pour l'étape.
    expect(page().findAll(".zone__tab-button")).toHaveLength(1);
  });
});
