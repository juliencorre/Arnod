/**
 * V6 lot B2 : nature Batch sur ce poste (docs/plan-v6.md, NA2 ; écran 2.1-a quinquies), sur le
 * faux cœur : Batch choisi dans « Auto ▾ » ouvre son formulaire (Où, Dossier de travail, Délai,
 * code de sortie attendu), « Essayer » montre le code de sortie et la sortie, ou l'échec et son
 * code. Le lancement réel (interpréteur, délai, dossier) est testé côté Rust
 * (`core/src/steps/run_tests.rs`).
 */
import { clearMocks } from "@tauri-apps/api/mocks";
import { flushPromises } from "@vue/test-utils";
import { afterEach, describe, expect, it } from "vitest";

import { installFakeCore } from "../fakeCore";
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

async function chooseBatch(): Promise<void> {
  installFakeCore(firstRunSnapshot());
  app = await mountApp();
  await flushPromises();
  const trigger = page().get(".try__nature");
  (trigger.element as HTMLButtonElement).focus();
  await trigger.trigger("keydown", { key: "ArrowDown" });
  await flushPromises();
  const batch = page()
    .findAll('[role="menuitemradio"]')
    .find((i) => i.text().startsWith("Batch"));
  if (!batch) throw new Error("Batch absent du menu des natures");
  await batch.trigger("click");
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

async function launch(command: string): Promise<void> {
  await page().get<HTMLInputElement>(".try__input").setValue(command);
  await flushPromises();
  await page().get(".try__form").trigger("submit");
  await flushPromises();
}

describe("nature Batch (NA2, 2.1-a quinquies)", () => {
  it("le catalogue la propose à l'essai : moteur intégré livré", () => {
    const batch = STEP_CATALOG.natures.find((n) => n.id === "batch");
    expect(batch?.trial).toBe(true);
    expect(batch?.runnable).toBe(true);
  });

  it("choisie, elle ouvre son formulaire ; « Essayer » montre le code et la sortie", async () => {
    await chooseBatch();
    expect(page().get(".try__nature").attributes("aria-label")).toBe("Nature de l'étape : Batch");
    expect(page().get(".try__form .button--primary").text()).toBe("Essayer");
    const labels = page()
      .findAll(".nature-form label")
      .map((l) => l.text());
    expect(labels).toEqual(
      expect.arrayContaining(["Dossier de travail", "Délai", "Réussi si code de sortie ="]),
    );
    // « Un serveur SSH » seulement : serveur, utilisateur et clé restent cachés sur ce poste.
    expect(labels.some((l) => l.startsWith("Serveur"))).toBe(false);
    expect(page().get(".try__note").text()).toBe(
      "L'essai n'est pas gardé : ajoutez la nature à un projet pour en faire une étape.",
    );
    await launch("echo facturation terminée");
    expect(page().get(".run__head").text()).toContain("Réussie");
    expect(page().get(".run__summary").text()).toBe("Code de sortie 0 · 1,2 s");
    expect(page().get(".run__output").text()).toContain("facturation terminée");
  });

  it("un autre code de sortie fait échouer, sauf s'il est attendu", async () => {
    await chooseBatch();
    await launch("exit 2");
    expect(page().get(".run__head").text()).toContain("En échec");
    expect(page().get(".run__message").text()).toContain("Code de sortie 2, 0 attendu.");
    expect(page().get(".run__code").text()).toBe("Code 2");
    await fill("Réussi si code de sortie =", "2");
    await page().get(".try__form").trigger("submit");
    await flushPromises();
    expect(page().get(".run__head").text()).toContain("Réussie");
  });
});
