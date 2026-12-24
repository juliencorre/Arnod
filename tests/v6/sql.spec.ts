/**
 * V6 lot B : moteur WASM et nature SQL (docs/plan-v6.md, NA1, R5, R6 ; écran 2.1-a ter), sur le
 * faux cœur : une requête SQL collée est reconnue, son formulaire s'ouvre (mot de passe masqué),
 * « Exécuter » montre les lignes reçues ou l'erreur et son code. Le module, son empreinte et les
 * adresses permises sont testés côté Rust (`core/src/steps/run_tests.rs`).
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

async function start(): Promise<void> {
  installFakeCore(firstRunSnapshot());
  app = await mountApp();
  await flushPromises();
}

async function type(text: string): Promise<void> {
  await page().get<HTMLInputElement>(".try__input").setValue(text);
  await flushPromises();
}

async function fill(label: string, value: string): Promise<void> {
  const field = page()
    .findAll(".nature-form label")
    .find((l) => l.text().startsWith(label));
  if (!field) throw new Error(`champ « ${label} » introuvable`);
  const id = field.attributes("for") ?? "";
  await page().get(`#${id}`).setValue(value);
}

async function run(): Promise<void> {
  await page().get(".try__form").trigger("submit");
  await flushPromises();
}

describe("nature SQL du catalogue (NA1, 2.1-a ter)", () => {
  it("le catalogue la propose à l'essai : module embarqué, réseau tiré de la connexion", () => {
    const sql = STEP_CATALOG.natures.find((n) => n.id === "sql");
    expect(sql?.trial).toBe(true);
    expect(sql?.runnable).toBe(true);
    expect(sql?.network).toEqual([{ field: "connection", port: 5432 }]);
    expect(STEP_CATALOG.natures.find((n) => n.id === "kafka")?.trial).toBe(true);
  });

  it("une requête SQL collée est reconnue et s'exécute : lignes reçues", async () => {
    await start();
    await type("SELECT status, total FROM orders WHERE id = :id");
    expect(page().get(".try__status").text()).toBe(
      "Reconnu : une requête sur une base de données.",
    );
    expect(page().get(".try__nature").attributes("aria-label")).toBe(
      "Nature de l'étape : SQL, reconnue",
    );
    // MB8 : le même mot pour toutes les natures ; un choix sans autre réponse n'est pas demandé.
    expect(page().get(".try__form .button--primary").text()).toBe("Essayer");
    expect(page().find('.nature-form [role="radiogroup"]').exists()).toBe(false);
    // R6 : le mot de passe est masqué.
    const password = page()
      .findAll(".nature-form input")
      .find((i) => i.attributes("type") === "password");
    expect(password).toBeDefined();
    // R8 : l'origine est derrière « ? » ; ce que devient l'essai reste écrit.
    expect(page().get(".try .help__text").text()).toContain(
      "SQL vient du catalogue des étapes (Arnod, 0.8.1, moteur WASM isolé).",
    );
    expect(page().get(".try__note").text()).toContain("L'essai n'est pas gardé");
    await fill("Connexion", "recette-db:5432/boutique");
    await fill("Utilisateur", "recette");
    await fill("Paramètres", ":id = 42");
    await run();
    const result = page().get(".run");
    expect(result.get(".run__head").text()).toContain("Réussie");
    expect(result.get(".run__summary").text()).toBe("2 lignes · 12 ms");
    expect(result.findAll("th").map((th) => th.text())).toEqual(["id", "status", "total"]);
    expect(result.findAll("tbody tr")).toHaveLength(2);
    expect(result.get(".run__null").text()).toBe("NULL");
    // Rien n'est gardé : pas de navigation vers « Non classés ».
    expect(page().find(".try__input").exists()).toBe(true);
  });

  it("une erreur de la base s'affiche avec son code", async () => {
    await start();
    await type("SELECT * FROM absente");
    await fill("Connexion", "recette-db/boutique");
    await fill("Utilisateur", "recette");
    await run();
    expect(page().get(".run__head").text()).toContain("En échec");
    expect(page().get(".run__message").text()).toContain("La relation « absente » n'existe pas.");
    expect(page().get(".run__code").text()).toBe("Code 42P01");
  });

  it("une variable n'est pas remplacée dans un essai ; Échap efface le résultat", async () => {
    await start();
    await type("SELECT 1");
    await fill("Connexion", "{{dbHost}}/boutique");
    await fill("Utilisateur", "recette");
    await run();
    expect(page().get(".run__message").text()).toContain("{{dbHost}}");
    await page().get(".try__input").trigger("keydown", { key: "Escape" });
    await flushPromises();
    expect(page().find(".run").exists()).toBe(false);
  });
});
