/**
 * Page d'une campagne en liste et détail (docs/plan-recette-courte.md, RE4 à RE7, RE12 ; 6.3-c à
 * 6.3-c ter, 6.3-f, 4.6-c), sur le faux cœur. L'évolution d'un test et la cause d'un échec sont
 * calculées et testées côté Rust (`core/src/recette/campaigns_tests.rs`).
 */
import { clearMocks } from "@tauri-apps/api/mocks";
import { flushPromises } from "@vue/test-utils";
import { afterEach, describe, expect, it } from "vitest";

import {
  campaignRows,
  executionsHead,
  firstFailing,
  liveCampaign,
  liveCards,
  liveHead,
  overviewCards,
  playedLine,
  stableLine,
  testPane,
} from "@/lib/campaignPage";
import { EVENTS } from "@/lib/ipc";
import { useWindowsStore } from "@/stores/windows";
import type {
  Evolution,
  EvolutionRow,
  ExecutionSummary,
  RunItem,
  RunItemStatus,
  RunTest,
  TestOutcome,
} from "@/types/ipc";

import { boutiqueAnomalies } from "../fakeAnomalies";
import { recordExecution } from "../fakeCampaigns";
import type { FakeCampaign, FakeExecution } from "../fakeCampaignTests";
import type { FakeCore } from "../fakeCore";
import { newRequest, testView } from "../fakeWorkbench";
import { BOUTIQUE_TESTS } from "../fixtures";
import type { AppWrapper } from "../mountApp";
import { choose, click, mainAction, openCampaign, openRecette, RECETTE } from "./campaignApp";

const VERSION = "boutique-v3";
const CREATE = "commandes/Créer une commande";
const REFUSED = "paiements/cas-erreurs/Refusé";
const SCHEDULE = "paiements/Échéancier";

let app: AppWrapper;
let core: FakeCore;

afterEach(() => {
  app.unmount();
  clearMocks();
  document.body.innerHTML = "";
});

/** Ouvre « Complète », jouée trois fois sur Recette fonctionnelle et une fois sur Local. */
async function open(setup?: (core: FakeCore) => void): Promise<void> {
  ({ app, core } = await openRecette(true, setup));
  await openCampaign(app, "Complète");
}

const flat = (text: string): string => text.replace(/\s+/g, " ").trim();
const read = (selector: string): string => flat(app.get(selector).text());
const names = (): string[] => app.findAll(".tests__rows .tests__name").map((n) => n.text());

function row(name: string) {
  const found = app
    .findAll<HTMLButtonElement>(".tests__row")
    .find((r) => r.get(".tests__name").text() === name);
  if (!found) throw new Error(`ligne « ${name} » introuvable`);
  return found;
}

async function show(name: string): Promise<void> {
  await row(name).trigger("click");
  await flushPromises();
}

/** Ligne montrée à droite, et titre du détail. */
const shown = (): string => app.get('.tests__row[aria-current="true"] .tests__name').text();
const title = (): string => app.get(".page__detail h3").text();

/** Un fait du détail, par son libellé. */
function fact(label: string) {
  const found = app.findAll(".why .page__rows > div").find((d) => d.get("dt").text() === label);
  if (!found) throw new Error(`« ${label} » absent du détail`);
  return found.get("dd");
}

async function press(key: string): Promise<void> {
  document.activeElement?.dispatchEvent(
    new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }),
  );
  await flushPromises();
}

const launch = (): Promise<void> => click(app, ".page-bar button", "▶ Lancer sur");
const callsOf = (cmd: string) => core.calls.filter((c) => c.cmd === cmd);

function complete(from: FakeCore): { campaign: FakeCampaign; executions: FakeExecution[] } {
  const validation = from.campaigns.projects[BOUTIQUE_TESTS]?.validations.get(VERSION);
  const campaign = validation?.campaigns.get("complete");
  const executions = validation?.executions.get("complete");
  if (!campaign || !executions) throw new Error("campagne absente");
  return { campaign, executions };
}

async function showEnvironment(name: string): Promise<void> {
  await app.get(`.camp__scope input[value="${name}"]`).setValue(true);
  await flushPromises();
}

/** Lance la campagne ; ses `held` premiers tests sont joués, le suivant est en cours. */
const holding =
  (held: number) =>
  (c: FakeCore): void => {
    c.campaigns.hold = held;
  };

