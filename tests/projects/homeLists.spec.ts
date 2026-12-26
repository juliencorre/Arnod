/**
 * Lignes de l'accueil d'un projet (docs/plan-accueil-du-projet.md, PA5 à PA7, règles R6 et R7) : ce
 * qui est à corriger et pourquoi, ce qui a réussi, l'accès rapide d'un projet jamais joué, et ce
 * qu'une ligne montre pendant qu'une exécution la rejoue.
 */
import { describe, expect, it } from "vitest";

import { type HomeEntry, homeEntry, homeLists, homeRow, homeShortcuts, runState } from "@/lib/home";
import type { ContractSummary, RequestStatuses, RunItem, RunView, TreeNode } from "@/types/ipc";

import type { FakeCore } from "../fakeCore";
import { seedHome, TO_FIX } from "../fakeHome";
import { publishedStatuses } from "../fakeStatuses";
import { buildTree, createFakeWorkbench, newRequest, runItemFlow, runOf } from "../fakeWorkbench";

const NOW = new Date("2026-12-23T10:00:00Z").getTime();

/** Référentiel et statuts de l'écran 1.2-d ter, tels que le cœur les donne. */
function seeded(change?: (core: FakeCore) => void): {
  nodes: TreeNode[];
  statuses: RequestStatuses;
} {
  const core = { workbench: createFakeWorkbench() } as FakeCore;
  seedHome(core, NOW);
  change?.(core);
  return { nodes: buildTree(core.workbench), statuses: publishedStatuses(core.workbench) };
}

/** « nom | détail » de chaque ligne. */
function lines(entries: HomeEntry[]): string[] {
  return entries.map((entry) => `${entry.name} | ${entry.detail}`);
}

describe("« À corriger » et « Récents » (PA5)", () => {
  it("donne l'étape fautive et la raison, l'échec le plus récent d'abord", () => {
    const { nodes, statuses } = seeded();
    const { toFix } = homeLists(nodes, statuses);
    expect(toFix.map((entry) => entry.path)).toEqual(TO_FIX);
    expect(lines(toFix)).toEqual([
      "Créer puis lire un client | Étape 2 · Lire le client · code 404",
      "Payer une commande | Étape 1 · Créer une commande · code 500",
      // Arrêté par un script : le test est à corriger comme les autres (R1).
      "Parcours d'achat | Étape 4 · Calculer la remise · le total doit être positif",
    ]);
    expect(toFix.map((entry) => entry.step?.file)).toEqual(["lire.yml", "creer.yml", null]);
  });

  it("montre les cinq derniers tests réussis et où ils sont rangés", () => {
    const { nodes, statuses } = seeded((core) => {
      const wb = core.workbench;
      for (const [index, name] of ["Lire le stock", "Réserver"].entries()) {
        const path = `Commandes/Stock/${name}/etape.yml`;
        wb.folders.add("Commandes/Stock");
        wb.folders.add(`Commandes/Stock/${name}`);
        wb.requests.set(path, newRequest(name));
        wb.statuses[path] = { passed: true, at: NOW - index - 1, httpStatus: 200 };
      }
    });
    expect(lines(homeLists(nodes, statuses).recent)).toEqual([
      "Lire le stock | Commandes / Stock",
      "Réserver | Commandes / Stock",
      "Client inconnu | Clients",
      "Lister les commandes | Commandes",
      "Rechercher un article | Catalogue",
    ]);
  });

  it("une requête libre dit son code, l'absence de réponse ou une assertion en échec", () => {
    const { nodes, statuses } = seeded((core) => {
      const wb = core.workbench;
      const free = { code: 503, muette: undefined, fausse: 200 };
      for (const [name, httpStatus] of Object.entries(free)) {
        wb.requests.set(`${name}.yml`, newRequest(name));
        wb.statuses[`${name}.yml`] = {
          passed: false,
          at: NOW,
          ...(httpStatus === undefined ? {} : { httpStatus }),
        };
      }
    });
    const free = homeLists(nodes, statuses).toFix.filter((entry) => entry.path.endsWith(".yml"));
    expect(lines(free).sort()).toEqual([
      "code | Code 503",
      "fausse | Assertion en échec",
      "muette | Sans réponse",
    ]);
  });

  it("une étape du nom de son test n'est pas répétée ; seule la première ligne d'une raison", () => {
    const { nodes, statuses } = seeded((core) => {
      const wb = core.workbench;
      wb.statuses["Commandes/Lister les commandes/lister.yml"] = {
        passed: false,
        at: NOW,
        httpStatus: 500,
      };
      const end = wb.testEnds["Parcours d'achat"];
      if (end) end.failure = { step: "remise", reason: "TypeError : total\n    at remise:3" };
    });
    const details = Object.fromEntries(
      homeLists(nodes, statuses).toFix.map((entry) => [entry.name, entry.detail]),
    );
    expect(details["Lister les commandes"]).toBe("Étape 1 · code 500");
    expect(details["Parcours d'achat"]).toBe("Étape 4 · Calculer la remise · TypeError : total");
  });

  it("l'utilisation d'un template est une ligne, un dossier qui range des tests n'en est pas une", () => {
    const template: TreeNode = {
      kind: "folder",
      path: "Clients/Connexion",
      name: "Connexion",
      requestCount: 0,
      tags: [],
      template: "templates/Connexion",
      test: false,
      steps: 0,
      flowSteps: [],
      children: [],
    };
    const { nodes, statuses } = seeded();
    const clients = nodes.find((node) => node.path === "Clients");
    if (clients?.kind === "folder") clients.children.push(template);
    const failure = { step: null, reason: "Étape 2 · Lire le jeton : code 401" };
    const { toFix } = homeLists(nodes, {
      ...statuses,
      "Clients/Connexion": { passed: false, at: NOW, failure },
      // Un statut sur un dossier ordinaire ne fait pas une ligne : ses tests ont les leurs.
      Commandes: { passed: false, at: NOW },
    });
    expect(toFix.map((entry) => entry.path)).toEqual(["Clients/Connexion", ...TO_FIX]);
    expect(toFix[0]?.detail).toBe("Étape 2 · Lire le jeton : code 401");
  });

  it("sans statut, un test n'a pas de ligne", () => {
    const { nodes } = seeded();
    expect(homeLists(nodes, {})).toEqual({ toFix: [], recent: [] });
    expect(homeEntry(nodes, "Clients/Client inconnu", {})).toBeNull();
    expect(homeEntry(nodes, "Clients/Disparu", {})).toBeNull();
  });
});

