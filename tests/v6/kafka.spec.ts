/**
 * V6 lot E : nature Kafka (docs/plan-v6.md, NA3, R5 ; écran 2.1-a quater), sur le faux cœur :
 * Kafka choisi dans « Essayer une étape », formulaire selon l'action (attendre : à partir de,
 * message attendu ; publier : contenu), message publié ou reçu, échec quand rien ne correspond.
 * Le module et le protocole sont testés côté Rust (`core/src/steps/kafka_tests.rs`).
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
  await page().get(".try__nature").trigger("click");
  await flushPromises();
  const kafka = page()
    .findAll('[role="menuitemradio"]')
    .find((i) => i.text().startsWith("Kafka"));
  if (!kafka) throw new Error("Kafka absente du menu");
  await kafka.trigger("click");
  await flushPromises();
  await page().get<HTMLInputElement>(".try__input").setValue("orders.paid");
  await flushPromises();
  return core;
}

function labels(): string[] {
  return page()
    .findAll(".nature-form__label")
    .map((l) => l.text());
}

async function choose(option: string): Promise<void> {
  const button = page()
    .findAll(".segmented__option")
    .find((b) => b.text() === option);
  if (!button) throw new Error(`option « ${option} » introuvable`);
  await button.trigger("click");
  await flushPromises();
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

describe("nature Kafka du catalogue (NA3, 2.1-a quater)", () => {
  it("le catalogue la propose à l'essai : module embarqué, réseau tiré des serveurs", () => {
    const kafka = STEP_CATALOG.natures.find((n) => n.id === "kafka");
    expect(kafka?.trial).toBe(true);
    expect(kafka?.runnable).toBe(true);
    expect(kafka?.network).toEqual([{ field: "brokers", port: 9092 }]);
  });

  it("le formulaire suit l'action : attendre (condition) ou publier (contenu)", async () => {
    await start();
    expect(labels()).toEqual([
      "Action",
      "À partir de",
      "Serveurs",
      "Délai",
      "Message attendu si",
      "Clé",
    ]);
    await choose("Publier");
    expect(labels()).toEqual(["Action", "Serveurs", "Délai", "Clé", "Contenu"]);
  });

  it("attendre : le message qui correspond s'affiche avec sa partition et sa position", async () => {
    const core = await start();
    await choose("Début du topic");
    await fill("Serveurs", "kafka-recette:9092");
    await fill("Message attendu si", "value.status = PAID");
    await fill("Clé", "ord_8812");
    await run();
    expect(page().get(".run__summary").text()).toBe(
      "Message reçu · partition 0 · offset 41 · 1,2 s · 3 lus",
    );
    const cells = page()
      .findAll(".run__table tbody td")
      .map((c) => c.text());
    expect(cells.slice(0, 3)).toEqual(["0", "41", "ord_8812"]);
    const call = core.calls.find((c) => c.cmd === "steps_run");
    expect(call?.args).toMatchObject({
      nature: "kafka",
      subject: "orders.paid",
      values: {
        from: "Début du topic",
        brokers: "kafka-recette:9092",
        match: "value.status = PAID",
        key: "ord_8812",
      },
    });
  });

  it("publier : la partition et la position du message sont rendues", async () => {
    await start();
    await choose("Publier");
    await fill("Serveurs", "kafka-recette:9092");
    await fill("Clé", "ord_8812");
    await fill("Contenu", '{"status":"PAID"}');
    await run();
    expect(page().get(".run__summary").text()).toBe("Publié · partition 0 · offset 41 · 9 ms");
  });

  it("rien ne correspond : l'échec dit combien de messages ont été lus", async () => {
    await start();
    await fill("Serveurs", "kafka-recette:9092");
    await fill("Message attendu si", "value.status = CANCELLED");
    await run();
    expect(page().get(".run__message").text()).toContain("(3 messages lus)");
  });
});
