/**
 * V6 lot A : catalogue des étapes signé (docs/plan-v6.md, CA1 à CA4, écrans 4.4-a à 4.4-d), sur
 * le faux cœur : les nouveautés annoncées par Ctrl+K, le catalogue vu depuis le projet (filtres, « Ajouter au projet », « Mettre à jour », « Annuler »), la fiche d'une nature,
 * « Vérifier maintenant » et « + Étape ▾ ». L'index, sa signature et l'épinglage sont testés côté
 * Rust (`core/src/steps/index_tests.rs`).
 */
import { clearMocks } from "@tauri-apps/api/mocks";
import { flushPromises } from "@vue/test-utils";
import { afterEach, describe, expect, it } from "vitest";

import {
  engineLabel,
  inFilter,
  originNote,
  projectsLabel,
  trialNote,
  versionLabel,
} from "@/lib/steps";
import type { Flow } from "@/types/ipc";

import type { FakeCore } from "../fakeCore";
import { STEP_CATALOG } from "../fakeSteps";
import { BOUTIQUE_TESTS } from "../fixtures";
import type { AppWrapper } from "../mountApp";
import { click, openProject } from "../workbench/helpers";

let app: AppWrapper | undefined;

function page(): AppWrapper {
  if (!app) throw new Error("application non montée");
  return app;
}

afterEach(() => {
  app?.unmount();
  app = undefined;
  clearMocks();
  document.body.innerHTML = "";
});

async function open(setup?: (core: FakeCore) => void): Promise<FakeCore> {
  let core: FakeCore;
  ({ app, core } = await openProject(setup));
  await flushPromises();
  return core;
}

/** Ctrl+K, « > cata » : la commande « Catalogue des étapes », avec ses nouveautés (4.4-a). */
async function findCatalog(): Promise<string> {
  window.dispatchEvent(new KeyboardEvent("keydown", { code: "KeyK", key: "k", ctrlKey: true }));
  await flushPromises();
  await page().get(".palette__input").setValue("> cata");
  await flushPromises();
  const found = page().findAll('.palette__hit[role="option"]');
  expect(found).toHaveLength(1);
  return found[0]?.text() ?? "";
}

async function openCatalog(): Promise<void> {
  await findCatalog();
  await click(page(), '.palette__hit[role="option"]', "Catalogue des étapes");
  await flushPromises();
}

/** « Toutes 9 », « Dans le projet 3 »… */
function filters(): string[] {
  return page()
    .findAll(".catalog .segments__item")
    .map((option) => option.text().replace(/\s+/g, " "));
}

function row(name: string) {
  const found = page()
    .findAll(".catalog__table tbody tr")
    .find((r) => r.get(".catalog__name").text().startsWith(name));
  if (!found) throw new Error(`ligne « ${name} » introuvable`);
  return found;
}

describe("catalogue des étapes : affichage (pur)", () => {
  const kafka = STEP_CATALOG.natures.find((n) => n.id === "kafka");
  const ui = STEP_CATALOG.natures.find((n) => n.id === "ui");
  if (!kafka || !ui) throw new Error("index incomplet");

  it("une mise à jour s'écrit « épinglée → catalogue »", () => {
    expect(versionLabel(kafka)).toBe("1.0.2");
    expect(versionLabel({ ...kafka, pinned: "1.0.0", update: true })).toBe("1.0.0 → 1.0.2");
    expect(versionLabel({ ...kafka, pinned: "1.0.2" })).toBe("1.0.2");
  });

  it("les onglets filtrent, le moteur et l'usage se nomment", () => {
    expect(inFilter(kafka, "new")).toBe(true);
    expect(inFilter(kafka, "project")).toBe(false);
    expect(engineLabel(kafka.engine)).toBe("WASM");
    expect(engineLabel(ui.engine)).toBe("navigateur");
    expect(projectsLabel(2400)).toBe("2 400 projets");
    expect(projectsLabel(1)).toBe("1 projet");
  });

  it("l'aide d'un essai dit d'où vient la nature et ce que l'essai laisse derrière lui", () => {
    expect(originNote(kafka)).toBe(
      `Kafka vient du catalogue des étapes (${kafka.publisher}, 1.0.2, moteur WASM isolé).`,
    );
    const kept = "L'essai n'est pas gardé : ajoutez la nature à un projet pour en faire une étape.";
    expect(trialNote(kafka, {})).toBe(kept);
    const batch = STEP_CATALOG.natures.find((n) => n.id === "batch");
    if (!batch) throw new Error("index incomplet");
    // Un serveur SSH : sa clé est retenue, l'essai laisse donc une trace.
    expect(trialNote(batch, { where: "Ce poste" })).toBe(kept);
    expect(trialNote(batch, { where: "Un serveur SSH" })).toBe(
      `La clé du serveur est vérifiée, et retenue à la première connexion. ${kept}`,
    );
    const builtIn = { ...ui, origin: "builtin" as const };
    expect(originNote(builtIn)).toContain("est intégrée à Arnod (moteur ui, version");
    expect(trialNote(builtIn, {})).toBeNull();
  });
});