describe("pendant une exécution (PA6, R7)", () => {
  const TEST = "Clients/Créer puis lire un client";

  function run(statuses: RunItem["status"][], ends: RunView["ends"] = []): RunView {
    const core = { workbench: createFakeWorkbench() } as FakeCore;
    seedHome(core, NOW);
    const view = runOf(core.workbench, "", [TEST]);
    const items = view.items.map((item, index) => ({
      ...item,
      ...runItemFlow(),
      test: TEST,
      status: statuses[index] ?? "pending",
    }));
    return { ...view, items, ends };
  }

  it("lit où en est un test sur les lignes du run, puis sur sa fin", () => {
    expect(runState(run(["pending", "pending"]), TEST)).toBe("pending");
    expect(runState(run(["running", "pending"]), TEST)).toBe("running");
    // Une étape finie, l'autre pas encore partie : il se joue toujours.
    expect(runState(run(["passed", "pending"]), TEST)).toBe("running");
    expect(runState(run(["passed", "passed"]), TEST)).toBe("passed");
    expect(runState(run(["failed", "skipped"]), TEST)).toBe("failed");
    expect(runState(run(["cancelled", "cancelled"]), TEST)).toBe("failed");
    expect(runState(run(["passed", "passed"]), "Clients/Client inconnu")).toBeNull();
  });

  it("la fin que donne le cœur l'emporte sur les lignes", () => {
    const end = { test: TEST, passed: false, reason: "Condition fausse", failedStep: "c1" };
    expect(runState(run(["passed", "passed"], [end]), TEST)).toBe("failed");
  });

  const before: HomeEntry = {
    path: TEST,
    name: "Créer puis lire un client",
    passed: false,
    at: NOW,
    detail: "Étape 2 · Lire le client · code 404",
    step: null,
  };
  const passed: HomeEntry = { ...before, passed: true, at: NOW + 1000, detail: "Clients" };

  it("garde le texte d'une ligne jusqu'à son nouveau résultat", () => {
    const { detail } = before;
    expect(homeRow(before, before, "pending")).toMatchObject({ detail, progress: "pending" });
    expect(homeRow(before, before, "running")).toMatchObject({ detail, progress: "running" });
    // Le statut est arrivé avant la fin du run, puis l'inverse : la ligne se joue encore.
    expect(homeRow(before, passed, "running")).toMatchObject({ detail, progress: "running" });
    expect(homeRow(before, before, "passed")).toMatchObject({ detail, progress: "running" });
  });

  it("dit « Réussi », ou la nouvelle raison", () => {
    expect(homeRow(before, passed, "passed")).toMatchObject({
      detail: "Réussi",
      passed: true,
      progress: null,
      at: NOW + 1000,
    });
    const again = { ...before, at: NOW + 1000, detail: "Étape 1 · Créer le client · code 500" };
    expect(homeRow(before, again, "failed")).toMatchObject({
      detail: "Étape 1 · Créer le client · code 500",
      passed: false,
      progress: null,
    });
    // Rejoué depuis « Récents », un test réussi garde sa place, dans son dossier.
    const recent = { ...passed, at: NOW };
    expect(homeRow(recent, passed, "passed")).toMatchObject({ detail: "Clients", passed: true });
  });
});

describe("« Accès rapide » d'un projet jamais joué (R6)", () => {
  const contract = (name: string, change: Partial<ContractSummary> = {}): ContractSummary =>
    ({
      path: `contracts/${name}`,
      name,
      error: null,
      operationCount: 2,
      ...change,
    }) as ContractSummary;

  it("suit l'ordre de la barre latérale, puis les contrats, six lignes au plus", () => {
    const { nodes } = seeded();
    const rows = homeShortcuts(nodes, [
      contract("Commandes", { operationCount: 1 }),
      contract("Cassé", { error: "illisible" }),
      contract("De trop"),
    ]);
    expect(rows).toHaveLength(6);
    const tree = nodes.map((node) => node.name);
    expect(rows.map((row) => row.name)).toEqual([...tree, "Commandes"].slice(0, 6));
    expect(rows.every((row) => row.passed === null && row.at === null)).toBe(true);
  });

  it("dit la nature et la taille de chaque élément", () => {
    const { nodes } = seeded();
    const details = homeShortcuts(
      nodes.filter((node) => node.path === "Clients" || node.path === "Parcours d'achat"),
      [contract("Commandes", { operationCount: 1 }), contract("Cassé", { error: "illisible" })],
    ).map((row) => [row.icon, row.detail]);
    expect(details).toContainEqual(["folder", "3 requêtes"]);
    expect(details).toContainEqual(["tests", "4 étapes"]);
    expect(details).toContainEqual(["contracts", "1 endpoint"]);
    expect(details).toContainEqual(["contracts", "Contrat illisible"]);
  });
});
