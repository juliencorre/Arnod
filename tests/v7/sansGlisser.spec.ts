/**
 * Glisser partout, sans glisser (docs/plan-glisser-partout.md, GP8 ; 4.1-a quinquies) : « Ajouter à une
 * campagne ▸ » d'un test, d'un dossier et d'une sélection, « Couvrir une exigence… » d'un test, sur le
 * faux cœur. Ce qui refuse est calculé et testé côté Rust (`core/src/recette/drop_tests.rs`).
 */
import { clearMocks } from "@tauri-apps/api/mocks";
import { type DOMWrapper, flushPromises } from "@vue/test-utils";
import { afterEach, describe, expect, it } from "vitest";

import type { FakeCore } from "../fakeCore";
import { BOUTIQUE_TESTS } from "../fixtures";
import type { AppWrapper } from "../mountApp";
import { openProject } from "../workbench/helpers";
import { click, openRecette, press, RECETTE } from "./campaignApp";

const CREATE = "commandes/Créer une commande";
const SCHEDULE = "paiements/Échéancier";
const REFUSED = "paiements/cas-erreurs/Refusé";
const TO_CAMPAIGN = "Ajouter à une campagne";

let app: AppWrapper;
let core: FakeCore;

afterEach(() => {
  app.unmount();
  clearMocks();
  document.body.innerHTML = "";
});

/** Ouvre le projet, ses dossiers de tests dépliés. */
async function open(setup?: (core: FakeCore) => void): Promise<void> {
  ({ app, core } = await openRecette(true, setup));
  for (const name of ["commandes", "paiements", "cas-erreurs", "clients"]) {
    if (row(name).get('[role="treeitem"]').attributes("aria-expanded") === "true") continue;
    await row(name).get(".row__chevron").trigger("click");
    await flushPromises();
  }
}

/** Ligne `name` du référentiel de tests. */
function row(name: string): DOMWrapper<Element> {
  const found = app
    .findAll(".tree .row")
    .find((line) => line.find('[role="treeitem"]').text().includes(name));
  if (!found) throw new Error(`ligne introuvable : ${name}`);
  return found;
}

/** Ouvre le « ⋯ » de la ligne `name`, au clic droit. */
async function openMenu(name: string): Promise<void> {
  await row(name).trigger("contextmenu");
  await flushPromises();
}

const labels = (selector: string) =>
  app.findAll(`${selector} > [role^="menuitem"]`).map((i) => i.get(".menu__label").text());

/** Entrées d'un sous-menu : son titre de groupe, puis « Smoke · Boutique v3 », ce qui est grisé entre (). */
const submenu = () =>
  app.findAll(".menu__list--sub > li").map((item) => {
    if (item.classes("menu__heading")) return `# ${item.text()}`;
    if (item.classes("menu__separator")) return "—";
    const note = item.find(".menu__note");
    const text = [item.get(".menu__label").text(), ...(note.exists() ? [note.text()] : [])];
    return item.attributes("aria-disabled") ? `(${text.join(" · ")})` : text.join(" · ");
  });

/** Choisit `label` dans le menu ouvert, puis `sub` dans son sous-menu. */
async function select(label: string, sub?: string): Promise<void> {
  await click(app, '.menu__popover > .menu__list > [role="menuitem"]', label);
  if (sub !== undefined) await click(app, '.menu__list--sub > [role="menuitem"]', sub);
}

const callsOf = (cmd: string) => core.calls.filter((call) => call.cmd === cmd);
const toast = () => app.findAll(".toast").at(-1);
const window_ = () => document.querySelector("dialog[open]");
const store = () => {
  const found = core.campaigns.projects[BOUTIQUE_TESTS];
  if (!found) throw new Error("campagnes introuvables");
  return found;
};
const campaigns = () => store().validations.get("boutique-v3")?.campaigns;
const links = (test: string) => core.requirements.links[BOUTIQUE_TESTS]?.get(test);