/** Le cœur écrit l'exécution et le dit, puis le run se dit fini : dans cet ordre. */
const running = {
  write: async (): Promise<void> => {
    const run = core.workbench.lastRun;
    if (!run) throw new Error("aucun run");
    for (const test of run.tests) test.status = "passed";
    recordExecution(
      core.campaigns,
      BOUTIQUE_TESTS,
      VERSION,
      "complete",
      RECETTE,
      run.tests.map(({ path }) => ({ path, outcome: "passed" })),
    );
    await core.emit(EVENTS.project, {
      projectId: BOUTIQUE_TESTS,
      scope: "recette",
      path: null,
      origin: "",
      renamed: [],
      removed: [],
    });
    await flushPromises();
  },
  end: async (): Promise<void> => {
    const run = core.workbench.lastRun;
    if (!run) throw new Error("aucun run");
    run.finished = true;
    run.finishedAt = run.startedAt + 1000;
    run.revision += 1;
    const change = { projectId: BOUTIQUE_TESTS, run: structuredClone(run), origin: "" };
    await core.emit(EVENTS.run, change);
    await flushPromises();
  },
};

describe("ses tests, à gauche (RE4)", () => {
  it("en échec d'abord, puis corrigés ; les stables se replient sous leur nombre", async () => {
    await open();
    expect(read(".tests__row")).toBe("3 exécutions E1E2E3 dernière le 06/11 à 10:05");
    expect(names()).toEqual(["Créer une commande", "Refusé", "Échéancier", "Paiement en 3 fois"]);
    expect(flat(row("Refusé").text())).toBe(
      "Refusé ✓ E1 : réussi, ✓ E2 : réussi, ✕ E3 : en échec, Régression à E3",
    );
    const stable = app.get(".tests__stable button");
    expect(stable.text()).toBe("+ 2 tests stables, toujours réussis");
    expect(stable.attributes("aria-expanded")).toBe("false");
    await stable.trigger("click");
    expect(names().slice(4)).toEqual(["Clients", "Isolation"]);
    expect(stable.text()).toBe("Masquer les tests stables");
  });

  it("montre d'abord le premier test en échec, sinon la suite des exécutions", async () => {
    await open();
    expect(shown()).toBe("Créer une commande");
    expect(title()).toBe("Créer une commande");
    await showEnvironment("Local");
    expect(shown()).toBe("1 exécution");
    expect(title()).toBe("Exécutions sur Local");
  });

  it("↑ ↓, Début et Fin passent d'un test à l'autre ; la liste n'est qu'un arrêt de tabulation", async () => {
    await open();
    row("Créer une commande").element.focus();
    await press("ArrowDown");
    expect(shown()).toBe("Refusé");
    expect(document.activeElement).toBe(row("Refusé").element);
    await press("End");
    expect(shown()).toBe("Paiement en 3 fois");
    await press("ArrowDown");
    expect(shown()).toBe("Paiement en 3 fois");
    await press("Home");
    expect(shown()).toBe("3 exécutions");
    await press("ArrowUp");
    expect(shown()).toBe("3 exécutions");
    expect(app.findAll('.tests__row[tabindex="0"]')).toHaveLength(1);
  });

  it("un test jamais joué ici le dit ; il n'est pas compté stable", async () => {
    await open((c) => {
      complete(c).campaign.excluded = {};
    });
    await showEnvironment("Local");
    expect(names()).toEqual(["Isolation"]);
    expect(flat(row("Isolation").text())).toContain("Pas encore joué");
    expect(app.get(".tests__stable").text()).toBe("+ 5 tests stables, toujours réussis");
    await show("Isolation");
    expect(read(".pane__state")).toBe("○ Pas encore joué");
  });
});

