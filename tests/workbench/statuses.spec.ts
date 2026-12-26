/**
 * Résultat de la dernière exécution dans la barre latérale
 * (`docs/plan-fin-premier-usage.md`, ST1 à ST4 ; règles R4 à R6 testées dans le cœur), et résultat
 * d'un test, donné par son dernier run (`docs/plan-accueil-du-projet.md`, PA10).
 */
import { clearMocks } from "@tauri-apps/api/mocks";
import { flushPromises } from "@vue/test-utils";
import { afterEach, describe, expect, it } from "vitest";

import {
  countNode,
  countStatuses,
  countTitle,
  lastPlayed,
  runCounts,
  runVerdict,
  type RunVerdict,
} from "@/lib/status";
import type { RequestStatuses, RunItem, TreeNode } from "@/types/ipc";

import { cssValue } from "../css";
import { buildTree, createFakeWorkbench, newRequest, okOutcome } from "../fakeWorkbench";
import { BOUTIQUE_TESTS } from "../fixtures";
import type { AppWrapper } from "../mountApp";
import { click, openProject } from "./helpers";

let app: AppWrapper | undefined;

afterEach(() => {
  app?.unmount();
  app = undefined;
  clearMocks();
  document.body.innerHTML = "";
});

function row(name: string) {
  const found = app?.findAll('[role="treeitem"]').find((r) => r.text().includes(name));
  if (!found) throw new Error(`ligne introuvable : ${name}`);
  return found;
}

describe("comptage des statuts (R6)", () => {
  it("compte réussies et exécutées parmi les requêtes", () => {
    const count = countStatuses(["a", "b", "c"], {
      a: { passed: true, at: 1 },
      b: { passed: false, at: 1 },
      z: { passed: true, at: 1 },
    });
    expect(count).toEqual({ passed: 1, executed: 2, total: 3 });
    expect(countTitle(count)).toBe("1 réussie sur 2 exécutées (3 requêtes)");
    expect(countStatuses(["a"], undefined)).toEqual({ passed: 0, executed: 0, total: 1 });
  });

  /** « Achats » range deux tests : « Payer » (deux requêtes) et « Relire », sans requête. */
  function purchases(): TreeNode {
    const wb = createFakeWorkbench();
    wb.folders = new Set(["Achats", "Achats/Payer", "Achats/Relire"]);
    wb.requests.set("Achats/Payer/creer.yml", newRequest("Créer", { seq: 1 }));
    wb.requests.set("Achats/Payer/payer.yml", newRequest("Payer", { seq: 2 }));
    const [node] = buildTree(wb);
    if (node?.kind !== "folder") throw new Error("dossier attendu");
    // Un dossier dont les étapes sont manuelles est un test pour le cœur.
    const children = node.children.map((c) => (c.name === "Relire" ? { ...c, test: true } : c));
    return { ...node, children };
  }
  const PLAYED: RequestStatuses = {
    "Achats/Payer/creer.yml": { passed: true, at: 1 },
    "Achats/Payer/payer.yml": { passed: true, at: 2 },
  };

  it("un test arrêté par une étape qui n'est pas une requête compte un échec (PA10)", () => {
    const statuses: RequestStatuses = {
      ...PLAYED,
      "Achats/Payer": { passed: false, at: 3, failure: { step: "s3", reason: "total nul" } },
    };
    const count = countNode(purchases(), statuses);
    expect(count).toEqual({ passed: 2, executed: 3, total: null });
    expect(countTitle(count)).toBe("2 réussies sur 3 exécutées");
    expect(lastPlayed(purchases(), statuses)).toEqual({ passed: false, at: 3 });
  });

  it("un test sans requête compte pour une exécution ; jamais joué, il ne compte pas", () => {
    expect(countNode(purchases(), PLAYED)).toEqual({ passed: 2, executed: 2, total: 2 });
    const relu = { ...PLAYED, "Achats/Relire": { passed: true, at: 9 } };
    expect(countNode(purchases(), relu)).toEqual({ passed: 3, executed: 3, total: null });
    expect(lastPlayed(purchases(), relu)).toEqual({ passed: true, at: 9 });
    expect(lastPlayed(purchases(), {})).toBeNull();
  });

  it("un test réussi l'est en entier, même si une requête d'une autre branche a échoué avant", () => {
    const statuses: RequestStatuses = {
      ...PLAYED,
      "Achats/Payer/payer.yml": { passed: false, at: 2 },
      "Achats/Payer": { passed: true, at: 5 },
    };
    expect(countNode(purchases(), statuses)).toEqual({ passed: 2, executed: 2, total: 2 });
    // L'échec d'une requête est déjà compté : le résultat du test ne l'ajoute pas une seconde fois.
    const failed = { ...statuses, "Achats/Payer": { passed: false, at: 2 } };
    expect(countNode(purchases(), failed)).toEqual({ passed: 1, executed: 2, total: 2 });
  });
});

describe("verdict d'un run dans une barre (docs/plan-meme-barre.md, R1)", () => {
  /** Verdict d'un run aux lignes de ces statuts. */
  function verdict(
    statuses: RunItem["status"][],
    run = { finished: true, cancelled: false },
  ): RunVerdict {
    return runVerdict(run, runCounts(statuses.map((status) => ({ status }) as RunItem)));
  }

  it("en cours, son avancement ; fini, ce qui est en échec ou tout ce qui a réussi", () => {
    const running = { finished: false, cancelled: false };
    expect(verdict(["passed", "failed", "running", "pending"], running)).toEqual({
      text: "◐ En cours · 2/4",
      tone: "running",
    });
    expect(verdict(["passed", "failed", "error", "skipped"])).toEqual({
      text: "✕ 2 en échec sur 4",
      tone: "ko",
    });
    expect(verdict(["passed", "passed", "skipped"])).toEqual({
      text: "✓ 2 réussies sur 3 · 1 non jouée",
      tone: "ok",
    });
    expect(verdict(["passed"]).text).toBe("✓ 1 réussie sur 1");
  });

  it("annulé, ce qui a eu le temps d'être joué", () => {
    expect(verdict(["passed", "skipped", "pending"], { finished: true, cancelled: true })).toEqual({
      text: "Annulé · 2/3",
      tone: "muted",
    });
  });
});