describe("« Ajouter à une campagne ▸ » (GP8)", () => {
  it("sous « ⋯ » d'un test, avec ses versions et ses exigences ; ce qui le joue déjà est grisé", async () => {
    await open();
    await openMenu("Refusé");
    expect(labels(".menu__popover > .menu__list")).toEqual([
      "Ajouter une étape",
      "Nouvelle requête",
      "Exécuter le test",
      "Copier la commande",
      "Charge…",
      "Créer un template…",
      "Version métier",
      "Nouvelle version du test",
      "Couvrir une exigence…",
      TO_CAMPAIGN,
      "Renommer",
      "Déplacer vers",
      "Copier ou déplacer vers…",
      "Supprimer",
    ]);
    await select(TO_CAMPAIGN);
    expect(submenu()).toEqual([
      "# Campagnes",
      "(Complète · déjà joué)",
      "Smoke · Boutique v3",
      "# Plans de test",
      "Smoke",
      "(Non-régression paiements · déjà joué)",
      "—",
      "Nouvelle campagne…",
    ]);
  });

  it("choisir une campagne y ajoute le test ; « Annuler » l'en retire", async () => {
    await open();
    await openMenu("Refusé");
    await select(TO_CAMPAIGN, "Smoke");
    expect(callsOf("recette_selection_add").at(-1)?.args).toMatchObject({
      target: { kind: "campaign", version: "boutique-v3", id: "smoke" },
      paths: [REFUSED],
    });
    expect(campaigns()?.get("smoke")?.tests).toEqual([REFUSED]);
    expect(toast()?.text()).toContain("« Refusé » rejoint la campagne « Smoke ».");
    await click(app, ".toast button", "Annuler");
    expect(campaigns()?.get("smoke")?.tests).toEqual([]);
  });

  it("au clavier : Maj+F10, → ouvre le sous-menu sur la première campagne qui l'accepte", async () => {
    await open();
    const item = row("Refusé").get('[role="treeitem"]');
    (item.element as HTMLElement).focus();
    await item.trigger("keydown", { key: "F10", shiftKey: true });
    await flushPromises();
    const key = async (name: string) => {
      document.activeElement?.dispatchEvent(
        new KeyboardEvent("keydown", { key: name, bubbles: true }),
      );
      await flushPromises();
    };
    for (let i = 0; i < 9; i += 1) await key("ArrowDown");
    expect(document.activeElement?.textContent).toContain(TO_CAMPAIGN);
    await key("ArrowRight");
    expect(document.activeElement?.textContent).toContain("Smoke");
    // Dans quel groupe l'on se trouve se dit avec l'entrée.
    const group = document.activeElement?.getAttribute("aria-describedby") ?? "";
    expect(document.getElementById(group)?.textContent.trim()).toBe("Campagnes");
    await key("ArrowDown");
    await key("Enter");
    expect(store().plans.get("smoke")?.tests).toEqual([CREATE, SCHEDULE, REFUSED]);
    expect(toast()?.text()).toContain("« Refusé » rejoint le plan de test « Smoke ».");
  });

  it("les campagnes d'une version livrée n'y sont pas", async () => {
    await open((c) => {
      const v3 = c.recette.products[BOUTIQUE_TESTS]?.[0]?.versions.find(
        (v) => v.id === "boutique-v3",
      );
      if (v3) v3.state = "delivered";
    });
    await openMenu("Refusé");
    await select(TO_CAMPAIGN);
    expect(submenu()[0]).toBe("# Plans de test");
  });

  it("un dossier est suivi ; un dossier sans test ne propose rien", async () => {
    await open((c) => c.workbench.folders.add("archives"));
    await openMenu("cas-erreurs");
    await select(TO_CAMPAIGN, "Smoke");
    expect(campaigns()?.get("smoke")?.folders).toEqual(["paiements/cas-erreurs"]);

    await openMenu("archives");
    const entry = app
      .findAll('.menu__popover > .menu__list > [role="menuitem"]')
      .find((i) => i.text().includes(TO_CAMPAIGN));
    expect(entry?.attributes("aria-disabled")).toBe("true");
    expect(entry?.get(".menu__note").text()).toBe("aucun test");
  });

  it("sous « ⋯ » de la page d'un test et de celle d'un dossier", async () => {
    await open();
    const pageMenu = async () => {
      await app.get(".page-bar__more").trigger("click");
      await flushPromises();
      await click(app, '.page-bar [role="menuitem"]', TO_CAMPAIGN);
    };
    await click(app, '[role="treeitem"]', "Refusé");
    await pageMenu();
    expect(submenu()).toContain("Smoke · Boutique v3");
    await click(app, '.menu__list--sub > [role="menuitem"]', "Smoke");
    expect(campaigns()?.get("smoke")?.tests).toEqual([REFUSED]);

    await click(app, '[role="treeitem"]', "cas-erreurs");
    await pageMenu();
    // Le dossier apporte aussi les tests qui y arriveront : il reste à ajouter.
    await click(app, '.menu__list--sub > [role="menuitem"]', "Smoke");
    expect(campaigns()?.get("smoke")).toMatchObject({
      folders: ["paiements/cas-erreurs"],
      tests: [],
    });
  });

  it("une sélection de tests s'ajoute d'un coup, puis se vide", async () => {
    await open();
    const pick = (name: string) =>
      row(name).get('[role="treeitem"]').trigger("click", { ctrlKey: true });
    const button = () => app.find('.selection [aria-haspopup="menu"]');
    await pick("Refusé");
    await pick("Isolation");
    expect(button().text()).toBe(`${TO_CAMPAIGN} ▾`);
    await button().trigger("click");
    await flushPromises();
    // « Complète » les joue déjà : à peine le menu ouvert, elle se grise et laisse le focus.
    expect(document.activeElement?.querySelector(".menu__label")?.textContent).toBe("Smoke");
    await click(app, '.selection [role="menuitem"]', "Smoke");
    expect(campaigns()?.get("smoke")?.tests).toEqual([REFUSED, "clients/Isolation"]);
    expect(toast()?.text()).toContain("2 éléments rejoignent la campagne « Smoke ».");
    expect(app.find(".selection").exists()).toBe(false);

    // Une requête ne se joue pas dans une campagne : l'action s'en va.
    await pick("Refusé");
    expect(button().exists()).toBe(true);
    await pick("Étape 1");
    expect(app.get(".selection__count").text()).toBe("2 sélectionnés");
    expect(button().exists()).toBe(false);
  });

  it("un projet sans recette ne montre ni l'un ni l'autre", async () => {
    ({ app, core } = await openProject());
    await flushPromises();
    await openMenu("Clients");
    const shown = labels(".menu__popover > .menu__list");
    expect(shown).toContain("Créer un template…");
    expect(shown).not.toContain(TO_CAMPAIGN);
    expect(shown).not.toContain("Couvrir une exigence…");
    expect(callsOf("recette_drop_refusals")).toEqual([]);
  });
});

