/**
 * Glisser partout, la recette (docs/plan-glisser-partout.md, GP3 et GP4 ; 6.2-c bis, 6.3-e bis) : des
 * tests déposés sur une exigence ou un critère, des tests et des dossiers sur une campagne ou un plan,
 * sur le faux cœur. Ce qui refuse est calculé et testé côté Rust (`core/src/recette/drop_tests.rs`).
 */
import { clearMocks } from "@tauri-apps/api/mocks";
import { type DOMWrapper, flushPromises } from "@vue/test-utils";
import { afterEach, describe, expect, it } from "vitest";

import { followPlan } from "@/lib/campaigns";
import { useCampaignsStore } from "@/stores/campaigns";
import { useSelectionStore } from "@/stores/selection";
import type { TestPlanDraft } from "@/types/ipc";

import type { FakeCore } from "../fakeCore";
import { AUTH_SSO, BOUTIQUE_TESTS } from "../fixtures";
import type { AppWrapper } from "../mountApp";
import { drag, dragData } from "../workbench/helpers";
import { click, openCampaign, openRecette } from "./campaignApp";

const REFUSED = "paiements/cas-erreurs/Refusé";
const CREATE = "commandes/Créer une commande";
const SCHEDULE = "paiements/Échéancier";

let app: AppWrapper;
let core: FakeCore;

afterEach(() => {
  app.unmount();
  clearMocks();
  document.body.innerHTML = "";
});

/** Ouvre le projet, ses dossiers de tests et d'exigences dépliés. */
async function open(setup?: (core: FakeCore) => void): Promise<void> {
  ({ app, core } = await openRecette(true, setup));
  for (const name of ["commandes", "paiements", "cas-erreurs"]) {
    if (line(name).get('[role="treeitem"]').attributes("aria-expanded") === "true") continue;
    await line(name).get(".row__chevron").trigger("click");
    await flushPromises();
  }
  const folded = '.reqs__chevron[aria-expanded="false"]';
  while (app.find(folded).exists()) await click(app, folded, "");
}

/** Ligne `name` du référentiel de tests. */
function line(name: string): DOMWrapper<Element> {
  const found = app
    .findAll(".tree .row")
    .find((row) => row.get('[role="treeitem"]').text().includes(name));
  if (!found) throw new Error(`ligne introuvable : ${name}`);
  return found;
}

/** Saisit une ligne du référentiel de tests : la donnée du glissé. */
async function grab(name: string) {
  const data = dragData();
  await drag(line(name).get('[role="treeitem"]').element, "dragstart", data);
  return data;
}

type Data = Awaited<ReturnType<typeof grab>>;

/** Passe sur `target`, puis s'y arrête : le cœur a eu le temps de dire ce qui refuse. */
async function hover(target: Element | undefined, data: Data): Promise<boolean> {
  await drag(target, "dragover", data);
  return drag(target, "dragover", data);
}

/** Dépose sur `target` ce qui est glissé. */
async function drop(target: Element | undefined, data: Data): Promise<void> {
  expect(await hover(target, data)).toBe(true);
  expect(data.dropEffect).toBe("copy");
  await drag(target, "drop", data);
}

function withText(selector: string, text: string): Element | undefined {
  return app.findAll(selector).find((element) => element.text().includes(text))?.element;
}

const requirement = (id: string) => withText(".reqs__row--requirement", id);
const campaign = (name: string) => withText(".camps__row--campaign", name);
const criterion = (id: string) => withText(".req__criterion", id);

const links = (test: string) => core.requirements.links[BOUTIQUE_TESTS]?.get(test);
const callsOf = (cmd: string) => core.calls.filter((call) => call.cmd === cmd);
const toast = () => app.findAll(".toast").at(-1);
const undo = () => click(app, ".toast button", "Annuler");
const store = () => {
  const found = core.campaigns.projects[BOUTIQUE_TESTS];
  if (!found) throw new Error("campagnes introuvables");
  return found;
};
const smoke = () => store().validations.get("boutique-v3")?.campaigns.get("smoke");

/** Montre une exigence dans son onglet. */
async function openSheet(id: string): Promise<void> {
  await click(app, ".reqs__row--requirement", id);
}

