import { clearMocks } from "@tauri-apps/api/mocks";
import { flushPromises } from "@vue/test-utils";
import { afterEach, describe, expect, it, vi } from "vitest";

import { editorTabs, defaultTab } from "@/lib/editorTabs";
import type { RequestDoc } from "@/types/ipc";

import type { FakeCore } from "../fakeCore";
import { paymentSocket, socketOutcome } from "../fakeV3";
import { websocketRequest } from "../fakeWorkbench";
import { type AppWrapper } from "../mountApp";
import { click, openProject } from "../workbench/helpers";

/** V3 lot C : connexion WebSocket (docs/plan-v3.md, WS1 à WS4, R7, R8, écran 4.5-c). */
let app: AppWrapper | undefined;

afterEach(() => {
  app?.unmount();
  app = undefined;
  clearMocks();
  vi.unstubAllGlobals();
  document.body.innerHTML = "";
});

async function openSocket(paid = true): Promise<{ app: AppWrapper; core: FakeCore }> {
  const opened = await openProject((core) => {
    core.workbench.requests.set(
      "suivre-le-paiement.yml",
      websocketRequest("Suivre le paiement", paymentSocket()),
    );
    core.workbench.nextSend = socketOutcome(paid);
  });
  await click(opened.app, '[role="treeitem"]', "Suivre le paiement");
  await flushPromises();
  return opened;
}

async function waitSave(): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, 700));
  await flushPromises();
}

function lastSaved(core: FakeCore): RequestDoc | undefined {
  return core.calls.filter((c) => c.cmd === "request_save").at(-1)?.args.request as
    RequestDoc | undefined;
}

describe("onglets d'une connexion WebSocket (pur)", () => {
  it("Connexion, En-têtes, Auth, puis Réglages et Documentation sous ⋯ ; ouverte sur Connexion", () => {
    expect(editorTabs("request", { team: false, protocol: "websocket" })).toEqual({
      shown: ["connection", "headers", "auth"],
      more: ["settings", "docs"],
    });
    expect(defaultTab("GET", "websocket")).toBe("connection");
  });
});