describe("statuts dans la barre latérale (ST1 à ST4)", () => {
  it("relit les statuts gardés et compte les dossiers (ST2, ST4)", async () => {
    ({ app } = await openProject((c) => {
      // Un sous-dossier : « Clients » est un dossier, pas un test.
      c.workbench.folders.add("Clients/Archives");
      c.workbench.statuses = {
        "Clients/lister.yml": { passed: true, at: 1 },
        "Clients/creer.yml": { passed: false, at: 2 },
      };
    }));
    expect(row("Lister").get(".row__status").text()).toContain("✓");
    expect(row("Créer").get(".row__status").classes()).toContain("status-mark--ko");
    expect(row("Santé").find(".row__status").exists()).toBe(false);
    // 1.2-h : « réussies / exécutées » en texte, puis la marque du dossier, ✕ s'il y a un échec.
    const count = row("Clients").get(".row__count");
    expect(count.get(".status-count__ratio").text()).toBe("1/2");
    expect(count.get(".status-count__mark").text()).toBe("✕");
    expect(count.classes()).toContain("status-count--ko");
    expect(count.attributes("title")).toBe("1 réussie sur 2 exécutées (2 requêtes)");
  });

  it("un test se lit comme une requête : sa marque seule (1.2-h)", async () => {
    ({ app } = await openProject((c) => {
      c.workbench.statuses = {
        "Clients/lister.yml": { passed: true, at: 1 },
        "Clients/creer.yml": { passed: true, at: 2 },
      };
    }));
    const mark = row("Clients").get(".row__count");
    expect(mark.find(".status-count__ratio").exists()).toBe(false);
    expect(mark.classes()).toContain("status-mark--ok");
    expect(mark.text()).toBe("✓, réussi");
    expect(mark.attributes("title")).toMatch(/^Réussi le /);
  });

  it("un test dont une étape sans requête a échoué porte ✕, ses requêtes réussies ou non (PA10)", async () => {
    ({ app } = await openProject((c) => {
      c.workbench.statuses = {
        "Clients/lister.yml": { passed: true, at: 1 },
        "Clients/creer.yml": { passed: true, at: 2 },
      };
      c.workbench.testEnds = {
        Clients: { passed: false, at: 2, failure: { step: "remise", reason: "total nul" } },
      };
    }));
    expect(row("Lister").get(".row__status").classes()).toContain("status-mark--ok");
    const mark = row("Clients").get(".row__count");
    expect(mark.classes()).toContain("status-mark--ko");
    expect(mark.text()).toBe("✕, en échec");
  });

  it("1.2-h : le compte en texte estompé, la marque verte ou rouge, sans pastille", () => {
    const file = "src/components/workbench/StatusCount.vue";
    expect(cssValue(file, ".status-count", "border-radius")).toBeUndefined();
    expect(cssValue(file, ".status-count", "background-color")).toBeUndefined();
    expect(cssValue(file, ".status-count__ratio", "color")).toBe("var(--color-muted)");
    expect(cssValue(file, ".status-count--ok .status-count__mark", "color")).toBe(
      "var(--color-success)",
    );
    expect(cssValue(file, ".status-count--ko .status-count__mark", "color")).toBe(
      "var(--color-danger)",
    );
    // La colonne des marques est la même pour un dossier et pour une requête.
    const mark = "src/components/workbench/StatusMark.vue";
    for (const [selector, path] of [
      [".status-count__mark", file],
      [".status-mark", mark],
    ] as const) {
      expect(cssValue(path, selector, "min-width")).toBe("0.75rem");
      expect(cssValue(path, selector, "padding-right")).toBe("0.375rem");
      expect(cssValue(path, selector, "text-align")).toBe("right");
    }
  });

  it("un dossier jamais exécuté garde son nombre de requêtes", async () => {
    ({ app } = await openProject((c) => {
      c.workbench.folders.add("Clients/Archives");
    }));
    expect(row("Clients").get(".row__count").text()).toBe("2");
  });

  it("un envoi met à jour la ligne de la requête (ST1, ST3)", async () => {
    ({ app } = await openProject((c) => {
      c.workbench.nextSend = okOutcome({ passed: false });
    }));
    await click(app, '[role="treeitem"]', "Lister");
    await app.get(".editor__line").trigger("submit");
    await flushPromises();
    expect(row("Lister").get(".row__status").text()).toContain("✕");
    // « Clients » est un test : une étape en échec, renvoyée seule, le met en échec.
    expect(row("Clients").get(".row__count").attributes("title")).toMatch(/^En échec le /);
  });

  it("suit les statuts diffusés par le cœur (ST3)", async () => {
    let core;
    ({ app, core } = await openProject());
    await core.emit("arnod://statuts", {
      projectId: BOUTIQUE_TESTS,
      statuses: { "sante.yml": { passed: true, at: 3 } },
    });
    await flushPromises();
    expect(row("Santé").get(".row__status").text()).toContain("✓");
  });
});
