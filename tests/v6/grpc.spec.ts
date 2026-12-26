/**
 * V6 lot F : nature gRPC (docs/plan-v6.md, NA4, R5 ; page 4.4 du catalogue, essai depuis l'accueil 2.1), sur le faux cœur :
 * gRPC reconnue d'après « grpc:// », formulaire (fichier .proto, méthode, message, métadonnées,
 * délai), réponse en JSON, échec avec son statut gRPC. Le module (HTTP/2, HPACK, protobuf) est
 * testé côté Rust (`core/src/steps/grpc_tests.rs`).
 */
import { clearMocks } from "@tauri-apps/api/mocks";
import { flushPromises } from "@vue/test-utils";
import { afterEach, describe, expect, it } from "vitest";

import { type FakeCore, installFakeCore } from "../fakeCore";
import { STEP_CATALOG } from "../fakeSteps";
import { firstRunSnapshot } from "../fixtures";
import { type AppWrapper, mountApp } from "../mountApp";

let app: AppWrapper | undefined;

afterEach(() => {
  app?.unmount();
  app = undefined;
  clearMocks();
  document.body.innerHTML = "";
});

function page(): AppWrapper {
  if (!app) throw new Error("application non montée");
  return app;
}

async function start(): Promise<FakeCore> {
  const core = installFakeCore(firstRunSnapshot());
  app = await mountApp();
  await flushPromises();
  await page().get<HTMLInputElement>(".try__input").setValue("grpc://stock-recette:50051");
  await flushPromises();
  return core;
}

function labels(): string[] {
  return page()
    .findAll(".nature-form__label")
    .map((l) => l.text());
}

async function fill(label: string, value: string): Promise<void> {
  const field = page()
    .findAll(".nature-form label")
    .find((l) => l.text().startsWith(label));
  if (!field) throw new Error(`champ « ${label} » introuvable`);
  await page()
    .get(`#${field.attributes("for") ?? ""}`)
    .setValue(value);
}

async function run(): Promise<void> {
  await page().get(".try__form").trigger("submit");
  await flushPromises();
}

describe("nature gRPC du catalogue (NA4, essai depuis l'accueil)", () => {
  it("le catalogue la propose à l'essai : module embarqué, fichier .proto lu par le cœur", () => {
    const grpc = STEP_CATALOG.natures.find((n) => n.id === "grpc");
    expect(grpc?.trial).toBe(true);
    expect(grpc?.runnable).toBe(true);
    expect(grpc?.network).toEqual([{ field: "target", port: 50051 }]);
    expect(grpc?.files).toEqual(["proto"]);
  });

  it("« grpc:// » est reconnu et ouvre le formulaire de l'appel", async () => {
    await start();
    expect(page().get(".try__status").text()).toContain("gRPC");
    expect(labels()).toEqual(["Fichier .proto", "Méthode", "Message", "Métadonnées", "Délai"]);
  });

  it("la réponse s'affiche en JSON sous « Réponse »", async () => {
    const core = await start();
    await fill("Fichier .proto", "protos/boutique.proto");
    await fill("Méthode", "boutique.Stock/Reserve");
    await fill("Message", '{ "sku": "A-1", "quantity": 2 }');
    await run();
    expect(page().get(".run__summary").text()).toBe("OK · ReserveReply · 14 ms");
    expect(page().get(".run__label").text()).toBe("Réponse");
    expect(page().get(".run__output").text()).toContain('"state": "RESERVED"');
    const call = core.calls.find((c) => c.cmd === "steps_run");
    expect(call?.args).toMatchObject({
      nature: "grpc",
      subject: "grpc://stock-recette:50051",
      values: {
        proto: "protos/boutique.proto",
        method: "boutique.Stock/Reserve",
        message: '{ "sku": "A-1", "quantity": 2 }',
      },
    });
  });

  it("un statut gRPC en échec est dit avec son code", async () => {
    await start();
    await fill("Fichier .proto", "protos/boutique.proto");
    await fill("Méthode", "boutique.Stock/Annuler");
    await run();
    expect(page().get(".run__message").text()).toContain("NOT_FOUND (5) : réservation absente.");
    expect(page().get(".run__code").text()).toBe("Code NOT_FOUND (5)");
  });
});