describe("pourquoi un test échoue, à droite (RE5)", () => {
  it("l'étape et la cause, l'exigence, ses passages, sans quitter la page", async () => {
    await open();
    await show("Refusé");
    expect(read(".pane__state")).toBe("✕ Régression à E3");
    expect(read(".why__cause")).toBe(
      "Étape 1 · Payer avec une carte refusée status — attendu 402, reçu 200",
    );
    expect(flat(fact("Exigences").text())).toContain("EX-PAI-012");
    const passages = app.findAll(".why__passage").map((p) => flat(p.text()));
    expect(passages).toHaveLength(3);
    expect(passages[0]).toMatch(
      /^E3 ✕en échec 06\/11 · 10:05 status — attendu 402, reçu 200 \d+ ms$/,
    );
    expect(passages[2]).toMatch(/^E1 ✓réussi 04\/11 · 09:12 \d+ ms$/);
    // Réussi, un test n'a que son histoire.
    await show("Échéancier");
    expect(app.find(".why__cause").exists()).toBe(false);
    expect(read(".pane__state")).toBe("✓ Corrigé à E2");
    expect(app.findAll(".why__passage")).toHaveLength(3);
  });

  it("la catégorie se change sur place, pour l'exécution montrée", async () => {
    await open();
    await click(app, ".page__detail .menu-button", "Défaut produit");
    await click(app, '[role="menuitemradio"]', "Environnement");
    expect(callsOf("recette_failure_category")[0]?.args).toMatchObject({
      version: VERSION,
      campaign: "complete",
      environment: RECETTE,
      number: 3,
      path: CREATE,
      category: "environment",
    });
    expect(flat(fact("Catégorie").text())).toMatch(/^Environnement.* changée$/);
  });

  it("déjà signalé, il mène à son anomalie ; sinon, on la crée d'ici", async () => {
    await open((c) => {
      boutiqueAnomalies(c.anomalies, BOUTIQUE_TESTS, VERSION);
      const known = c.anomalies.projects[BOUTIQUE_TESTS]?.get("ANO-0042");
      if (known) known.origin.test = CREATE;
    });
    expect(flat(fact("Anomalie").text())).toBe("ANO-0042 · Créée");
    const actions = () => app.findAll(".page__detail .page-bar button").map((b) => b.text());
    expect(actions()).toEqual(["Voir ANO-0042", "Ouvrir le test"]);
    await show("Refusé");
    expect(actions()).toEqual(["Créer une anomalie", "Ouvrir le test"]);
    await click(app, ".page__detail button", "Créer une anomalie");
    expect(callsOf("recette_anomaly_proposal")[0]?.args.path).toBe(`${REFUSED}/etape.yml`);
  });

  it("« Ouvrir le test » l'ouvre sur l'étape en échec", async () => {
    await open((c) => {
      const { requests } = c.workbench;
      const failing = requests.get(`${CREATE}/etape.yml`);
      if (failing) failing.seq = 2;
      requests.set(`${CREATE}/avant.yml`, newRequest("Se connecter", { seq: 1 }));
    });
    await click(app, ".page__detail button", "Ouvrir le test");
    expect(app.get<HTMLInputElement>(".test .page-bar input").element.value).toBe(
      "Créer une commande",
    );
    expect(app.findAll(".step__row").map((s) => s.attributes("aria-current"))).toEqual([
      undefined,
      "true",
    ]);
  });

  it("un test qui n'est plus dans le référentiel garde ses résultats", async () => {
    await open((c) => {
      c.workbench.folders.delete(REFUSED);
      c.workbench.requests.delete(`${REFUSED}/etape.yml`);
    });
    await show("Refusé");
    expect(app.findAll(".why__passage")).toHaveLength(3);
    expect(read(".page__detail .page-bar")).toContain("N'existe plus dans le référentiel");
    expect(app.findAll(".page__detail .page-bar button")).toHaveLength(0);
  });
});

describe("le test choisi le reste (R6, RE12)", () => {
  it("un autre onglet, un autre environnement ou une exécution n'en changent pas", async () => {
    await open();
    const windows = useWindowsStore();
    await windows.pin(windows.activeTab?.id ?? "");
    await show("Échéancier");
    await openCampaign(app, "Smoke");
    expect(shown()).toBe("Aucune exécution");
    await openCampaign(app, "Complète");
    expect(shown()).toBe("Échéancier");
    // Local ne le replie pas parmi ses tests stables : il est montré.
    await showEnvironment("Local");
    expect(shown()).toBe("Échéancier");
    await showEnvironment(RECETTE);
    await launch();
    expect(shown()).toBe("Échéancier");
    expect(read(".tests__row")).toContain("4 exécutions");
  });
});

