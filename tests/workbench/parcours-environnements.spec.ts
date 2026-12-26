/**
 * Environnements et authentification du projet selon l'étude des parcours (S8 à S10, S14, X3,
 * X4 ; défaut 1) : page des environnements (3.3-a), « Nouvel environnement » (3.3-b) et réglages
 * du projet (3.4-a).
 */
import { clearMocks } from "@tauri-apps/api/mocks";
import { flushPromises } from "@vue/test-utils";
import { afterEach, describe, expect, it } from "vitest";

import { AUTOSAVE_MS } from "@/stores/workbench";
import type { EnvironmentDoc } from "@/types/ipc";

import type { FakeCore } from "../fakeCore";
import type { AppWrapper } from "../mountApp";
import { click, openProject } from "./helpers";

let app: AppWrapper | undefined;

afterEach(() => {
  app?.unmount();
  app = undefined;
  clearMocks();
  document.body.innerHTML = "";
});

/** Laisse passer l'enregistrement automatique (600 ms) et les appels qui suivent. */
async function waitAutosave(): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, AUTOSAVE_MS + 100));
  await flushPromises();
}

/** Ajoute « Recette » après « Local », actif. */
function withRecette(c: FakeCore): void {
  c.workbench.envs.push({
    name: "Recette",
    color: "blue",
    protected: false,
    variables: [{ name: "baseUrl", value: "https://recette.boutique.dev" }],
    locals: [],
  });
}

/** Ouvre la page des environnements de boutique-tests par la pastille. */
async function openEnvironments(target: AppWrapper): Promise<void> {
  await click(target, '[aria-label="Environnement de boutique-tests : Local"]');
  await click(target, '[role="menuitem"]', "Gérer les environnements…");
  await flushPromises();
}

function saves(core: FakeCore): EnvironmentDoc[] {
  return core.calls
    .filter((c) => c.cmd === "environment_save")
    .map((c) => c.args.environment as EnvironmentDoc);
}

