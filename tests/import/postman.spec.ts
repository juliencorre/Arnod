/**
 * Import Postman (V4-P, docs/plan-v4-postman.md, PM1 et PM7) : la fenêtre « Importer » reconnaît
 * une collection Postman, le rapport (2.3-d) dit « À vérifier · N », montre le script tel quel
 * (« Avant · Postman ») et « Marquer comme vérifié » retire le repère sans toucher au fichier.
 */
import { clearMocks } from "@tauri-apps/api/mocks";
import { flushPromises } from "@vue/test-utils";
import { afterEach, describe, expect, it } from "vitest";

import { postmanReport, postmanSource } from "../fakeImports";
import { BOUTIQUE_TESTS, firstRunSnapshot } from "../fixtures";
import { installFakeCore } from "../fakeCore";
import { type AppWrapper, mountApp } from "../mountApp";
import { openProject } from "../workbench/helpers";

let wrapper: AppWrapper | undefined;

afterEach(() => {
  wrapper?.unmount();
  wrapper = undefined;
  clearMocks();
  document.body.innerHTML = "";
});

const POSTMAN = "/home/utilisateur/postman/boutique.postman_collection.json";

async function clickButton(app: AppWrapper, selector: string, text: string): Promise<void> {
  const found = app.findAll(`${selector} button`).find((b) => b.text().trim() === text);
  if (!found) throw new Error(`bouton « ${text} » introuvable`);
  await found.trigger("click");
  await flushPromises();
}

async function openReport(): Promise<{ app: AppWrapper }> {
  const result = await openProject((c) => {
    c.imports.reports[BOUTIQUE_TESTS] = postmanReport(BOUTIQUE_TESTS, "boutique-tests");
  });
  const { useImportStore } = await import("@/stores/imports");
  await useImportStore().openReport(BOUTIQUE_TESTS);
  await flushPromises();
  return result;
}

describe("import Postman (V4-P)", () => {
  it("la fenêtre « Importer » reconnaît une collection Postman et ses environnements", async () => {
    const core = installFakeCore(firstRunSnapshot());
    core.imports.sources[POSTMAN] = postmanSource(POSTMAN);
    core.imports.picked = POSTMAN;
    const app = await mountApp();
    wrapper = app;
    await clickButton(app, ".first-run__import", "ou un fichier…");
    const dialog = app.get("dialog[open]");
    expect(dialog.text()).toContain("✓ Collection Postman · 48 requêtes dans 6 dossiers");
    expect(dialog.text()).toContain("3 variables secrètes de Postman");
    expect(dialog.text()).toContain("exécutés à l'envoi (à vérifier).");
    expect(dialog.findAll(".import__env")).toHaveLength(2);

    await clickButton(app, "dialog[open]", "Importer");
    expect(core.calls.find((c) => c.cmd === "import_run")?.args).toMatchObject({ path: POSTMAN });
    const bar = app.get(".report .page-bar");
    expect(bar.get(".page-bar__title").text()).toBe("Rapport d'import");
    // La collection a donné son nom au projet : il ne se lit qu'une fois.
    expect(bar.get(".page-bar__crumb").text()).toBe("Boutique");
    expect(bar.find(".report__collection").exists()).toBe(false);
    expect(bar.get(".fact").text()).toContain("collection Postman");
  });

  it("rapport 2.3-d : « À vérifier · N », avant · Postman, « Marquer comme vérifié »", async () => {
    const { app } = await openReport();
    wrapper = app;
    expect(app.get(".report__main h3").text()).toBe("À vérifier 7");
    expect(app.get(".help__text").text()).toContain("Les fichiers Postman d'origine");
    expect(app.get(".report__detail .page__part").text()).toContain("script de test");
    expect(app.get(".report__detail").text()).toContain("Avant · Postman");
    expect(app.get(".report__file").text()).toBe("boutique.postman_collection.json");
    // Le script tel qu'il s'exécute, sans enveloppe de bloc.
    expect(app.get(".report__code").text().startsWith('pm.test("total cohérent"')).toBe(true);
    expect(app.findAll(".report__detail button").map((b) => b.text())).not.toContain(
      "Accepter sans ce script",
    );

    await clickButton(app, ".report__detail", "Marquer comme vérifié");
    expect(app.get(".report__main h3").text()).toBe("À vérifier 6");
    expect(app.get(".report__item").text()).toContain("vérifié");
    expect(app.get(".report__after-box").text()).toContain("Vérifié, exécuté à chaque envoi.");
    expect(app.find(".report__detail .report__actions").exists()).toBe(false);
    expect(document.body.textContent).toContain("Script marqué vérifié");

    // « Annuler » remet le repère.
    await clickButton(app, ".toast", "Annuler");
    expect(app.get(".report__main h3").text()).toBe("À vérifier 7");
  });

  it("« Marquer comme vérifié » se fait au clavier", async () => {
    const { app } = await openReport();
    wrapper = app;
    const first = app.get(".report__item");
    await first.trigger("keydown", { key: "ArrowDown" });
    await flushPromises();
    expect(app.get(".report__detail h3").text()).toBe("Paiements · Payer une commande");
    const button = app
      .findAll(".report__detail button")
      .find((b) => b.text() === "Marquer comme vérifié");
    expect(button?.element.tagName).toBe("BUTTON");
  });
});