describe("la suite des exécutions (RE4, 6.3-c bis)", () => {
  it("où en sont les tests, puis chaque exécution, la dernière en tête ; son compte rendu", async () => {
    await open();
    await show("3 exécutions");
    expect(app.findAll(".runs__card").map((c) => flat(c.text()))).toEqual([
      "2 en échec Créer une commande, Refusé",
      "2 corrigés Échéancier à E2, Paiement en 3 fois à E3",
      "2 stables toujours réussis",
    ]);
    const runs = app.findAll(".runs__execution").map((e) => flat(e.text()));
    expect(runs).toHaveLength(3);
    expect(runs[0]).toMatch(/^Exécution 3 06\/11 · 10:05 .*4\/6$/);
    expect(runs[2]).toMatch(/^Exécution 1 /);
    await click(app, ".page__detail button", "Compte rendu");
    expect(app.find(".report").exists()).toBe(true);
  });

  it("jamais lancée ici, elle le dit, et n'a pas de compte rendu", async () => {
    await open();
    await openCampaign(app, "Smoke");
    expect(shown()).toBe("Aucune exécution");
    expect(read(".page__detail .page__body")).toBe("Jamais lancée sur Recette fonctionnelle.");
    expect(app.findAll(".page__detail .page-bar button").map((b) => b.text())).toEqual(["?"]);
  });
});

describe("environnement montré (RE4)", () => {
  it("se choisit d'un clic, avec son dernier résultat", async () => {
    await open();
    const choice = app.get('[role="radiogroup"][aria-label="Résultats par environnement"]');
    expect(choice.findAll("label").map((l) => flat(l.text()))).toEqual([
      "Local 5/5",
      "Recette fonctionnelle 4/6",
    ]);
    expect(choice.get<HTMLInputElement>("input:checked").element.value).toBe(RECETTE);
    await showEnvironment("Local");
    expect(app.findAll(".runs__execution")).toHaveLength(1);
    // On regarde Local, on lance toujours sur l'environnement du projet.
    expect(mainAction(app)).toBe("▶ Lancer sur Recette fonctionnelle");
  });

  it("un projet à un seul environnement n'en fait pas un choix", async () => {
    await open((c) => {
      c.workbench.envs = c.workbench.envs.filter((env) => env.name === RECETTE);
    });
    expect(app.find('[role="radiogroup"]').exists()).toBe(false);
    expect(read(".camp__scope")).toMatch(/^Recette fonctionnelle 4\/6/);
  });
});

describe("« Modifier » les tests joués (RE6, 6.3-c ter)", () => {
  const modify = (): Promise<void> => click(app, ".camp__scope .link", "Modifier");
  const box = (name: string) => {
    const label = app.findAll(".checks__test").find((l) => l.text().startsWith(name));
    if (!label) throw new Error(`« ${name} » introuvable`);
    return label;
  };

  it("décocher un test l'exclut de l'environnement montré, et de lui seul", async () => {
    await open();
    expect(read(".camp__tests")).toContain("6 tests · tout le référentiel Modifier");
    await modify();
    expect(title()).toBe("Tests joués sur Recette fonctionnelle");
    expect(read(".page__detail .page-bar")).toContain("6 sur 6");
    await box("Refusé").get("input").setValue(false);
    await flushPromises();
    expect(callsOf("recette_campaign_edit")[0]?.args.edit).toEqual({
      excluded: { environment: RECETTE, tests: [REFUSED] },
    });
    expect(flat(box("Refusé").text())).toBe("Refusé exclu de Recette fonctionnelle");
    expect(read(".camp__tests")).toContain("5 tests · 1 exclu · tout le référentiel");
    // « Terminé » rend la place au test montré avant, le curseur avec lui.
    const done = app
      .findAll<HTMLButtonElement>(".page__detail button")
      .find((b) => b.text() === "Terminé");
    done?.element.focus();
    await click(app, ".page__detail button", "Terminé");
    expect(title()).toBe("Créer une commande");
    expect(document.activeElement).toBe(row("Créer une commande").element);
  });

  it("deux clics à la suite se cumulent, sans attendre la réponse du premier", async () => {
    await open();
    await modify();
    await Promise.all(
      [box("Refusé"), box("Échéancier")].map((label) => label.get("input").setValue(false)),
    );
    await flushPromises();
    expect(callsOf("recette_campaign_edit").at(-1)?.args.edit).toEqual({
      excluded: { environment: RECETTE, tests: [REFUSED, SCHEDULE] },
    });
    expect(read(".page__detail .page-bar")).toContain("4 sur 6");
  });

  it("un test choisi puis supprimé du référentiel se retire de la campagne", async () => {
    await open((c) => {
      complete(c).campaign.tests = ["commandes/Ancien export"];
    });
    await modify();
    const missing = app.get(".played__missing");
    expect(missing.text()).toContain("commandes/Ancien export : n'existe plus dans le référentiel");
    await missing.get("button").trigger("click");
    await flushPromises();
    expect(callsOf("recette_campaign_edit")[0]?.args.edit).toEqual({
      drop: "commandes/Ancien export",
    });
    expect(app.find(".played__missing").exists()).toBe(false);
  });

  it("une campagne d'après un plan dit lequel", async () => {
    await open();
    await openCampaign(app, "Smoke");
    expect(read(".camp__tests")).toContain("2 tests · d'après le plan « Smoke »");
  });
});

