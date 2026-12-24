/**
 * V3 lot D (docs/plan-v3.md, AU3) : authentification Windows (NTLM), réglée sur le projet ;
 * domaine, identifiant et mot de passe, puis la carte de l'authentification héritée.
 */
import { clearMocks } from "@tauri-apps/api/mocks";
import { flushPromises } from "@vue/test-utils";
import { afterEach, describe, expect, it } from "vitest";

import { authKindLabel, authSentIn, authVariables, emptyOAuth2 } from "@/lib/auth";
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

describe("Authentification Windows (AU3)", () => {
  it("« Windows (NTLM) » : domaine, identifiant et mot de passe enregistrés", async () => {
    let core;
    ({ app, core } = await openProject());
    await click(app, `[aria-label="Plus d'actions sur boutique-tests"]`);
    await click(app, '[role="menuitem"]', "Réglages du projet…");
    const type = app.get<HTMLSelectElement>("dialog[open] select");
    expect(type.findAll("option").map((o) => o.text())).toContain("Windows (NTLM)");
    await type.setValue("ntlm");
    await flushPromises();
    const dialog = app.get("dialog[open]");
    expect(dialog.text()).toContain("défi NTLM");
    await app.get('dialog[open] input[placeholder="BOUTIQUE"]').setValue("BOUTIQUE");
    const fields = app.findAll<HTMLInputElement>("dialog[open] .field input");
    const user = fields.find((f) => f.element.labels?.[0]?.textContent === "Identifiant");
    const password = fields.find((f) => f.element.labels?.[0]?.textContent === "Mot de passe");
    await user?.setValue("jdupont");
    // En clair, le mot de passe partirait dans le fichier de l'équipe : la fenêtre le dit alors.
    expect(dialog.find(".note").exists()).toBe(false);
    await password?.setValue("Secret-42");
    expect(dialog.get(".note").text()).toContain("En clair, ce secret part dans le fichier");
    await password?.setValue("{{motDePasse}}");
    expect(dialog.find(".note").exists()).toBe(false);
    await new Promise((resolve) => setTimeout(resolve, AUTOSAVE_MS + 50));
    await flushPromises();
    const saved = core.calls.filter((c) => c.cmd === "project_auth_save").at(-1);
    const auth = saved?.args.auth as Auth;
    expect(auth.type).toBe("ntlm");
    expect(auth.domain).toBe("BOUTIQUE");
    expect(auth.username).toBe("jdupont");
    expect(auth.password).toBe("{{motDePasse}}");
  });

  it("carte héritée : nature, en-tête masqué et variables lues", () => {
    const auth: Auth = {
      type: "ntlm",
      username: "jdupont",
      password: "{{motDePasse}}",
      domain: "{{domaine}}",
      token: "",
      name: "",
      value: "",
      location: "header",
      other: "",
      oauth2: emptyOAuth2(),
    };
    expect(authKindLabel(auth)).toBe("Windows (NTLM)");
    expect(authSentIn(auth)).toBe("Authorization: NTLM ••••••••");
    expect(authVariables(auth)).toEqual(["domaine", "motDePasse"]);
  });
});