describe("nouveautés et catalogue vu depuis le projet (4.4-a, 4.4-c)", () => {
  it("Ctrl+K annonce les nouveautés, ouvre le catalogue et ne les annonce plus", async () => {
    const core = await open();
    // Rien d'autre ne les annonce : la barre d'état n'a rien à dire (plan-meme-barre, MB7, MB11).
    expect(page().find(".statusbar").exists()).toBe(false);
    expect(await findCatalog()).toContain("3 nouveautés");
    await click(page(), '.palette__hit[role="option"]', "Catalogue des étapes");
    await flushPromises();
    expect(page().get("main h1").text()).toBe("Catalogue des étapes");
    expect(page().get(".page-bar__crumb").text()).toBe("boutique-tests");
    expect(filters()).toEqual(["Toutes 9", "Dans le projet 3", "Mises à jour 0", "Nouvelles 3"]);
    expect(core.calls.some((c) => c.cmd === "steps_seen")).toBe(true);
    expect(await findCatalog()).not.toContain("nouveauté");
    await page().get(".palette__input").trigger("keydown", { key: "Escape" });
    expect(row("Kafka").text()).toContain("Nouveau");
    expect(row("REST").text()).toContain("✓ Dans le projet");
    expect(row("SOAP").text()).toContain("✓ Dans le projet");
  });

  it("« Ajouter au projet » épingle la version ; « Annuler » la retire (CA2)", async () => {
    const core = await open();
    await openCatalog();
    await click(page(), ".catalog__table button", "Ajouter au projet");
    expect(core.calls.find((c) => c.cmd === "steps_pin")?.args).toMatchObject({
      project: BOUTIQUE_TESTS,
      nature: "ui",
      version: "0.9.0",
    });
    expect(row("IHM").text()).toContain("✓ Dans le projet");
    expect(filters()[1]).toBe("Dans le projet 4");
    await click(page(), ".toast button", "Annuler");
    expect(core.steps.pins[BOUTIQUE_TESTS]).toEqual({});
    expect(row("IHM").text()).toContain("Ajouter au projet");
  });

  it("une version épinglée plus ancienne se met à jour (R4)", async () => {
    const core = await open((c) => {
      c.steps.pins[BOUTIQUE_TESTS] = { batch: "0.9.0" };
    });
    await openCatalog();
    expect(filters()[2]).toBe("Mises à jour 1");
    await page().get('.catalog input[value="updates"]').setValue(true);
    const lines = page().findAll(".catalog__table tbody tr");
    expect(lines).toHaveLength(1);
    expect(lines[0]?.text()).toContain("0.9.0 → 1.0.0");
    await click(page(), ".catalog__table button", "Mettre à jour");
    expect(core.steps.pins[BOUTIQUE_TESTS]).toEqual({ batch: "1.0.0" });
  });

  it("le filtre est un choix court, natif : les flèches y passent d'une valeur à l'autre", async () => {
    await open();
    await openCatalog();
    const group = page().get('.catalog [role="radiogroup"]');
    expect(group.attributes("aria-label")).toBe("Natures affichées");
    await group.get('input[value="new"]').setValue(true);
    expect(page().findAll(".catalog__table tbody tr")).toHaveLength(3);
  });

  it("le projet d'où l'on vient, dans la barre, y ramène", async () => {
    await open();
    await openCatalog();
    await page().get(".catalog .page-bar__crumb").trigger("click");
    await flushPromises();
    expect(page().find(".catalog").exists()).toBe(false);
    expect(page().find(".home").exists()).toBe(true);
  });

  it("« Vérifier maintenant » dit ce qu'il en est (CA3)", async () => {
    const core = await open();
    await openCatalog();
    await click(page(), ".catalog button", "Vérifier maintenant");
    expect(core.calls.some((c) => c.cmd === "steps_check")).toBe(true);
    expect(page().get(".toast").text()).toContain("pas configurée");
  });
});