describe("barre de la page (R5, R9)", () => {
  it("se renomme par F2 ; un nom refusé laisse l'ancien", async () => {
    await open();
    expect(read(".page-bar")).toMatch(/^Validation de Boutique v3 › ?Campagne/);
    const name = (): HTMLInputElement =>
      app.get<HTMLInputElement>('[aria-label="Nom de la campagne"]').element;
    const rename = async (value: string): Promise<void> => {
      await app.get(".camp").trigger("keydown", { key: "F2" });
      expect(document.activeElement).toBe(name());
      const field = app.get('[aria-label="Nom de la campagne"]');
      await field.setValue(value);
      await field.trigger("keydown", { key: "Enter" });
      await flushPromises();
    };
    await rename("Smoke");
    expect(app.get(".toast").text()).toContain("« Smoke » existe déjà dans cette validation.");
    expect(name().value).toBe("Complète");
    await rename("Complète, avant livraison");
    expect(complete(core).campaign.name).toBe("Complète, avant livraison");
    expect(name().value).toBe("Complète, avant livraison");
  });

  it("clôturée, elle ne se lance plus : son compte rendu passe devant ; rouvrir le permet", async () => {
    await open();
    expect(mainAction(app)).toBe("▶ Lancer sur Recette fonctionnelle");
    await choose(app, "Clôturer");
    expect(app.get(".page-bar .state-tag").text()).toBe("clôturée");
    expect(mainAction(app)).toBe("Compte rendu");
    await choose(app, "Rouvrir");
    expect(app.get(".page-bar .state-tag").text()).toBe("en cours");
    expect(mainAction(app)).toBe("▶ Lancer sur Recette fonctionnelle");
    // Jamais lancée, elle n'a pas de compte rendu.
    await openCampaign(app, "Smoke");
    await choose(app, "Clôturer");
    expect(mainAction(app)).toBe("Rouvrir");
  });

  it("un environnement protégé demande une confirmation, dans la page", async () => {
    await open((c) => {
      for (const env of c.workbench.envs) env.protected = env.name === RECETTE;
    });
    await launch();
    expect(read(".camp__confirm")).toContain("Recette fonctionnelle est protégé");
    await click(app, ".camp__confirm button", "Annuler");
    expect(app.find(".camp__confirm").exists()).toBe(false);
    await launch();
    await click(app, ".camp__confirm button", "Lancer quand même");
    expect(callsOf("recette_campaign_launch").map((c) => c.args.confirmed)).toEqual([
      false,
      false,
      true,
    ]);
    expect(read(".tests__row")).toContain("4 exécutions");
  });

  it("supprimer une campagne se rattrape par « Annuler »", async () => {
    await open();
    const exists = (): boolean =>
      core.campaigns.projects[BOUTIQUE_TESTS]?.validations.get(VERSION)?.campaigns.has("smoke") ===
      true;
    await openCampaign(app, "Smoke");
    await choose(app, "Supprimer");
    const confirm = [...document.querySelectorAll<HTMLButtonElement>("dialog[open] button")].find(
      (b) => b.textContent.trim() === "Supprimer",
    );
    confirm?.click();
    await flushPromises();
    expect(exists()).toBe(false);
    await click(app, ".toast button", "Annuler");
    expect(exists()).toBe(true);
  });
});