describe("un test déposé sur une exigence (GP3)", () => {
  it("sur sa ligne de la barre latérale : il la couvre, « Annuler » retire ce seul lien", async () => {
    await open();
    const data = await grab("Refusé");
    await drop(requirement("EX-PAI-015"), data);
    expect(links(REFUSED)).toEqual(["exig:EX-PAI-012#C2", "exig:EX-PAI-008", "exig:EX-PAI-015"]);
    expect(toast()?.text()).toContain("« Refusé » couvre EX-PAI-015.");
    await undo();
    expect(links(REFUSED)).toEqual(["exig:EX-PAI-012#C2", "exig:EX-PAI-008"]);
  });

  it("sa ligne est entourée tant qu'on la survole", async () => {
    await open();
    const data = await grab("Refusé");
    await hover(requirement("EX-PAI-015"), data);
    expect(app.get(".reqs__row--drop").text()).toContain("EX-PAI-015");
    await hover(requirement("EX-SEC-011"), data);
    expect(app.findAll(".reqs__row--drop").map((row) => row.text())).toEqual([
      expect.stringContaining("EX-SEC-011") as string,
    ]);
    await drag(line("Refusé").element, "dragend", data);
  });

  it("sur sa ligne de la page « Exigences »", async () => {
    await open();
    await click(app, ".reqs__row--all", "Toutes les exigences");
    const data = await grab("Échéancier");
    await drop(app.get('.reqlist [data-item="EX-PAI-015"]').element, data);
    expect(links(SCHEDULE)).toEqual(["exig:EX-PAI-012#C3", "exig:EX-PAI-015"]);
  });

  it("sur un critère : il ne couvre que lui, et la phrase le dit (6.2-c bis)", async () => {
    await open();
    await openSheet("EX-PAI-012");
    const data = await grab("Refusé");
    await hover(criterion("C4"), data);
    expect(app.get(".req__criterion--drop").text()).toContain("Déposez pour couvrir C4");
    expect(app.find(".drop-frame").exists()).toBe(false);
    await drop(criterion("C4"), data);
    expect(links(REFUSED)).toContain("exig:EX-PAI-012#C4");
    expect(toast()?.text()).toContain("« Refusé » couvre EX-PAI-012 · C4.");
    // Sa fiche suit aussitôt.
    expect(criterion("C4")?.textContent).toContain("1 test");
    await undo();
    expect(criterion("C4")?.textContent).toContain("Aucun test");
  });

  it("ailleurs sur la fiche : l'exigence entière", async () => {
    await open();
    await openSheet("EX-PAI-012");
    const data = await grab("Créer une commande");
    await hover(app.get(".page.req .page-bar").element, data);
    expect(app.get(".drop-frame__text").text()).toBe("Déposez pour couvrir EX-PAI-012");
    expect(app.get(".drop-frame__detail").text()).toBe(
      "Ou sur un critère, pour ne couvrir que lui",
    );
    await drop(app.get(".page.req .page-bar").element, data);
    expect(app.find(".drop-frame").exists()).toBe(false);
    expect(links(CREATE)).toEqual(["exig:EX-PAI-010", "exig:EX-SEC-003", "exig:EX-PAI-012"]);
  });

  it("plusieurs tests d'un coup ; ceux qui la couvrent déjà n'y gagnent rien", async () => {
    await open();
    const selection = useSelectionStore();
    for (const path of [REFUSED, SCHEDULE, CREATE]) selection.toggle(BOUTIQUE_TESTS, path);
    await flushPromises();
    await openSheet("EX-PAI-012");
    const data = await grab("Refusé");
    await drop(criterion("C2"), data);
    expect(links(SCHEDULE)).toEqual(["exig:EX-PAI-012#C3", "exig:EX-PAI-012#C2"]);
    expect(links(CREATE)).toContain("exig:EX-PAI-012#C2");
    expect(links(REFUSED)).toEqual(["exig:EX-PAI-012#C2", "exig:EX-PAI-008"]);
    expect(toast()?.text()).toContain("2 tests couvrent EX-PAI-012 · C2.");
  });
});