describe("connexion WebSocket (4.5-c)", () => {
  it("WS1 : « Connexion WebSocket » du menu « + » crée une connexion marquée WS", async () => {
    let core;
    ({ app, core } = await openProject());
    await click(app, '[aria-label="Ajouter au projet boutique-tests"]');
    await click(app, '[role="menuitem"]', "Connexion WebSocket");
    expect(core.calls.find((c) => c.cmd === "tree_create_request")?.args).toMatchObject({
      protocol: "websocket",
    });
    const created = [...core.workbench.requests.values()].find(
      (r) => r.name === "Nouvelle connexion WebSocket",
    );
    expect(created?.protocol).toBe("websocket");
  });

  it("WS1 : marque WS sans méthode, bouton « Connecter », onglets de la connexion", async () => {
    ({ app } = await openSocket());
    expect(app.get(".editor__line .editor__method").text()).toBe("WS");
    expect(app.find("select.editor__method").exists()).toBe(false);
    expect(app.get('.editor__line button[type="submit"]').text()).toBe("Connecter");
    expect(app.findAll(".zone__badge").map((b) => b.text())).toContain("WS");
    expect(app.findAll(".editor__tab").map((t) => t.text().replace(/\d+$/, "").trim())).toEqual([
      "Connexion",
      "En-têtes",
      "Auth",
    ]);
  });

  it("WS2 : message, attente, délai, extraction et fermeture se lisent et s'enregistrent", async () => {
    let core;
    ({ app, core } = await openSocket());
    const message = app.get<HTMLTextAreaElement>(".ws__message");
    expect(message.element.value).toBe('{"subscribe":"order.{{order.id}}"}');
    expect(app.get<HTMLInputElement>('[aria-label="Champ du message attendu"]').element.value).toBe(
      "event",
    );
    expect(app.get<HTMLInputElement>('[aria-label="Valeur attendue"]').element.value).toBe(
      "order.paid",
    );
    expect(
      app.get<HTMLInputElement>('[aria-label="Délai de l\'attente, en secondes"]').element.value,
    ).toBe("5");
    expect(app.get<HTMLInputElement>('[aria-label="Variable extraite 1"]').element.value).toBe(
      "paidAt",
    );

    await app.get('[aria-label="Champ du message attendu"]').setValue("type");
    await app.get('[aria-label="Délai de l\'attente, en secondes"]').setValue("2.5");
    await app.get('[aria-label="Champ extrait 1"]').setValue("payment.at");
    await waitSave();
    const saved = lastSaved(core);
    expect(saved?.websocket.wait?.target).toBe("body.type");
    expect(saved?.websocket.timeoutMs).toBe(2500);
    expect(saved?.extractions[0]?.source).toBe("body.payment.at");
  });

  it("WS2 : sans attente, la phrase le dit et l'attente est retirée", async () => {
    let core;
    ({ app, core } = await openSocket());
    const box = app.get<HTMLInputElement>('.ws__check input[type="checkbox"]');
    await box.setValue(false);
    expect(app.find('[aria-label="Champ du message attendu"]').exists()).toBe(false);
    expect(app.text()).toContain("sinon la connexion est fermée tout de suite");
    await waitSave();
    expect(lastSaved(core)?.websocket.wait).toBeUndefined();
  });

  it("WS3 : « Connecter » montre le fil, ↑ / ↓ horodatés, et l'attente vérifiée", async () => {
    let core;
    ({ app, core } = await openSocket());
    await app.get(".editor__line").trigger("submit");
    await flushPromises();
    expect(core.calls.find((c) => c.cmd === "request_send")).toBeDefined();
    const facts = app.get(".result__facts");
    expect(facts.text()).toBe("Connecté · 4,2 s");
    expect(facts.attributes("title")).toBe("Connecté depuis 4,2 s · 3 messages");
    // Le fil est dans « Réponse », à la place du corps.
    expect(app.findAll(".received__bar .segments__item").map((i) => i.text())).toEqual([
      "Messages\u00a03",
      "En-têtes\u00a01",
    ]);
    const rows = app.findAll(".wsm__row");
    expect(rows.map((r) => r.get(".wsm__way").text())).toEqual(["↑", "↓", "↓"]);
    expect(rows[2]?.classes()).toContain("wsm__row--matched");
    expect(app.get(".wsm__end").text()).toContain("order.paid reçu en 4,1 s");
    expect(app.get(".wsm__end").text()).toContain("connexion fermée");
  });

  it("WS3, R6 : une attente dépassée s'explique au-dessus du fil, sans changer d'onglet", async () => {
    ({ app } = await openSocket(false));
    await app.get(".editor__line").trigger("submit");
    await flushPromises();
    expect(app.get('.result__tab[aria-selected="true"]').text()).toBe("Réponse");
    const bands = app.findAll(".received__failure");
    expect(bands).toHaveLength(1);
    expect(bands[0]?.get(".received__expected").text()).toBe("event égal à order.paid");
    expect(bands[0]?.get(".received__got").text()).toBe("aucun message en 5 s (1 reçu)");
    const end = app.get(".wsm__end");
    expect(end.text().replace(/\s+/g, " ")).toBe("✕ order.paid non reçu · connexion fermée");
    expect(end.classes()).toContain("wsm__end--ko");
    // La bande mène à la liste des assertions, où l'attente est en échec.
    await bands[0]?.trigger("click");
    await flushPromises();
    expect(app.get('.result__tab[aria-selected="true"]').text()).toContain("Assertions");
    expect(app.get(".assertion--ko.assertion--read").text()).toContain("Aucun message où event");
  });

  it("au clavier : la case « Attendre » et les champs de la phrase se suivent", async () => {
    ({ app } = await openSocket());
    const order = app
      .findAll(".ws input, .ws select, .ws textarea, .ws button")
      .map((e) => e.attributes("aria-label") ?? e.element.tagName.toLowerCase());
    expect(order.slice(0, 7)).toEqual([
      "textarea",
      "input",
      "Champ du message attendu",
      "Condition du message attendu",
      "Valeur attendue",
      "Délai de l'attente, en secondes",
      "Variable extraite 1",
    ]);
  });
});