describe("« Nouvelle campagne… » d'un test, d'un dossier ou d'une sélection (GP8)", () => {
  const line = () =>
    window_()?.querySelector(".tests__line > span")?.textContent.replace(/\s+/g, " ").trim();
  const created = () => callsOf("recette_campaign_create").at(-1)?.args.draft;

  it("d'un test : il est déjà choisi, et donne son nom ; un clic la lance", async () => {
    await open();
    await openMenu("Refusé");
    await select(TO_CAMPAIGN, "Nouvelle campagne…");
    expect(window_()?.querySelector("h2")?.textContent).toBe("Nouvelle campagne");
    expect(line()).toBe("Refusé · 1 test");
    await press(`▶ Lancer sur ${RECETTE}`);
    expect(created()).toMatchObject({ source: { kind: "tests", paths: [REFUSED] } });
    expect(campaigns()?.get("refuse")).toMatchObject({ name: "Refusé", tests: [REFUSED] });
  });

  it("d'un dossier : suivi, jusqu'à ce qu'une case soit touchée", async () => {
    await open();
    await openMenu("cas-erreurs");
    await select(TO_CAMPAIGN, "Nouvelle campagne…");
    expect(line()).toBe("Dossier « cas-erreurs » · 1 test");
    await press("Choisir…");
    const checked = () =>
      [...(window_()?.querySelectorAll<HTMLInputElement>(".checks input:checked") ?? [])].map(
        (input) => input.closest("label")?.textContent.trim(),
      );
    const all = checked();
    expect(all).toContain("Refusé");
    const last = () => callsOf("recette_campaign_proposal").at(-1)?.args.draft;
    expect(last()).toMatchObject({ source: { kind: "tests", paths: ["paiements/cas-erreurs"] } });

    const boxes = [...(window_()?.querySelectorAll<HTMLElement>(".checks__test") ?? [])];
    boxes.find((box) => box.textContent.trim() === "Créer une commande")?.click();
    await flushPromises();
    expect(checked()).toHaveLength(all.length + 1);
    // Chacun est alors choisi pour lui-même, dans l'ordre du référentiel.
    const { source } = last() as { source: { paths: string[] } };
    expect(source.paths[0]).toBe(CREATE);
    expect(source.paths).toContain(REFUSED);
    expect(source.paths).not.toContain("paiements/cas-erreurs");
  });

  it("d'une sélection : « Sélection », que l'on peut laisser", async () => {
    await open();
    for (const name of ["Refusé", "Isolation"])
      await row(name).get('[role="treeitem"]').trigger("click", { ctrlKey: true });
    await app.get('.selection [aria-haspopup="menu"]').trigger("click");
    await flushPromises();
    await click(app, '.selection [role="menuitem"]', "Nouvelle campagne…");
    expect(line()).toBe("Sélection · 2 tests");
    await press("Annuler");
    expect(window_()).toBeNull();
    expect(campaigns()?.size).toBe(2);
  });
});

