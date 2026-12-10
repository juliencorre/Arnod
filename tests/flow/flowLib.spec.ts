/**
 * Affichage des tests en schéma (docs/plan-v4.md, 4.3-a, 4.3-b) : libellés, enchaînement et
 * disposition, calculés pour l'affichage seulement.
 */
import { describe, expect, it } from "vitest";

import { chain, checkLabel, linksToNext, runMark, shownChain, stepSummary } from "@/lib/flow";
import { layoutFlow } from "@/lib/flowLayout";
import type { Flow, RunItem, StepView } from "@/types/ipc";

const requests: StepView[] = [
  {
    path: "t/client.yml",
    file: "client.yml",
    name: "Créer un client",
    method: "POST",
    url: "{{baseUrl}}/customers",
    assertionCount: 1,
    extractions: ["customerId"],
    assertions: [],
    extracts: [],
    invalid: false,
    protocol: "http",
  },
  {
    path: "t/refus.yml",
    file: "refus.yml",
    name: "Refus attendu",
    method: "GET",
    url: "{{baseUrl}}/orders/{{order.id}}",
    assertionCount: 0,
    extractions: [],
    assertions: [],
    extracts: [],
    invalid: false,
    protocol: "http",
  },
];

/** Le parcours de 4.3-a, réduit : client, condition, paiement (Fin ✓), refus (Fin en échec). */
const FLOW: Flow = {
  onFailure: "stop",
  steps: [
    { id: "s1", name: "", kind: "request", file: "client.yml" },
    {
      id: "c",
      name: "Commande acceptée ?",
      kind: "condition",
      check: { target: "status", operator: "equals", value: 201 },
      next: "w",
      otherwise: "r",
    },
    {
      id: "w",
      name: "Attendre le paiement",
      kind: "wait",
      check: { target: "body.status", operator: "equals", value: "paid" },
      intervalMs: 2000,
      attempts: 5,
      next: "end",
    },
    { id: "r", name: "", kind: "request", file: "refus.yml", next: "fail" },
  ],
};

/** Étape `index` du parcours. */
function stepAt(index: number): Flow["steps"][number] {
  const step = FLOW.steps[index];
  if (!step) throw new Error(`étape ${String(index)} absente`);
  return step;
}

describe("libellés d'un schéma (4.3-a)", () => {
  it("résume chaque étape comme la colonne « Données »", () => {
    expect(stepSummary(stepAt(0), requests)).toBe("POST /customers");
    expect(checkLabel({ target: "status", operator: "equals", value: 201 })).toBe("status = 201");
    expect(stepSummary(stepAt(2), requests)).toBe("body.status = paid · 2 s × 5 max");
  });

  it("écrit l'enchaînement : « puis → 2 », « si oui → 3 », « sinon → 4 », « Fin en échec »", () => {
    expect(chain(FLOW, 0)).toEqual([{ label: "puis", target: "2" }]);
    expect(chain(FLOW, 1)).toEqual([
      { label: "si oui", target: "3" },
      { label: "sinon", target: "4" },
    ]);
    expect(chain(FLOW, 2)).toEqual([{ label: "puis", target: "Fin ✓" }]);
    expect(chain(FLOW, 3)).toEqual([{ label: "puis", target: "Fin en échec" }]);
  });

  it("T10 : la ligne ne dit sa suite que si ce n'est pas la ligne suivante", () => {
    // Le client va à la condition, la ligne d'après : rien d'écrit.
    expect(shownChain(FLOW, 0)).toEqual([]);
    // Une condition garde ses deux suites.
    expect(shownChain(FLOW, 1)).toHaveLength(2);
    // L'attente renvoie à la fin alors que le refus suit : la suite est écrite.
    expect(shownChain(FLOW, 2)).toEqual([{ label: "puis", target: "Fin ✓" }]);
    // La dernière ligne finit en échec : écrit ; finir réussi ne l'est pas.
    expect(shownChain(FLOW, 3)).toEqual([{ label: "puis", target: "Fin en échec" }]);
    const linear: Flow = {
      onFailure: "stop",
      steps: [stepAt(0), { id: "r", name: "", kind: "request", file: "refus.yml" }],
    };
    expect(shownChain(linear, 1)).toEqual([]);
    // « + » entre deux lignes : seulement là où la première mène à la seconde.
    expect([0, 1, 2, 3].map((i) => linksToNext(FLOW, i))).toEqual([true, true, false, false]);
  });

  it("4.2-a : la marque d'une requête porte son code HTTP et sa durée", () => {
    const item = (over: Partial<RunItem>): RunItem => ({
      path: "t/client.yml",
      name: "Créer un client",
      method: "POST",
      status: "passed",
      httpStatus: 201,
      durationMs: 88,
      slow: false,
      assertions: [],
      error: null,
      test: "t",
      step: 1,
      extracted: [],
      kind: "request",
      stepId: "s1",
      detail: null,
      branch: null,
      passes: 1,
      hook: null,
      folder: null,
      cases: [],
      network: false,
      ...over,
    });
    expect(runMark(item({}))?.text).toBe("✓ 201 · 88 ms");
    expect(runMark(item({ status: "failed", httpStatus: 500, durationMs: 1200 }))?.text).toBe(
      "✕ 500 · 1,2 s",
    );
    expect(runMark(item({ status: "error", httpStatus: null, durationMs: null }))?.text).toBe("✕");
    expect(runMark(item({ kind: "condition", detail: "oui" }))?.text).toBe("✓ oui");
  });
});

describe("disposition du schéma (4.3-b)", () => {
  it("garde le chemin principal en colonne, la branche « non » à droite, les fins en bas", () => {
    const layout = layoutFlow(FLOW);
    const node = (id: string) => layout.nodes.find((n) => n.id === id);
    expect(node("s1")?.x).toBe(node("w")?.x);
    expect(node("r")?.x).toBeGreaterThan(node("w")?.x ?? 0);
    expect(node("end")).toBeDefined();
    expect(node("fail")).toBeDefined();
    expect(node("end")?.y).toBe(node("fail")?.y);
    // Un lien par suite : départ, suite du client, oui, non, attente → fin, refus → échec.
    expect(layout.edges.map((e) => `${e.from}→${e.to}`)).toEqual([
      "start→s1",
      "s1→c",
      "c→w",
      "c→r",
      "w→end",
      "r→fail",
    ]);
    const no = layout.edges.find((e) => e.label === "non");
    expect(no?.otherwise).toBe(true);
    expect(no?.after).toBe("c");
  });

  it("dessine le retour d'une boucle, sans « + » dessus", () => {
    const loop: Flow = {
      onFailure: "stop",
      steps: [
        { id: "l", name: "Pour chaque", kind: "loop", list: "{{ids}}", item: "id", until: "s1" },
        { id: "s1", name: "", kind: "request", file: "client.yml" },
      ],
    };
    const back = layoutFlow(loop).edges.find((e) => e.back);
    expect(back?.from).toBe("s1");
    expect(back?.to).toBe("l");
    expect(back?.label).toBe("répète");
  });
});