describe("page des environnements (3.3-a)", () => {
  it("défaut 1 : une ligne ajoutée n'est écrite qu'une fois son nom et sa portée fixés", async () => {
    let core;
    ({ app, core } = await openProject());
    await openEnvironments(app);
    await click(app, ".envs button", "+ Variable");
    const name = app.get('.envs__pending input[aria-label="Nom de la nouvelle variable"]');
    // X4 : le curseur est dans le nom de la ligne ajoutée.
    expect(document.activeElement).toBe(name.element);

    // Une valeur saisie avant le nom n'écrit rien, même après le délai d'enregistrement.
    await app
      .get('.envs__pending input[aria-label="Valeur de la nouvelle variable"]')
      .setValue("eu-west");
    await waitAutosave();
    expect(saves(core)).toEqual([]);

    // Le nom donné, quitter la ligne la fixe : elle part partagée, avec sa valeur.
    await name.setValue("region");
    await flushPromises();
    await app.get(".envs__pending").trigger("focusout", { relatedTarget: null });
    await waitAutosave();
    const saved = saves(core).at(-1);
    expect(saved?.variables).toContainEqual({ name: "region", value: "eu-west" });
    expect(saved?.variables.some((v) => v.name === "")).toBe(false);
    expect(app.find(".envs__pending").exists()).toBe(false);
  });

  it("S9 : un nom de secret fait proposer la portée locale ; la valeur va au coffre", async () => {
    let core;
    ({ app, core } = await openProject());
    await openEnvironments(app);
    await click(app, ".envs button", "+ Variable");
    const row = app.get(".envs__pending");
    await row.get('input[aria-label="Nom de la nouvelle variable"]').setValue("apiToken");
    await flushPromises();
    expect(core.calls.find((c) => c.cmd === "variable_scope")?.args).toEqual({ name: "apiToken" });
    const scope = row.get<HTMLSelectElement>("select");
    expect(scope.element.value).toBe("local");
    const value = row.get('input[aria-label="Valeur de apiToken"]');
    expect(value.attributes("type")).toBe("password");
    await value.setValue("abc123");
    expect(saves(core)).toEqual([]);

    // Entrée dans la valeur : la ligne est enregistrée, une autre de même portée suit (X4).
    await value.trigger("keydown", { key: "Enter" });
    await flushPromises();
    const saved = saves(core).at(-1);
    expect(saved?.locals).toContain("apiToken");
    expect(saved?.variables.some((v) => v.name === "apiToken")).toBe(false);
    expect(core.calls.find((c) => c.cmd === "local_set")?.args).toMatchObject({
      environment: "Local",
      name: "apiToken",
      value: "abc123",
      secret: true,
    });
    expect(app.html()).not.toContain("abc123");
    const next = app.get(".envs__pending");
    expect(next.get<HTMLSelectElement>("select").element.value).toBe("local");
    expect(document.activeElement).toBe(
      next.get('input[aria-label="Nom de la nouvelle variable"]').element,
    );
  });

  it("« + Variable locale » : portée locale choisie, valeur masquée, le nom ne la change plus", async () => {
    let core;
    ({ app, core } = await openProject());
    await openEnvironments(app);
    await click(app, '[aria-label="Ajouter une autre variable"]');
    await click(app, '[role="menuitem"]', "+ Variable locale");
    const row = app.get(".envs__pending");
    expect(row.get<HTMLSelectElement>("select").element.value).toBe("local");
    expect(row.get('input[aria-label="Valeur de la nouvelle variable"]').attributes("type")).toBe(
      "password",
    );
    await row.get('input[aria-label="Nom de la nouvelle variable"]').setValue("region");
    await flushPromises();
    expect(core.calls.some((c) => c.cmd === "variable_scope")).toBe(false);
    expect(row.get<HTMLSelectElement>("select").element.value).toBe("local");
  });

  it("une seule action de création ; l'actif est marqué, « Utiliser » sur les autres (S8)", async () => {
    let core;
    ({ app, core } = await openProject(withRecette));
    await openEnvironments(app);
    const page = app.get(".envs");
    expect(
      page.findAll("button").filter((b) => b.text().includes("Nouvel environnement")),
    ).toHaveLength(1);
    // Pas d'aide permanente : ni introduction, ni note de protection.
    expect(page.find(".envs__intro").exists()).toBe(false);
    expect(page.find(".envs__side-note").exists()).toBe(false);

    // Local est l'actif : « actif » à côté du nom, pas de « Utiliser ».
    const nameRow = () => app?.get(".envs__name-row");
    expect(nameRow()?.find(".envs__active").text()).toBe("actif");
    expect(
      nameRow()
        ?.findAll("button")
        .some((b) => b.text() === "Utiliser"),
    ).toBe(false);

    await click(app, ".envs__item", "Recette");
    expect(nameRow()?.find(".envs__active").exists()).toBe(false);
    await click(app, ".envs__name-row button", "Utiliser");
    expect(core.calls.find((c) => c.cmd === "environment_select")?.args).toMatchObject({
      name: "Recette",
    });
    expect(nameRow()?.find(".envs__active").text()).toBe("actif");
  });

  it("X3 : l'aide des portées est derrière le « ? » du titre « Variables »", async () => {
    ({ app } = await openProject());
    await openEnvironments(app);
    const help = app.get('.envs button[aria-label="À propos des variables et de leur portée"]');
    expect(help.attributes("type")).toBe("button");
    expect(help.attributes("aria-expanded")).toBe("false");
    const text = app.get(`#${help.attributes("aria-controls") ?? ""}`);
    expect((text.element as HTMLElement).style.display).toBe("none");
    await help.trigger("click");
    expect(help.attributes("aria-expanded")).toBe("true");
    expect((text.element as HTMLElement).style.display).toBe("");
    expect(text.text()).toContain("Un nom de secret");
  });
});

