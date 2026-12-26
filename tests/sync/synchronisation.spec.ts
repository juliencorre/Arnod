/**
 * Version 2, lots E et F (`docs/plan-v2.md`) : synchronisation avec l'équipe. Barre d'état
 * (SY4), relier le projet (7.1-a), panneau « Synchronisation » (7.1-b), conflit (7.1-c),
 * secrets manquants (7.1-e), pastilles et historique en clair (7.1-d). Le cœur décrit tout en
 * clair ; l'interface affiche et transmet les choix.
 */
import { clearMocks } from "@tauri-apps/api/mocks";
import { flushPromises } from "@vue/test-utils";
import { afterEach, describe, expect, it } from "vitest";

import { initial, statusAction, statusLabel, statusTitle } from "@/lib/sync";
import { useWorkbenchStore } from "@/stores/workbench";

import type { FakeCore } from "../fakeCore";
import { item, linked } from "../fakeSync";
import type { AppWrapper } from "../mountApp";
import { click, openEditorTab, openProject } from "../workbench/helpers";

const PROJECT = "p-boutique-tests";
const OTHER = "p-auth-sso";

let app: AppWrapper | undefined;

afterEach(() => {
  app?.unmount();
  app = undefined;
  clearMocks();
  document.body.innerHTML = "";
});

function statusText(wrapper: AppWrapper): string {
  return wrapper.get(".statusbar [role='status']").text();
}

function dialog(title: string): HTMLDialogElement {
  const found = Array.from(document.querySelectorAll<HTMLDialogElement>("dialog[open]")).find((d) =>
    d.querySelector(".dialog__title")?.textContent.includes(title),
  );
  if (!found) throw new Error(`fenêtre « ${title} » non ouverte`);
  return found;
}

/** Entrées du menu « ⋯ » d'un projet de la barre latérale, laissé ouvert. */
async function projectMenu(wrapper: AppWrapper, name = "boutique-tests"): Promise<string[]> {
  await click(wrapper, `[aria-label="Plus d'actions sur ${name}"]`);
  return wrapper.findAll('.project [role="menuitem"]').map((item) => item.text());
}

async function chooseInProjectMenu(
  wrapper: AppWrapper,
  label: string,
  name = "boutique-tests",
): Promise<void> {
  await projectMenu(wrapper, name);
  await click(wrapper, '.project [role="menuitem"]', label);
}

async function press(element: Element | null | undefined): Promise<void> {
  if (!(element instanceof HTMLElement)) throw new Error("élément introuvable");
  element.click();
  await flushPromises();
}

function button(root: Element, text: string): HTMLButtonElement | undefined {
  return Array.from(root.querySelectorAll<HTMLButtonElement>("button")).find((b) =>
    b.textContent.includes(text),
  );
}

describe("libellés de la synchronisation (pur)", () => {
  it("la barre d'état dit l'état en clair", () => {
    expect(statusLabel(linked("p"))).toBe("À jour avec l'équipe");
    expect(
      statusLabel(
        linked(
          "p",
          [item("a", "A", "x"), item("b", "B", "x"), item("c", "C", "x")],
          [item("d", "D", "x"), item("e", "E", "x")],
        ),
      ),
    ).toBe("3 à récupérer · 2 à envoyer");
    expect(statusLabel({ ...linked("p"), conflicts: 1 })).toBe("1 conflit à résoudre");
    expect(statusLabel({ ...linked("p"), error: "hors ligne" })).toBe("Vérification impossible");
    expect(initial("marc")).toBe("M");
    expect(initial("  ")).toBe("?");
  });

  it("S17 : un clic récupère quand rien n'attend d'être envoyé ; l'infobulle le dit", () => {
    const now = Date.now();
    const arrive = [item("a", "A", "x"), item("b", "B", "x")];
    expect(statusAction({ ...linked("p"), conflicts: 1 })).toBe("conflicts");
    expect(statusTitle({ ...linked("p"), conflicts: 1 })).toBe("Résoudre le conflit avec l'équipe");
    expect(statusAction(linked("p", arrive))).toBe("pull");
    expect(statusTitle(linked("p", arrive))).toBe("Récupérer 2 modifications de l'équipe");
    // Des modifications attendent : le panneau, pour choisir ce qui part.
    expect(statusAction(linked("p", arrive, [item("c", "C", "x")]))).toBe("panel");
    // Infobulle hors erreur : à jour, elle dit quand la vérification a eu lieu.
    expect(statusTitle({ ...linked("p"), checkedAt: now - 60_000 }, now)).toBe(
      "Ouvrir la synchronisation · vérifié il y a 1 min",
    );
    // Une vérification en échec : le panneau, qui la montre, et l'erreur en infobulle.
    expect(statusAction({ ...linked("p", arrive), error: "hors ligne" })).toBe("panel");
    expect(statusTitle({ ...linked("p", arrive), error: "hors ligne" })).toBe(
      "Dernière vérification impossible : hors ligne",
    );
  });
});