describe("exécution en cours (RE7, 6.3-f)", () => {
  it("la barre dit où elle en est ; les lignes gardent leur place, chacune son résultat", async () => {
    await open(holding(2));
    const before = names();
    await launch();
    expect(read(".page-bar")).toMatch(/Campagne ◐ Exécution 4 · 2\/6 ⋯ Arrêter$/);
    expect(app.findAll(".page .button--primary")).toHaveLength(0);
    // Tous les tests se voient, les stables à la suite.
    expect(names()).toEqual([...before, "Clients", "Isolation"]);
    expect(read(".tests__row")).toBe("Exécution 4 E2E3E4 ◐ 2 sur 6");
    expect(flat(row("Créer une commande").text())).toContain("◐ E4 : en cours, En cours…");
    expect(flat(row("Refusé").text())).toMatch(/○ E4 : à jouer,$/);
    expect(flat(row("Clients").text())).toContain("✓ E4 : réussi, Stable");
    // Le détail suit l'exécution ; un test choisi montre où il en est.
    expect(title()).toBe("Exécution 4 sur Recette fonctionnelle");
    expect(read(".page__detail .page-bar")).toContain("comparée à E3");
    expect(app.findAll(".runs__card").map((c) => flat(c.text()))).toEqual([
      "2 réussis",
      "4 à jouer Créer une commande en cours",
    ]);
    await show("Clients");
    expect(read(".pane__state")).toBe("✓ Stable");
    expect(read(".why__passage")).toContain("en cours");
    // Rien ne se modifie pendant ce temps.
    expect(app.find(".camp__scope .link").exists()).toBe(false);
  });

  it("« Arrêter » arrête son run", async () => {
    await open(holding(2));
    await launch();
    await click(app, ".page-bar button", "Arrêter");
    expect(callsOf("run_cancel")[0]?.args.run).toBe(core.workbench.lastRun?.id);
  });

  it("finie, elle rejoint la liste ; jusque-là, aucune ligne ne bouge", async () => {
    await open(holding(2));
    await launch();
    const during = names();
    await running.write();
    // Écrite, elle n'est pas encore finie : la page n'en montre pas deux.
    expect(names()).toEqual(during);
    expect(read(".tests__row")).toContain("Exécution 4");
    await running.end();
    expect(read(".tests__row")).toBe("4 exécutions E2E3E4 dernière le 06/11 à 10:05");
    expect(app.get(".page-bar .state-tag").text()).toBe("en cours");
    expect(mainAction(app)).toBe("▶ Lancer sur Recette fonctionnelle");
    expect(flat(row("Créer une commande").text())).toContain("Corrigé à E4");
  });

  it("on peut regarder un autre environnement : la barre dit où elle se joue", async () => {
    await open(holding(2));
    await launch();
    await showEnvironment("Local");
    expect(read(".page-bar")).toContain("◐ Exécution 4 sur Recette fonctionnelle · 2/6");
    expect(read(".tests__row")).toBe("1 exécution E1 le 03/11 à 17:20");
    expect(title()).toBe("Exécutions sur Local");
  });
});

describe("étape manuelle d'une campagne (RE7, 4.6-c)", () => {
  /** `test` s'arrête sur une étape manuelle, les suivants continuent. */
  const waitingOn =
    (test: string) =>
    (c: FakeCore): void => {
      c.campaigns.hold = 4;
      const { flow } = testView(c.workbench, test);
      flow.steps.push({
        id: "m",
        name: "Vérifier le SMS",
        kind: "manual",
        action: "Ouvrir le SMS.",
        expected: "Il cite la commande.",
      });
      c.workbench.flows.set(test, flow);
    };

  it("la page montre le test qui attend, et la réponse se donne sur place", async () => {
    await open(waitingOn(CREATE));
    await launch();
    expect(read(".page-bar")).toContain("1 en attente");
    expect(shown()).toBe("Créer une commande");
    expect(flat(row("Créer une commande").text())).toContain("En attente de votre réponse");
    expect(read(".pane__state")).toBe("◐ Étape 2 · Vérifier le SMS");
    expect(read(".manual")).toContain("Ouvrir le SMS.");
    // « Arrêter », dans la barre, reste en contour.
    expect(mainAction(app)).toBe("Réussi");
  });

  it("regarder ailleurs garde le commentaire ; « 1 en attente » y ramène", async () => {
    // Exclu de Local : la barre ne l'oublie pas quand on regarde cet environnement.
    await open(waitingOn("clients/Isolation"));
    await launch();
    const comment = () => app.get<HTMLTextAreaElement>(".manual textarea");
    await comment().setValue("Reçu en 3 s");
    await show("Refusé");
    expect(app.find(".manual").exists()).toBe(false);
    await showEnvironment("Local");
    expect(names()).not.toContain("Isolation");
    await click(app, ".page-bar button", "1 en attente");
    expect(shown()).toBe("Isolation");
    expect(comment().element.value).toBe("Reçu en 3 s");
    await click(app, ".manual button", "Réussi");
    expect(callsOf("run_manual_answer")[0]?.args.answer).toEqual({
      verdict: "passed",
      comment: "Reçu en 3 s",
    });
    expect(app.find(".manual").exists()).toBe(false);
  });
});

