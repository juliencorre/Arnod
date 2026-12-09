/**
 * V6 lot A : catalogue des étapes signé (docs/plan-v6.md, CA1 à CA4, écrans 4.4-a à 4.4-d), sur
 * le faux cœur : « Catalogue · N nouveautés » dans la barre d'état, le catalogue vu depuis le
 * projet (onglets, « Ajouter au projet », « Mettre à jour », « Annuler »), la fiche d'une nature,
 * « Vérifier maintenant » et « + Étape ▾ ». L'index, sa signature et l'épinglage sont testés côté
 * Rust (`core/src/steps/index_tests.rs`).
 */
import { clearMocks } from "@tauri-apps/api/mocks";
import { flushPromises } from "@vue/test-utils";
import { afterEach, describe, expect, it } from "vitest";

import { engineLabel, inFilter, projectsLabel, versionLabel } from "@/lib/steps";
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

async function openCatalog(): Promise<void> {
  await click(page(), ".statusbar button", "Catalogue ·");
  await flushPromises();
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
});

describe("nouveautés et catalogue vu depuis le projet (4.4-a, 4.4-c)", () => {
  it("la barre d'état annonce les nouveautés, ouvre le catalogue et ne les annonce plus", async () => {
    const core = await open();
    expect(page().get(".statusbar").text()).toContain("Catalogue · 3 nouveautés");
    await openCatalog();
    expect(page().get("main h1").text()).toBe("Catalogue des étapes");
    expect(
      page()
        .findAll('.catalog [role="tab"]')
        .map((t) => t.text()),
    ).toEqual(["Toutes 9", "Dans le projet 3", "Mises à jour 0", "Nouvelles 3"]);
    expect(core.calls.some((c) => c.cmd === "steps_seen")).toBe(true);
    const bar = page().find(".statusbar");
    expect(bar.exists() ? bar.text() : "").not.toContain("Catalogue ·");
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
    expect(page().find('[role="tab"]').exists()).toBe(true);
    expect(page().findAll('.catalog [role="tab"]')[1]?.text()).toBe("Dans le projet 4");
    await click(page(), ".toast button", "Annuler");
    expect(core.steps.pins[BOUTIQUE_TESTS]).toEqual({});
    expect(row("IHM").text()).toContain("Ajouter au projet");
  });

  it("une version épinglée plus ancienne se met à jour (R4)", async () => {
    const core = await open((c) => {
      c.steps.pins[BOUTIQUE_TESTS] = { batch: "0.9.0" };
    });
    await openCatalog();
    expect(page().findAll('.catalog [role="tab"]')[2]?.text()).toBe("Mises à jour 1");
    await click(page(), '.catalog [role="tab"]', "Mises à jour");
    const lines = page().findAll(".catalog__table tbody tr");
    expect(lines).toHaveLength(1);
    expect(lines[0]?.text()).toContain("0.9.0 → 1.0.0");
    await click(page(), ".catalog__table button", "Mettre à jour");
    expect(core.steps.pins[BOUTIQUE_TESTS]).toEqual({ batch: "1.0.0" });
  });

  it("les onglets se parcourent au clavier", async () => {
    await open();
    await openCatalog();
    const tabs = page().findAll('.catalog [role="tab"]');
    expect(tabs.map((t) => t.attributes("tabindex"))).toEqual(["0", "-1", "-1", "-1"]);
    await tabs[0]?.trigger("keydown", { key: "End" });
    await flushPromises();
    expect(page().findAll('.catalog [role="tab"]')[3]?.attributes("aria-selected")).toBe("true");
    expect(page().findAll(".catalog__table tbody tr")).toHaveLength(3);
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
  });
});

describe("« + Étape ▾ » et le catalogue (4.4-b, CA4)", () => {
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
    await click(page(), ".test button", "+ Étape ▾");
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
