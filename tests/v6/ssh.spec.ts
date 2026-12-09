/**
 * V6 lot G : SSH (docs/plan-v6.md, NA2, NA5, R5, R6 ; écrans 2.1-a quinquies et page 4.4), sur
 * le faux cœur : Batch sur « Un serveur SSH » (serveur, utilisateur, clé ou mot de passe), SFTP
 * reconnue d'après « sftp:// », lecture (contenu montré) et dépôt d'un fichier du projet. Le
 * client SSH est testé côté Rust contre un vrai serveur (`core/src/steps/ssh_tests.rs`).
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

async function mount(): Promise<FakeCore> {
  const core = installFakeCore(firstRunSnapshot());
  app = await mountApp();
  await flushPromises();
  return core;
}

async function choose(name: string): Promise<void> {
  const trigger = page().get(".try__nature");
  (trigger.element as HTMLButtonElement).focus();
  await trigger.trigger("keydown", { key: "ArrowDown" });
  await flushPromises();
  const item = page()
    .findAll('[role="menuitemradio"]')
    .find((i) => i.text().startsWith(name));
  if (!item) throw new Error(`${name} absent du menu des natures`);
  await item.trigger("click");
  await flushPromises();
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

async function pick(option: string): Promise<void> {
  const radio = page()
    .findAll('.nature-form [role="radio"]')
    .find((r) => r.text() === option);
  if (!radio) throw new Error(`choix « ${option} » introuvable`);
  await radio.trigger("click");
  await flushPromises();
}

async function run(): Promise<void> {
  await page().get(".try__form").trigger("submit");
  await flushPromises();
}

describe("SSH : Batch sur un serveur et SFTP (NA2, NA5)", () => {
  it("le catalogue livre SFTP et Batch sur un serveur : moteur intégré ssh", () => {
    const sftp = STEP_CATALOG.natures.find((n) => n.id === "sftp");
    expect(sftp?.engine).toMatchObject({ kind: "builtin", id: "ssh" });
    expect(sftp?.trial).toBe(true);
    expect(sftp?.runnable).toBe(true);
    // Plus aucune nature « à venir » dans l'index embarqué.
    expect(STEP_CATALOG.natures.filter((n) => !n.runnable)).toEqual([]);
  });

  it("Batch sur « Un serveur SSH » montre serveur, utilisateur et clé, puis part par SSH", async () => {
    const core = await mount();
    await choose("Batch");
    await pick("Un serveur SSH");
    expect(labels()).toEqual(
      expect.arrayContaining(["Serveur", "Utilisateur", "Clé ou mot de passe"]),
    );
    expect(page().get(".nature-form__origin").text()).toContain(
      "La commande part sur le serveur par SSH, la clé du serveur est vérifiée",
    );
    await page().get<HTMLInputElement>(".try__input").setValue("echo facturation terminée");
    await run();
    expect(page().get(".run__message").text()).toContain("Serveur vide");
    await fill("Serveur", "batch.recette.local");
    await fill("Utilisateur", "exploit");
    await fill("Clé ou mot de passe", "motdepasse-de-test");
    await run();
    expect(page().get(".run__head").text()).toContain("Réussie");
    expect(page().get(".run__label").text()).toBe("Sortie");
    const call = core.calls.filter((c) => c.cmd === "steps_run").at(-1);
    expect(call?.args).toMatchObject({
      nature: "batch",
      subject: "echo facturation terminée",
      values: { where: "Un serveur SSH", host: "batch.recette.local", user: "exploit" },
    });
  });

  it("« sftp:// » est reconnu ; « Lire » montre le contenu et la clé retenue", async () => {
    const core = await mount();
    await page()
      .get<HTMLInputElement>(".try__input")
      .setValue("sftp://depot@sftp.recette.local/sortant/factures.csv");
    await flushPromises();
    expect(page().get(".try__note").text()).toBe("Reconnu : déposer ou lire un fichier.");
    expect(labels()).toEqual(["Action", "Serveur", "Utilisateur", "Clé ou mot de passe"]);
    expect(page().get(".nature-form__origin").text()).toContain("lu ou déposé par SFTP");
    await fill("Clé ou mot de passe", "motdepasse-de-test");
    await run();
    expect(page().get(".run__summary").text()).toBe("Lu · 33 octets · 31 ms");
    expect(page().get(".run__label").text()).toBe("Contenu");
    expect(page().get(".run__output").text()).toContain("F-2026-001;120,00");
    expect(page().get(".run__message--note").text()).toContain(
      "Première connexion à sftp.recette.local",
    );
    expect(core.calls.find((c) => c.cmd === "steps_run")?.args).toMatchObject({
      nature: "sftp",
      subject: "sftp://depot@sftp.recette.local/sortant/factures.csv",
    });
  });

  it("« Déposer » demande le fichier du projet ; un chemin absent est dit", async () => {
    await mount();
    await page()
      .get<HTMLInputElement>(".try__input")
      .setValue("sftp://sftp.recette.local/absent.csv");
    await flushPromises();
    await run();
    expect(page().get(".run__message").text()).toBe("« /absent.csv » n'existe pas sur le serveur.");
    await pick("Déposer");
    expect(labels()).toContain("Fichier du projet");
    await fill("Fichier du projet", "fichiers/commande.csv");
    await run();
    expect(page().get(".run__summary").text()).toBe("Déposé · 14 octets · 38 ms");
  });
});