describe("nouvel environnement (3.3-b)", () => {
  /** Ouvre « Nouvel environnement » depuis la page et donne le nom. */
  async function openDialog(target: AppWrapper, name: string): Promise<void> {
    await openEnvironments(target);
    await click(target, ".envs button", "+ Nouvel environnement");
    await target.get("#new-environment input[type='text']").setValue(name);
  }

  function useNowBox(target: AppWrapper) {
    const label = target
      .findAll("#new-environment label")
      .find((l) => l.text().includes("Utiliser maintenant"));
    if (!label) throw new Error("« Utiliser maintenant » absent");
    return label.get<HTMLInputElement>("input[type='checkbox']");
  }

  it("S10 : « Utiliser maintenant » cochée par défaut, le nouvel environnement devient l'actif", async () => {
    let core;
    ({ app, core } = await openProject());
    await openDialog(app, "Recette client");
    expect(useNowBox(app).element.checked).toBe(true);
    // Plus d'aide permanente sous les champs (X3).
    expect(app.find("#new-environment .new-env__hint").exists()).toBe(false);
    await app.get("#new-environment").trigger("submit");
    await flushPromises();
    expect(core.calls.find((c) => c.cmd === "environment_create")?.args.environment).toMatchObject({
      name: "Recette client",
      useNow: true,
    });
    expect(core.workbench.active).toBe("Recette client");
  });

  it("S10 : jamais pour un environnement protégé ; décochée, l'actif reste", async () => {
    let core;
    ({ app, core } = await openProject());
    await openDialog(app, "Production");
    const protect = app
      .findAll("#new-environment label")
      .find((l) => l.text().includes("Protégé"))
      ?.get("input");
    await protect?.setValue(true);
    expect(useNowBox(app).element.disabled).toBe(true);
    expect(useNowBox(app).element.checked).toBe(false);
    await app.get("#new-environment").trigger("submit");
    await flushPromises();
    expect(core.calls.at(-1)?.cmd).not.toBe("environment_select");
    expect(core.calls.find((c) => c.cmd === "environment_create")?.args.environment).toMatchObject({
      name: "Production",
      protected: true,
      useNow: false,
    });
    expect(core.workbench.active).toBe("Local");
  });

  it("décochée, le nouvel environnement est créé sans changer l'actif", async () => {
    let core;
    ({ app, core } = await openProject());
    await openDialog(app, "Démo");
    await useNowBox(app).setValue(false);
    await app.get("#new-environment").trigger("submit");
    await flushPromises();
    expect(core.calls.find((c) => c.cmd === "environment_create")?.args.environment).toMatchObject({
      name: "Démo",
      useNow: false,
    });
    expect(core.workbench.active).toBe("Local");
  });
});

describe("réglages du projet (3.4-a)", () => {
  async function openSettings(target: AppWrapper): Promise<void> {
    await click(target, `[aria-label="Plus d'actions sur boutique-tests"]`);
    await click(target, '[role="menuitem"]', "Réglages du projet…");
    await target.get("dialog[open] select").setValue("oauth2");
    await flushPromises();
  }

  it("S14 : le secret client et le jeton se choisissent par environnement dans la fenêtre", async () => {
    let core;
    ({ app, core } = await openProject(withRecette));
    await openSettings(app);
    const card = app.get('dialog[open] section[aria-labelledby="token-title"]');
    const choice = card.get<HTMLSelectElement>("select");
    expect(card.find("label").text()).toBe("Environnement :");
    expect(choice.findAll("option").map((o) => o.text())).toEqual(["Local", "Recette"]);
    expect(choice.element.value).toBe("Local");

    // Changer d'environnement enregistre d'abord ce qui attend, puis relit celui choisi.
    await choice.setValue("Recette");
    await flushPromises();
    const loads = core.calls.filter((c) => c.cmd === "project_auth_load");
    expect(loads.at(-1)?.args).toMatchObject({ environment: "Recette" });
    expect(core.calls.filter((c) => c.cmd === "project_auth_save").at(-1)?.args).toMatchObject({
      environment: "Local",
    });
    expect(app.get("dialog[open]").text()).toContain("Secret client · Recette");

    // Le secret saisi va à l'environnement choisi ; le jeton aussi.
    await app.get('dialog[open] input[type="password"]').setValue("s3cr3t");
    await waitAutosave();
    expect(core.calls.filter((c) => c.cmd === "project_auth_save").at(-1)?.args).toMatchObject({
      environment: "Recette",
      clientSecret: "s3cr3t",
    });
    await click(app, "dialog[open] button", "Obtenir maintenant");
    expect(core.calls.find((c) => c.cmd === "oauth2_token_renew")?.args).toMatchObject({
      environment: "Recette",
    });
  });

  it("X3 : l'explication est derrière le « ? » de la carte du jeton", async () => {
    ({ app } = await openProject());
    await openSettings(app);
    const dialog = app.get("dialog[open]");
    expect(dialog.text()).not.toContain("Valent pour tout le projet");
    const help = dialog.get('button[aria-label="Aide sur le jeton et le secret client"]');
    expect(help.attributes("aria-expanded")).toBe("false");
    const text = app.get(`#${help.attributes("aria-controls") ?? ""}`);
    expect((text.element as HTMLElement).style.display).toBe("none");
    await help.trigger("click");
    expect(help.attributes("aria-expanded")).toBe("true");
    expect((text.element as HTMLElement).style.display).toBe("");
  });
});