describe("ce qui ne changerait rien se refuse au survol (R2)", () => {
  it("un lien qui existe déjà : le critère, la fiche et la ligne", async () => {
    await open();
    await openSheet("EX-PAI-012");
    const data = await grab("Refusé");
    expect(await hover(criterion("C2"), data)).toBe(false);
    expect(await hover(app.get(".page.req .page-bar").element, data)).toBe(false);
    expect(await hover(requirement("EX-PAI-012"), data)).toBe(false);
    expect(app.find(".drop-frame").exists()).toBe(false);
    // Un critère qu'il ne couvre pas encore l'accepte.
    expect(await hover(criterion("C1"), data)).toBe(true);
    // Le cœur ne l'a dit qu'une fois.
    expect(callsOf("recette_drop_refusals")).toHaveLength(1);
  });

  it("une exigence qui a pris fin", async () => {
    await open();
    await openSheet("EX-PAI-008");
    const data = await grab("Créer une commande");
    expect(await hover(requirement("EX-PAI-008"), data)).toBe(false);
    expect(await hover(criterion("C1"), data)).toBe(false);
  });

  it("un dossier : seul un test couvre une exigence", async () => {
    await open();
    const data = await grab("cas-erreurs");
    expect(await hover(requirement("EX-PAI-015"), data)).toBe(false);
    expect(await hover(campaign("Smoke"), data)).toBe(true);
  });

  it("ce qui n'est ni un test, ni un dossier", async () => {
    await open();
    await openSheet("EX-PAI-012");
    const text = dragData();
    text.setData("text/plain", "Refusé");
    expect(await hover(criterion("C4"), text)).toBe(false);
    expect(await hover(campaign("Smoke"), text)).toBe(false);
  });

  it("sans réponse du cœur, rien n'est refusé au survol : le dépôt dit pourquoi", async () => {
    await open();
    core.failNext("recette_drop_refusals", { kind: "io", message: "Lecture impossible." });
    const data = await grab("Refusé");
    await drop(requirement("EX-PAI-012"), data);
    expect(toast()?.text()).toContain("« Refusé » est déjà lié à EX-PAI-012.");
    expect(links(REFUSED)).toEqual(["exig:EX-PAI-012#C2", "exig:EX-PAI-008"]);
  });
});

describe("un glissé venu d'une autre fenêtre se vérifie au dépôt (R2)", () => {
  /** Ce que donne un test saisi ailleurs : son contenu ne se lit pas au survol. */
  function fromElsewhere(projectId: string, path: string): Data {
    const data = dragData();
    const name = path.split("/").at(-1);
    data.setData(
      "application/x-arnod-folder",
      JSON.stringify({ projectId, path, name, template: false }),
    );
    return data;
  }

  it("du même projet : il couvre l'exigence", async () => {
    await open();
    await drop(requirement("EX-PAI-015"), fromElsewhere(BOUTIQUE_TESTS, REFUSED));
    expect(links(REFUSED)).toContain("exig:EX-PAI-015");
  });

  it("d'un autre projet : refusé, et la notification dit pourquoi", async () => {
    await open();
    await drop(requirement("EX-PAI-015"), fromElsewhere(AUTH_SSO, "Jetons/Obtenir"));
    expect(toast()?.text()).toContain("La recette d'un projet ne prend que ses propres tests.");
    expect(callsOf("recette_requirement_cover")).toHaveLength(0);
  });
});

describe("un test ou un dossier déposé sur une campagne (GP4)", () => {
  it("sur sa ligne de la barre latérale : la prochaine exécution le joue ; « Annuler » l'en retire", async () => {
    await open();
    const data = await grab("Refusé");
    await drop(campaign("Smoke"), data);
    expect(smoke()?.tests).toEqual([REFUSED]);
    expect(toast()?.text()).toContain("« Refusé » rejoint la campagne « Smoke ».");
    await undo();
    expect(smoke()?.tests).toEqual([]);
  });

  it("n'importe où sur sa page : un cadre le dit, la liste le montre aussitôt (6.3-e bis)", async () => {
    await open();
    await openCampaign(app, "Smoke");
    const names = () => app.findAll(".tests__name").map((name) => name.text());
    expect(names()).not.toContain("Refusé");
    const data = await grab("Refusé");
    await hover(app.get(".page.camp").element, data);
    expect(app.get(".drop-frame__text").text()).toBe(
      "Déposez pour ajouter à la campagne « Smoke »",
    );
    expect(app.get(".drop-frame__detail").text()).toBe("Joué à la prochaine exécution");
    await drop(app.get(".page.camp").element, data);
    expect(names()).toContain("Refusé");
  });

  it("un dossier entier : ses tests, même à venir, sont joués", async () => {
    await open();
    const data = await grab("cas-erreurs");
    await drop(campaign("Smoke"), data);
    expect(smoke()?.folders).toEqual(["paiements/cas-erreurs"]);
    expect(toast()?.text()).toContain("« cas-erreurs » rejoint la campagne « Smoke ».");
  });

  it("une campagne qui le joue déjà, ou clôturée, le refuse au survol", async () => {
    await open((c) => {
      const closed = c.campaigns.projects[BOUTIQUE_TESTS]?.validations
        .get("boutique-v3")
        ?.campaigns.get("smoke");
      if (closed) closed.closed = true;
    });
    const data = await grab("Refusé");
    // « Complète » joue tout le référentiel.
    expect(await hover(campaign("Complète"), data)).toBe(false);
    expect(await hover(campaign("Smoke"), data)).toBe(false);
  });
});