describe("« Couvrir une exigence… » (GP8)", () => {
  const search = () => app.find<HTMLInputElement>(".covers input[role='combobox']");

  it("ouvre la page du test, le curseur dans « Couvre »", async () => {
    await open((c) => c.recette.testVersions.set(REFUSED, "boutique-v3"));
    await openMenu("Refusé");
    await select("Couvrir une exigence…");
    expect(app.get<HTMLInputElement>(".test .page-bar__title input").element.value).toBe("Refusé");
    expect(document.activeElement).toBe(search().element);
    await search().setValue("EX-PAI-015");
    await search().trigger("keydown", { key: "Enter" });
    await flushPromises();
    expect(links(REFUSED)).toEqual(["exig:EX-PAI-012#C2", "exig:EX-PAI-008", "exig:EX-PAI-015"]);
    // Rendue une fois : rouvrir le test ne relance pas la recherche.
    await click(app, '[role="treeitem"]', "Isolation");
    await click(app, '[role="treeitem"]', "Refusé");
    expect(search().exists()).toBe(false);
  });

  it("le test déjà ouvert : la recherche s'y ouvre", async () => {
    await open();
    await click(app, '[role="treeitem"]', "Refusé");
    expect(search().exists()).toBe(false);
    await openMenu("Refusé");
    await select("Couvrir une exigence…");
    expect(document.activeElement).toBe(search().element);
  });

  it("un critère de plus d'une exigence déjà couverte : le premier reste", async () => {
    await open((c) => c.recette.testVersions.set(REFUSED, "boutique-v3"));
    await openMenu("Refusé");
    await select("Couvrir une exigence…");
    await search().setValue("EX-PAI-012");
    const proposed = app
      .findAll(".covers__option--criterion")
      .map((o) => o.get(".covers__mono").text());
    expect(proposed).toEqual(["C1", "C3", "C4"]);
    await search().trigger("keydown", { key: "ArrowDown" });
    await search().trigger("keydown", { key: "Enter" });
    await flushPromises();
    expect(links(REFUSED)).toEqual(["exig:EX-PAI-012#C2", "exig:EX-PAI-008", "exig:EX-PAI-012#C1"]);
    expect(app.get(".covers").text()).toMatch(/EX-PAI-012 · C[12], C[12]/);
  });
});