describe("compte rendu (6.3-d, R7)", () => {
  it("la conclusion écrite n'est pas perdue en revenant à la campagne", async () => {
    await open();
    await choose(app, "Compte rendu");
    const conclusion = app.get<HTMLTextAreaElement>(".report textarea");
    conclusion.element.value = "Prête pour la pré-production.";
    await conclusion.trigger("input");
    await click(app, ".page-bar__crumb", "Campagne Complète");
    expect(app.find(".report").exists()).toBe(false);
    expect(complete(core).campaign.conclusions[RECETTE]).toBe("Prête pour la pré-production.");
  });
});

describe("lignes, cartes et détail (lib/campaignPage)", () => {
  const execution = (number: number): ExecutionSummary => ({
    number,
    started: `2026-11-0${String(number)}T09:00`,
    finished: `2026-11-0${String(number)}T09:10`,
    cancelled: false,
    passed: 1,
    total: 2,
  });
  const written = (
    name: string,
    evolution: Evolution,
    ...results: (TestOutcome | null)[]
  ): EvolutionRow => ({
    path: name,
    name,
    version: null,
    results,
    evolution,
    covers: [],
    history: [],
    failure: null,
  });
  const played = (name: string, status: RunItemStatus): RunTest => ({
    path: name,
    name,
    status,
    steps: 1,
    passed: status === "passed" ? 1 : 0,
    failedStep: null,
  });

  it("trois exécutions au plus, le plus récent au bout ; sans exécution, aucune marque", () => {
    const view = {
      executions: [1, 2, 3, 4].map(execution),
      rows: [
        written("Retour", { kind: "stable" }, null, "passed", "notRun", "passed"),
        written("Panier", { kind: "failing", since: 4 }, null, null, null, "failed"),
      ],
    };
    const rows = campaignRows(view);
    expect(rows.map((r) => r.name)).toEqual(["Panier", "Retour"]);
    expect(rows[1]?.marks.map((m) => [m.number, m.mark, m.text])).toEqual([
      [2, "✓", "réussi"],
      [3, "○", "pas joué"],
      [4, "✓", "réussi"],
    ]);
    expect(firstFailing(rows)).toBe("test:Panier");
    expect(campaignRows({ executions: [], rows: view.rows })[0]?.marks).toEqual([]);
  });

  it("les tests stables ne se replient pas quand il n'y a qu'eux", () => {
    const stable = campaignRows({
      executions: [execution(1)],
      rows: [written("Retour", { kind: "stable" }, "passed")],
    });
    expect(stableLine(stable, false)).toBe("");
    const mixed = campaignRows({
      executions: [execution(1)],
      rows: [
        written("Retour", { kind: "stable" }, "passed"),
        written("Panier", { kind: "failing", since: 1 }, "failed"),
      ],
    });
    expect(stableLine(mixed, false)).toBe("+ 1 test stable, toujours réussi");
    expect(stableLine(mixed, true)).toBe("Masquer le test stable");
  });

  it("une exécution arrêtée le dit ; une catégorie vide se tait ; au-delà de trois, un nombre", () => {
    expect(executionsHead([{ ...execution(1), cancelled: true }]).line).toBe(
      "le 01/11 à 09:00, arrêtée",
    );
    expect(executionsHead([]).title).toBe("Aucune exécution");
    const failing = ["A", "B", "C", "D"].map((n) => written(n, { kind: "alwaysFailed" }, "failed"));
    expect(overviewCards(failing).map((c) => [c.title, c.text])).toEqual([
      ["4 en échec", "A, B, C et 1 autre"],
    ]);
    const tests = [
      { path: "a", name: "a", version: null, excluded: ["Local"] },
      { path: "b", name: "b", version: null, excluded: ["Local"] },
      { path: "c", name: "c", version: null, excluded: [] },
    ];
    expect(playedLine({ tests, environment: "Local" })).toBe("1 test · 2 exclus");
    expect(playedLine({ tests, environment: "Recette" })).toBe("3 tests");
  });

  it("en cours, chaque test dit ce qui change depuis l'exécution précédente", () => {
    const names_ = ["Panier", "Paiement", "Retour", "Facture", "Stock", "Compte"];
    const view = {
      executions: [execution(1)],
      tests: [
        ...names_.map((name) => ({ path: name, name, version: null, excluded: [] })),
        { path: "Remise", name: "Remise", version: null, excluded: ["Recette"] },
      ],
      rows: [
        written("Panier", { kind: "failing", since: 1 }, "failed"),
        written("Paiement", { kind: "stable" }, "passed"),
        written("Retour", { kind: "failing", since: 1 }, "failed"),
        written("Facture", { kind: "notRun" }, null),
        written("Stock", { kind: "stable" }, "passed"),
        written("Compte", { kind: "notRun" }, null),
        written("Remise", { kind: "stable" }, "passed"),
      ],
    };
    const run = {
      id: "r",
      finished: false,
      items: [],
      tests: [
        played("Panier", "passed"),
        {
          ...played("Paiement", "failed"),
          failure: { cause: "status", step: "Payer", stepNumber: 2 },
        },
        played("Retour", "error"),
        played("Facture", "failed"),
        played("Stock", "running"),
      ],
    };
    const live = liveCampaign(view, run, { environment: "Recette", previous: 1 });
    // Un test exclu de cet environnement n'y est pas ; un test qui attend son tour n'a rien à dire.
    expect(live.rows.map((r) => [r.name, r.now, r.line])).toEqual([
      ["Panier", "passed", "Corrigé"],
      ["Retour", "failed", "Toujours en échec"],
      ["Facture", "failed", "En échec"],
      ["Compte", "pending", ""],
      ["Paiement", "failed", "Régression"],
      ["Stock", "running", "En cours…"],
    ]);
    expect(live.number).toBe(2);
    expect(liveHead(live).line).toBe("4 sur 6 · 3 en échec");
    expect(liveCards(live).map((c) => [c.title, c.text])).toEqual([
      ["1 réussi", "dont 1 corrigé depuis E1"],
      ["3 en échec", "Retour, Facture, Paiement (régression)"],
      ["2 à jouer", "Stock en cours"],
    ]);
    const pane = testPane(view, live, "Paiement");
    expect(pane?.state).toEqual({ mark: "✕", text: "Régression", tone: "danger" });
    expect(pane?.cause).toEqual({ cause: "status", step: "Payer", stepNumber: 2 });
    expect(pane?.history[0]).toMatchObject({ number: 2, date: "en cours", cause: "status" });
    expect(testPane(view, live, "Compte")?.history).toEqual([]);
    expect(testPane(view, null, "Inconnu")).toBeNull();
  });

  it("une étape manuelle passe devant l'état de son test", () => {
    const item = {
      test: "Panier",
      manual: { step: 2, name: "Vérifier", waiting: true },
    } as unknown as RunItem;
    const live = liveCampaign(
      {
        executions: [],
        tests: [{ path: "Panier", name: "Panier", version: null, excluded: [] }],
        rows: [written("Panier", { kind: "notRun" })],
      },
      { id: "r", finished: false, items: [item], tests: [played("Panier", "running")] },
      { environment: "Recette", previous: null },
    );
    expect(live.number).toBe(1);
    expect(live.rows[0]).toMatchObject({ now: "waiting", waiting: { index: 0 } });
    expect(liveCards(live).map((c) => c.text)).toEqual(["Panier attend votre réponse"]);
  });
});