describe("un test ou un dossier déposé sur un plan de test (GP4)", () => {
  const plan = () => withText(".camps__row--plan", "Smoke");
  const saved = () => store().plans.get("smoke");

  it("sur sa ligne de la barre latérale", async () => {
    await open();
    const data = await grab("Refusé");
    await drop(plan(), data);
    expect(saved()?.tests).toEqual([CREATE, SCHEDULE, REFUSED]);
    expect(toast()?.text()).toContain("« Refusé » rejoint le plan de test « Smoke ».");
    await undo();
    expect(saved()?.tests).toEqual([CREATE, SCHEDULE]);
  });

  it("sur sa page, qui garde ce que l'on n'a pas encore enregistré", async () => {
    await open();
    await app.get('.camps__row--plan[aria-label^="Plan de test Smoke"]').trigger("click");
    await flushPromises();
    await app.get<HTMLTextAreaElement>(".plan__description").setValue("À chaque livraison.");
    const data = await grab("Refusé");
    await hover(app.get(".page.plan").element, data);
    expect(app.get(".drop-frame__text").text()).toBe("Déposez pour ajouter au plan « Smoke »");
    await drop(app.get(".page.plan").element, data);
    expect(saved()?.tests).toContain(REFUSED);
    const box = app
      .findAll(".plan__row label")
      .find((label) => label.text().includes("Refusé"))
      ?.get<HTMLInputElement>("input");
    expect(box?.element.checked).toBe(true);
    expect(app.get<HTMLTextAreaElement>(".plan__description").element.value).toBe(
      "À chaque livraison.",
    );
    // Il reste à enregistrer, sans perdre le test déposé.
    await click(app, ".page.plan .button--primary", "Enregistrer");
    expect(saved()).toMatchObject({
      description: "À chaque livraison.",
      tests: [CREATE, SCHEDULE, REFUSED],
    });
  });

  it("un plan pas encore créé ne reçoit rien", async () => {
    await open();
    await useCampaignsStore().openPlan(BOUTIQUE_TESTS, null);
    await flushPromises();
    const data = await grab("Refusé");
    expect(await hover(app.get(".page.plan").element, data)).toBe(false);
    expect(app.find(".drop-frame").exists()).toBe(false);
  });
});

describe("le plan enregistré change sous un plan en cours de modification", () => {
  const before: TestPlanDraft = {
    name: "Smoke",
    description: "",
    folders: ["paiements"],
    tests: ["a", "b"],
  };

  it("sans modification, il est repris tel quel", () => {
    const after = { ...before, tests: ["a", "b", "c"] };
    expect(followPlan(before, before, after)).toEqual(after);
    expect(followPlan(before, before, after).tests).not.toBe(after.tests);
  });

  it("ce qui a été choisi ou retiré ici reste, ce qui est ajouté ou retiré ailleurs suit", () => {
    const draft = { ...before, name: "Fumée", folders: [], tests: ["a", "d"] };
    const after = { ...before, description: "Chaque jour", tests: ["b", "c"] };
    expect(followPlan(draft, before, after)).toEqual({
      name: "Fumée",
      description: "Chaque jour",
      folders: [],
      tests: ["d", "c"],
    });
  });
});
