/**
 * V3 lot D (docs/plan-v3.md, AU1 ; R9, R10 ; écran 3.4-d) : certificat client d'un environnement
 * dans la page des environnements.
 */
import { clearMocks } from "@tauri-apps/api/mocks";
import { flushPromises } from "@vue/test-utils";
import { afterEach, describe, expect, it } from "vitest";

import { scoringCert } from "../fakeV3";
import { BOUTIQUE_TESTS } from "../fixtures";
import type { AppWrapper } from "../mountApp";
import { click, openProject } from "../workbench/helpers";

let app: AppWrapper | undefined;

afterEach(() => {
  app?.unmount();
  app = undefined;
  clearMocks();
  document.body.innerHTML = "";
});

const RECETTE = {
  name: "Recette fonctionnelle",
  color: "blue",
  protected: false,
  variables: [{ name: "baseUrl", value: "https://recette.boutique.dev" }],
  locals: [],
};

async function openPage(withCert: boolean) {
  const opened = await openProject((c) => {
    c.workbench.envs.push(structuredClone(RECETTE));
    if (withCert) {
      c.uploads.certs.set(`${BOUTIQUE_TESTS}\nrecette fonctionnelle`, scoringCert());
    }
  });
  app = opened.app;
  await click(app, `[aria-label="Plus d'actions sur boutique-tests"]`);
  await click(app, '[role="menuitem"]', "Gérer les environnements…");
  await click(app, ".envs .envs__item", "Recette fonctionnelle");
  await flushPromises();
  return opened;
}

function card() {
  return (app as AppWrapper).get(".cert");
}

describe("certificat client (AU1, 3.4-d)", () => {
  it("montre le PFX importé, son émetteur, son expiration, le coffre et les serveurs", async () => {
    await openPage(true);
    expect(card().get("h4").text()).toBe("Certificat client");
    expect(card().get(".cert__name").text()).toBe("scoring-recette.pfx");
    expect(card().get(".cert__meta").text()).toBe("Partenaire CA · expire le 12/03/2027");
    expect(card().get(".cert__vault").text()).toBe("coffre de Windows");
    expect(card().get<HTMLInputElement>(".cert__domains input").element.value).toBe(
      "scoring.recette.partenaire.fr",
    );
    // R8 (docs/plan-meme-barre.md) : l'explication est derrière le « ? » des variables.
    await click(app as AppWrapper, '[aria-label="À propos des variables et de leur portée"]');
    expect(app?.get(".envs .help__text").text().replace(/\s+/g, " ")).toContain(
      "gardé dans le coffre du système de ce poste, jamais envoyé.",
    );
  });

  it("« Remplacer… » : sélecteur, phrase de passe refusée puis acceptée (R9)", async () => {
    const opened = await openPage(true);
    opened.core.uploads.nextCertPick = "C:\\certificats\\nouveau.pfx";
    await click(app as AppWrapper, ".cert button", "Remplacer…");
    await flushPromises();
    const input = card().get<HTMLInputElement>(".cert__import input[type=password]");
    expect(card().get(".cert__label").text()).toBe("Phrase de passe de « nouveau.pfx »");
    expect(document.activeElement).toBe(input.element);

    await input.setValue("faux");
    await card().get(".cert__import").trigger("submit");
    await flushPromises();
    expect(card().get('[role="alert"]').text()).toContain("phrase de passe incorrecte");
    expect(input.attributes("aria-invalid")).toBe("true");

    await input.setValue("phrase");
    await card().get(".cert__import").trigger("submit");
    await flushPromises();
    expect(card().find(".cert__import").exists()).toBe(false);
    expect(card().get(".cert__name").text()).toBe("nouveau.pfx");
    expect(
      opened.core.calls.filter((c) => c.cmd === "environment_cert_import").at(-1)?.args,
    ).toEqual({
      project: BOUTIQUE_TESTS,
      name: "Recette fonctionnelle",
      path: "C:\\certificats\\nouveau.pfx",
      passphrase: "phrase",
    });
  });

  it("Échap ou « Annuler » abandonne l'import ; un sélecteur annulé ne change rien", async () => {
    const opened = await openPage(true);
    opened.core.uploads.nextCertPick = null;
    await click(app as AppWrapper, ".cert button", "Remplacer…");
    await flushPromises();
    expect(card().find(".cert__import").exists()).toBe(false);

    opened.core.uploads.nextCertPick = "C:\\a.pfx";
    await click(app as AppWrapper, ".cert button", "Remplacer…");
    await flushPromises();
    await card().get(".cert__import input").trigger("keydown", { key: "Escape" });
    expect(card().find(".cert__import").exists()).toBe(false);
    expect(opened.core.calls.some((c) => c.cmd === "environment_cert_import")).toBe(false);
  });

  it("les serveurs s'écrivent dans le projet (R10)", async () => {
    const opened = await openPage(true);
    const input = card().get<HTMLInputElement>(".cert__domains input");
    await input.setValue("scoring.recette.partenaire.fr, *.partenaire.fr");
    await input.trigger("change");
    await flushPromises();
    expect(opened.core.calls.find((c) => c.cmd === "environment_cert_domains")?.args).toEqual({
      project: BOUTIQUE_TESTS,
      name: "Recette fonctionnelle",
      domains: ["scoring.recette.partenaire.fr", "*.partenaire.fr"],
    });
  });

  it("sans certificat : « + Certificat client… » importe, puis les serveurs se renseignent", async () => {
    const opened = await openPage(false);
    // MB9 : la carte ne paraît qu'une fois un certificat attendu ou importé.
    expect(app?.find(".cert").exists()).toBe(false);
    await click(
      app as AppWrapper,
      `[aria-label="Actions sur l'environnement Recette fonctionnelle"]`,
    );
    await click(app as AppWrapper, '[role="menuitem"]', "+ Certificat client…");
    await flushPromises();
    await card().get(".cert__import input").setValue("phrase");
    await card().get(".cert__import").trigger("submit");
    await flushPromises();
    expect(card().get(".cert__name").text()).toBe("scoring-recette.pfx");
    expect(card().find(".cert__domains input").exists()).toBe(true);
    expect(opened.core.uploads.certs.size).toBe(1);
  });

  it("attendu par le projet, absent du poste : « Importer… »", async () => {
    const opened = await openProject((c) => {
      c.workbench.envs.push(structuredClone(RECETTE));
      c.uploads.certs.set(`${BOUTIQUE_TESTS}\nrecette fonctionnelle`, {
        domains: ["scoring.recette.partenaire.fr"],
        vault: "coffre de Windows",
      });
    });
    app = opened.app;
    await click(app, `[aria-label="Plus d'actions sur boutique-tests"]`);
    await click(app, '[role="menuitem"]', "Gérer les environnements…");
    await click(app, ".envs .envs__item", "Recette fonctionnelle");
    await flushPromises();
    expect(card().get(".cert__name").text()).toBe("Aucun certificat sur ce poste");
    expect(
      card()
        .findAll("button")
        .map((b) => b.text()),
    ).toContain("Importer…");
  });
});
