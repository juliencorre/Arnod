/**
 * V3 lot D (docs/plan-v3.md, AU2) : OAuth 2 avec connexion par le navigateur (code
 * d'autorisation + PKCE), réglé sur le projet, « Se connecter… » sur la carte du jeton.
 */
import { clearMocks } from "@tauri-apps/api/mocks";
import { flushPromises } from "@vue/test-utils";
import { afterEach, describe, expect, it } from "vitest";

import { AUTOSAVE_MS } from "@/stores/workbench";
import type { Auth } from "@/types/ipc";

import type { AppWrapper } from "../mountApp";
import { click, openProject } from "../workbench/helpers";

let app: AppWrapper | undefined;

afterEach(() => {
  app?.unmount();
  app = undefined;
  clearMocks();
  document.body.innerHTML = "";
});

async function waitAutosave(): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, AUTOSAVE_MS + 50));
  await flushPromises();
}

describe("OAuth 2 avec connexion (AU2)", () => {
  it("« OAuth 2 (connexion) » : URL d'autorisation, adresse de retour, PKCE, puis « Se connecter… »", async () => {
    let core;
    ({ app, core } = await openProject());
    await click(app, `[aria-label="Plus d'actions sur boutique-tests"]`);
    await click(app, '[role="menuitem"]', "Réglages du projet…");
    const type = app.get<HTMLSelectElement>("dialog[open] select");
    expect(type.findAll("option").map((o) => o.text())).toContain("OAuth 2 (connexion)");
    await type.setValue("oauth2Code");
    await flushPromises();
    const dialog = app.get("dialog[open]");
    expect(dialog.text()).toContain("Connexion dans votre navigateur");
    await app
      .get('input[placeholder="{{authUrl}}/oauth/authorize"]')
      .setValue("{{authUrl}}/oauth/authorize");
    await app.get('input[placeholder="{{authUrl}}/oauth/token"]').setValue("{{authUrl}}/token");
    expect(app.find('input[placeholder="http://127.0.0.1/callback"]').exists()).toBe(true);
    const pkce = app.get<HTMLInputElement>("dialog[open] .oauth2__check input");
    expect(pkce.element.checked).toBe(true);
    await pkce.setValue(false);
    await waitAutosave();
    const saved = core.calls.filter((c) => c.cmd === "project_auth_save").at(-1);
    const auth = saved?.args.auth as Auth;
    expect(auth.type).toBe("oauth2");
    expect(auth.oauth2.flow).toBe("authorizationCode");
    expect(auth.oauth2.authorizationUrl).toBe("{{authUrl}}/oauth/authorize");
    expect(auth.oauth2.pkceDisabled).toBe(true);

    expect(app.get("dialog[open]").text()).toContain("Pas encore connecté");
    await click(app, "dialog[open] button", "Se connecter…");
    expect(core.calls.some((c) => c.cmd === "oauth2_token_renew")).toBe(true);
    expect(app.get("dialog[open]").text()).toContain("Obtenu par connexion à");
    expect(app.findAll("dialog[open] button").map((b) => b.text())).toContain("Se reconnecter…");
  });

  it("une requête ne propose la connexion que si elle l'a déjà (elle se règle sur le projet)", async () => {
    ({ app } = await openProject());
    await click(app, '[role="treeitem"]', "Créer");
    await click(app, ".editor__tab", "Auth");
    const options = app
      .get<HTMLSelectElement>(".auth select")
      .findAll("option")
      .map((o) => o.text());
    expect(options).toContain("OAuth 2 (identifiants client)");
    expect(options).not.toContain("OAuth 2 (connexion)");
  });
});