describe("synchronisation (7.1)", () => {
  it("SY4, 7.1-a : un projet non partagé se relie et s'envoie, depuis son menu ⋯", async () => {
    let core: FakeCore;
    ({ app, core } = await openProject());
    // Rien à dire d'un projet qui n'est pas partagé : pas de barre d'état (plan-meme-barre, MB7).
    expect(app.find(".statusbar").exists()).toBe(false);
    await chooseInProjectMenu(app, "Partager avec l'équipe…");
    const link = dialog("Synchroniser boutique-tests");
    const token = link.querySelector<HTMLInputElement>('input[type="password"]');
    if (!token) throw new Error("jeton introuvable");
    token.value = "ghp_jeton";
    token.dispatchEvent(new Event("input"));
    await flushPromises();
    await press(button(link, "Vérifier le jeton"));
    expect(core.calls.find((c) => c.cmd === "sync_token")?.args).toMatchObject({
      forge: "github",
      host: "github.com",
      token: "ghp_jeton",
    });
    expect(link.querySelector(".link__connected")?.textContent).toContain("julien-corre");
    const repositories = [...link.querySelectorAll<HTMLElement>('[role="option"]')];
    repositories.find((o) => o.textContent.includes("acme/boutique-tests"))?.click();
    await flushPromises();
    await press(button(link, "Relier et envoyer"));
    expect(core.calls.find((c) => c.cmd === "sync_link")?.args).toMatchObject({
      project: PROJECT,
      url: "https://github.com/acme/boutique-tests.git",
      branch: "main",
      account: { login: "julien-corre" },
    });
    expect(link.querySelector(".link__error")).toBeNull();
    expect(document.querySelector("dialog[open]")).toBeNull();
    expect(statusText(app)).toBe("À jour avec l'équipe");
    expect(app.get(".toast").text()).toContain("Projet relié et envoyé");
    // Partagé, il se synchronise dans la barre d'état : l'entrée quitte ses menus.
    expect(await projectMenu(app)).not.toContain("Partager avec l'équipe…");
  });

  it("MB7 : le menu ⋯ d'un projet déjà partagé, jamais ouvert, ne propose pas de le partager", async () => {
    let core: FakeCore;
    ({ app, core } = await openProject((c) => {
      c.sync.views.set(OTHER, linked(OTHER));
    }));
    const read = (): unknown[] =>
      core.calls.filter((c) => c.cmd === "sync_status" && c.args.project === OTHER);
    expect(read()).toHaveLength(0);
    // Son état est lu à l'approche de sa ligne, une seule fois.
    const row = app
      .get(`[aria-label="Plus d'actions sur auth-sso"]`)
      .element.closest(".project__row");
    for (let i = 0; i < 2; i++) {
      row?.dispatchEvent(new Event("pointerenter"));
      await flushPromises();
    }
    expect(read()).toHaveLength(1);
    expect(await projectMenu(app, "auth-sso")).not.toContain("Partager avec l'équipe…");
    expect(read()).toHaveLength(1);
  });

  it("MB7 : l'accueil d'un projet propose aussi de le partager", async () => {
    ({ app } = await openProject());
    await click(app, ".home-bar__more");
    const entries = app.findAll('.home-bar [role="menuitem"]').map((i) => i.text());
    expect(entries.at(-1)).toBe("Partager avec l'équipe…");
    await click(app, '.home-bar [role="menuitem"]', "Partager avec l'équipe…");
    dialog("Synchroniser boutique-tests");
  });

  it("7.1-b : ce qui arrive, mes modifications à cocher, un message, puis récupérer et envoyer", async () => {
    let core: FakeCore;
    ({ app, core } = await openProject((c) => {
      c.sync.views.set(
        PROJECT,
        linked(
          PROJECT,
          [item("Clients/lister.yml", "Lister", "assertion body.page ajoutée", "Marc")],
          [
            item("Clients/creer.yml", "Créer", "2 assertions modifiées"),
            item("sante.yml", "Santé", "adresse modifiée"),
          ],
        ),
      );
    }));
    expect(statusText(app)).toBe("1 à récupérer · 2 à envoyer");
    await click(app, ".statusbar__sync");
    const panel = dialog("Synchronisation");
    expect(panel.textContent).toContain("acme / boutique-tests");
    expect(panel.textContent).toContain("branche main");
    expect(panel.textContent).toContain("Lister");
    expect(panel.textContent).toContain("assertion body.page ajoutée");
    expect(panel.textContent).toContain("Marc · il y a 2 h");
    expect(panel.textContent).toContain("2 sélectionnées");
    // S17 : un seul « Récupérer » (le bouton plein) ; compteurs en pastille.
    expect(
      Array.from(panel.querySelectorAll("button")).filter((b) =>
        b.textContent.trim().startsWith("Récupérer"),
      ),
    ).toHaveLength(1);
    expect(Array.from(panel.querySelectorAll(".panel__count")).map((c) => c.textContent)).toEqual([
      "1",
      "2",
    ]);
    // Pas de fichier ni de commit à l'écran (R14).
    expect(panel.textContent).not.toContain(".yml");
    const boxes = panel.querySelectorAll<HTMLInputElement>('input[type="checkbox"]');
    await press(boxes[1]);
    expect(panel.textContent).toContain("1 sélectionnée");
    // « Envoyer seulement » n'est offert que quand rien n'arrive.
    expect(button(panel, "Envoyer seulement")).toBeUndefined();
    const message = panel.querySelector<HTMLInputElement>(".panel__input");
    if (!message) throw new Error("message introuvable");
    message.value = "Assertions de création";
    message.dispatchEvent(new Event("input"));
    await flushPromises();
    await press(button(panel, "Récupérer puis envoyer"));
    expect(core.calls.find((c) => c.cmd === "sync_pull_push")?.args).toEqual({
      project: PROJECT,
      items: ["Clients/creer.yml"],
      message: "Assertions de création",
      pull: true,
      push: true,
    });
    expect(statusText(app)).toBe("1 à envoyer");
    expect(document.querySelector("dialog[open]")).toBeNull();
  });

  it("7.1-c : un conflit se règle élément par élément, rien n'est écrit avant de valider", async () => {
    let core: FakeCore;
    ({ app, core } = await openProject((c) => {
      c.sync.views.set(
        PROJECT,
        linked(PROJECT, [item("Clients/lister.yml", "Lister", "x", "Marc")]),
      );
      c.sync.conflicts.set(PROJECT, [
        {
          item: { ...item("Clients/lister.yml", "Lister", "x"), place: "Clients" },
          author: "Marc",
          at: Date.now() - 7_200_000,
          elements: [
            {
              key: "assertions:body.installments#0",
              label: "Assertion body.installments",
              ours: "égal à 4",
              theirs: "entre 2 et 4",
              both: true,
            },
            { key: "url", label: "Adresse", ours: "/v2", theirs: "/v3", both: false },
          ],
          merged: [{ label: "Corps", theirs: true }],
          ours: "info: {}",
          theirs: "info: {}",
        },
      ]);
    }));
    // S17 : rien n'attend d'être envoyé, la barre d'état récupère d'un clic.
    await click(app, ".statusbar__sync");
    expect(core.calls.find((c) => c.cmd === "sync_pull_push")?.args).toMatchObject({
      pull: true,
      push: false,
    });
    const conflict = dialog("1 conflit à résoudre");
    expect(conflict.textContent).toContain("Assertion body.installments");
    expect(conflict.textContent).toContain("Corps : fusionné automatiquement · seul Marc l'a");
    const validate = () => button(conflict, "Valider la résolution");
    expect(validate()?.disabled).toBe(true);
    const radios = conflict.querySelectorAll<HTMLInputElement>('input[type="radio"]');
    // S18 : rien n'est précoché ; les choix restants sont comptés.
    expect(Array.from(radios).some((r) => r.checked)).toBe(false);
    expect(conflict.querySelector(".conflict__status")?.textContent.trim()).toBe(
      "2 choix restants",
    );
    // Assertion : garder les deux ; adresse : celle de Marc.
    radios[2]?.click();
    await flushPromises();
    expect(conflict.querySelector(".conflict__status")?.textContent.trim()).toBe("1 choix restant");
    radios[4]?.click();
    await flushPromises();
    expect(validate()?.disabled).toBe(false);
    await press(validate());
    expect(core.sync.resolved).toEqual({
      "Clients/lister.yml": { "assertions:body.installments#0": "both", url: "theirs" },
    });
    expect(statusText(app)).toBe("À jour avec l'équipe");
  });

  it("R13 : abandonner laisse le projet tel quel", async () => {
    let core: FakeCore;
    ({ app, core } = await openProject((c) => {
      c.sync.views.set(PROJECT, { ...linked(PROJECT), conflicts: 1 });
      c.sync.conflicts.set(PROJECT, [
        {
          item: item("sante.yml", "Santé", "x"),
          author: "Sophie",
          at: 0,
          elements: [
            { key: "*", label: "Fichier entier", ours: "modifié", theirs: "supprimé", both: false },
          ],
          merged: [],
          ours: null,
          theirs: null,
        },
      ]);
    }));
    expect(statusText(app)).toBe("1 conflit à résoudre");
    await click(app, ".statusbar__sync");
    await press(button(dialog("1 conflit à résoudre"), "Abandonner la récupération"));
    expect(core.commands()).toContain("sync_abandon");
    expect(core.commands()).not.toContain("sync_resolve");
    expect(app.get(".toast").text()).toContain("le projet est resté tel quel");
  });

  it("7.1-e : les secrets manquants se renseignent ou attendent « Plus tard »", async () => {
    let core: FakeCore;
    ({ app, core } = await openProject((c) => {
      c.sync.views.set(PROJECT, linked(PROJECT, [item("sante.yml", "Santé", "x", "Marc")]));
      c.sync.missing = [{ environment: "Recette fonctionnelle", names: ["token", "cardKey"] }];
    }));
    await click(app, ".statusbar__sync");
    const banner = app.get(".missing");
    expect(banner.text()).toContain(
      "2 secrets à renseigner Recette fonctionnelle : token, cardKey",
    );
    await banner
      .findAll("button")
      .find((b) => b.text() === "Plus tard")
      ?.trigger("click");
    await flushPromises();
    expect(core.sync.later).toEqual([
      { environment: "Recette fonctionnelle", names: ["token", "cardKey"] },
    ]);
    expect(app.find(".missing").exists()).toBe(false);
  });

  it("S17, X3 : le panneau se ferme après une récupération ; la note sur les secrets est derrière « ? »", async () => {
    let core: FakeCore;
    ({ app, core } = await openProject((c) => {
      c.sync.views.set(
        PROJECT,
        linked(
          PROJECT,
          [item("Clients/lister.yml", "Lister", "x", "Marc")],
          [item("sante.yml", "Santé", "adresse modifiée")],
        ),
      );
    }));
    // Des modifications attendent : le clic ouvre le panneau, sans rien récupérer.
    await click(app, ".statusbar__sync");
    expect(core.commands()).not.toContain("sync_pull_push");
    const panel = dialog("Synchronisation");
    // La note n'est plus permanente au pied du panneau.
    expect(panel.querySelector(".dialog__footer")?.textContent).not.toContain("ne quittent jamais");
    const help = panel.querySelector<HTMLButtonElement>(
      'button[aria-label="Aide : ce qui part avec un envoi"]',
    );
    if (!help) throw new Error("aide introuvable");
    expect(help.getAttribute("aria-expanded")).toBe("false");
    const note = document.getElementById(help.getAttribute("aria-controls") ?? "");
    expect(note?.style.display).toBe("none");
    help.focus();
    expect(document.activeElement).toBe(help);
    await press(help);
    expect(help.getAttribute("aria-expanded")).toBe("true");
    expect(note?.style.display).toBe("");
    expect(note?.textContent).toContain("ne quittent jamais votre poste");
    // Tout décoché : le bouton plein ne fait que récupérer, puis le panneau se ferme.
    await press(panel.querySelector('input[type="checkbox"]'));
    await press(button(panel, "Récupérer"));
    expect(core.calls.find((c) => c.cmd === "sync_pull_push")?.args).toMatchObject({
      items: [],
      pull: true,
      push: false,
    });
    expect(document.querySelector("dialog[open]")).toBeNull();
    expect(statusText(app)).toBe("1 à envoyer");
  });

  it("S18 : un envoi arrêté par un conflit repart par « Valider et envoyer »", async () => {
    let core: FakeCore;
    ({ app, core } = await openProject((c) => {
      c.sync.views.set(
        PROJECT,
        linked(
          PROJECT,
          [item("Clients/lister.yml", "Lister", "x", "Marc")],
          [
            item("Clients/creer.yml", "Créer", "2 assertions modifiées"),
            item("sante.yml", "Santé", "adresse modifiée"),
          ],
        ),
      );
      c.sync.conflicts.set(PROJECT, [
        {
          item: item("Clients/lister.yml", "Lister", "x"),
          author: "Marc",
          at: Date.now() - 7_200_000,
          elements: [{ key: "url", label: "Adresse", ours: "/v2", theirs: "/v3", both: false }],
          merged: [],
          ours: "info: {}",
          theirs: "info: {}",
        },
      ]);
    }));
    await click(app, ".statusbar__sync");
    const panel = dialog("Synchronisation");
    const message = panel.querySelector<HTMLInputElement>(".panel__input");
    if (!message) throw new Error("message introuvable");
    message.value = "Assertions";
    message.dispatchEvent(new Event("input"));
    await flushPromises();
    await press(button(panel, "Récupérer puis envoyer"));
    const conflict = dialog("1 conflit à résoudre");
    expect(conflict.querySelector(".conflict__status")?.textContent.trim()).toBe(
      "1 choix restant · 2 modifications attendent d'être envoyées",
    );
    expect(button(conflict, "Valider la résolution")).toBeUndefined();
    const send = () => button(conflict, "Valider et envoyer");
    expect(send()?.disabled).toBe(true);
    await press(conflict.querySelectorAll<HTMLInputElement>('input[type="radio"]')[0]);
    expect(conflict.querySelector(".conflict__status")?.textContent.trim()).toBe(
      "2 modifications attendent d'être envoyées",
    );
    await press(send());
    expect(core.sync.resolved).toEqual({ "Clients/lister.yml": { url: "ours" } });
    expect(core.sync.sent).toEqual([
      { items: ["Clients/creer.yml", "sante.yml"], message: "Assertions" },
    ]);
    expect(statusText(app)).toBe("À jour avec l'équipe");
    expect(app.get(".toast").text()).toContain("Conflit résolu, modifications envoyées");
  });

  it("S19 : le bandeau nomme chaque environnement ; « Renseigner » ouvre le premier, curseur dans son secret", async () => {
    ({ app } = await openProject((c) => {
      c.workbench.envs.push(
        {
          name: "Recette fonctionnelle",
          color: "orange",
          protected: false,
          variables: [],
          locals: ["token", "cardKey"],
        },
        {
          name: "Pré-production",
          color: "violet",
          protected: true,
          variables: [],
          locals: ["token"],
        },
      );
      c.sync.views.set(PROJECT, linked(PROJECT, [item("sante.yml", "Santé", "x", "Marc")]));
      c.sync.missing = [
        { environment: "Recette fonctionnelle", names: ["cardKey", "token"] },
        { environment: "Pré-production", names: ["token"] },
      ];
    }));
    await click(app, ".statusbar__sync");
    const banner = app.get(".missing");
    expect(banner.text()).toContain(
      "3 secrets à renseigner Recette fonctionnelle : cardKey, token · Pré-production : token",
    );
    expect(banner.text()).toContain("Ils sont rangés dans le coffre du système");
    await click(app, ".missing button", "Renseigner");
    // La page s'ouvre sur l'environnement nommé (l'actif est « Local »), curseur dans le secret.
    expect(app.get('.envs__item[aria-current="true"]').text()).toContain("Recette fonctionnelle");
    const focused = document.activeElement;
    expect(focused instanceof HTMLInputElement ? focused.dataset.local : null).toBe("cardKey");
    // Les autres environnements restent nommés dans le bandeau.
    expect(app.get(".missing").text()).toContain("1 secret à renseigner Pré-production : token");
    await click(app, ".missing button", "Renseigner");
    expect(app.get('.envs__item[aria-current="true"]').text()).toContain("Pré-production");
    const next = document.activeElement;
    expect(next instanceof HTMLInputElement ? next.dataset.local : null).toBe("token");
    expect(app.find(".missing").exists()).toBe(false);
    expect(await useWorkbenchStore().saveAll()).toEqual([]);
  });

  it("7.1-d : pastille du collègue et historique en clair dans l'onglet « Équipe »", async () => {
    let core: FakeCore;
    ({ app, core } = await openProject((c) => {
      c.sync.views.set(PROJECT, {
        ...linked(PROJECT),
        received: { "Clients/lister.yml": "Marc" },
      });
      c.sync.journal = [
        {
          author: "Marc",
          at: Date.now() - 7_200_000,
          detail: "assertion body.page ajoutée",
          message: "Pagination",
          before: "avant: 1",
          after: "après: 2",
        },
      ];
    }));
    const row = app.get('[role="treeitem"][data-path="Clients/lister.yml"]');
    expect(row.get(".row__author").text()).toContain("modifiée par Marc");
    await row.trigger("click");
    await flushPromises();
    // X1 : « Équipe » est rangé dans « Plus ▾ ».
    await openEditorTab(app, "Équipe");
    expect(core.calls.find((c) => c.cmd === "sync_journal")?.args).toEqual({
      project: PROJECT,
      path: "Clients/lister.yml",
    });
    const team = app.get(".team");
    expect(team.text()).toContain("Marc a modifié cette requête — modification récupérée.");
    expect(team.text()).toContain("Marc · assertion body.page ajoutée « Pagination »");
    await click(app, ".team button", "Voir ce qui a changé");
    expect(app.get(".team__diff").text()).toContain("après: 2");
  });
});