describe("fiche d'une nature (4.4-d)", () => {
  it("dit ce qu'elle demande, son formulaire et le projet une fois ajoutée", async () => {
    await open();
    await openCatalog();
    // Rien n'est choisi d'avance : la liste a toute la largeur, et aucun bouton n'est plein.
    expect(page().find(".detail").exists()).toBe(false);
    expect(page().findAll(".catalog .button--primary")).toHaveLength(0);
    expect(page().findAll(".catalog__table thead th")).toHaveLength(6);
    await row("Kafka").get(".catalog__name").trigger("click");
    await flushPromises();
    const detail = page().get(".detail");
    expect(detail.get("h2").text()).toBe("Kafka · Publier ou lire un message");
    expect(detail.text()).toContain(
      "1.0.2 · communauté · relue par l'équipe Arnod · 2 400 projets",
    );
    expect(detail.findAll(".detail__section").map((h) => h.text())).toEqual([
      "Ce qu'elle demande",
      "Formulaire de l'étape",
      "Ce qu'Arnod reconnaît",
      "Une fois ajoutée au projet boutique-tests",
    ]);
    expect(detail.text()).toContain("le broker de l'environnement (kafkaBrokers)");
    expect(detail.text()).toContain("Kafka · ajoutée");
    expect(detail.text()).toContain("github.com/arnod-steps/kafka");
    // Un seul bouton plein dans la vue.
    expect(page().findAll(".catalog .button--primary")).toHaveLength(1);
    await click(page(), ".detail button", "Ajouter au projet");
    expect(page().get(".detail").text()).toContain("Retirer du projet");
    // La même ligne referme la fiche.
    expect(row("Kafka").get(".catalog__name").attributes("aria-expanded")).toBe("true");
    await row("Kafka").get(".catalog__name").trigger("click");
    expect(page().find(".detail").exists()).toBe(false);
  });
});

describe("choix d'une nature d'étape et catalogue (4.4-b, CA4)", () => {
  const FLOW: Flow = {
    onFailure: "stop",
    steps: [{ id: "r:creer.yml", name: "", kind: "request", file: "creer.yml" }],
  };

  it("annonce les nouveautés et ajoute au projet une nature du catalogue", async () => {
    const core = await open((c) => {
      c.workbench.flows.set("Clients", structuredClone(FLOW));
      c.steps.pins[BOUTIQUE_TESTS] = { ui: "0.9.0" };
      // Un moteur pas encore livré (toutes les natures le sont depuis le lot G).
      c.steps.notReady = ["sftp"];
    });
    await click(page(), '[role="treeitem"]', "Clients");
    await click(page(), ".split__other");
    const picker = page().get(".picker");
    expect(picker.get(".picker__banner").text()).toContain("3 nouvelles natures");
    const groups = picker.findAll(".picker__group").map((g) => g.text());
    expect(groups).toContain("Dans le projet · catalogue");
    expect(groups).toContain("À ajouter depuis le catalogue");
    const ihm = picker.findAll(".picker__option").find((o) => o.text().includes("IHM"));
    expect(ihm?.text()).not.toContain("à venir");
    const sftp = picker.findAll(".picker__option").find((o) => o.text().includes("SFTP"));
    expect(sftp?.text()).toContain("à venir");
    const input = page().get(".picker__input");
    await input.setValue("kafka");
    await input.trigger("keydown", { key: "Enter" });
    await flushPromises();
    expect(core.steps.pins[BOUTIQUE_TESTS]).toEqual({ ui: "0.9.0", kafka: "1.0.2" });
    expect(page().get(".toast").text()).toContain("Kafka 1.0.2 ajoutée au projet.");
    expect(core.calls.some((c) => c.cmd === "flow_add_step")).toBe(false);
  });
});
