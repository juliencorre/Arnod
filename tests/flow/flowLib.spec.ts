/**
 * Affichage des tests en schéma (docs/plan-v4.md, 4.3-a, 4.3-b) : libellés, enchaînement et
 * disposition, calculés pour l'affichage seulement.
 */
import { describe, expect, it } from "vitest";

import {
  awaitsOperation,
  chain,
  checkLabel,
  linksToNext,
  runMark,
  shownChain,
  stepHelp,
  stepMark,
  stepSummary,
} from "@/lib/flow";
import { layoutFlow } from "@/lib/flowLayout";
import type { Flow, FlowStep, RunItem, StepView } from "@/types/ipc";

const requests: StepView[] = [
  {
    path: "t/client.yml",
    file: "client.yml",
    name: "Créer un client",
    method: "POST",
    url: "{{baseUrl}}/customers",
    extractions: ["customerId"],
    invalid: false,
    protocol: "http",
  },
  {
    path: "t/refus.yml",
    file: "refus.yml",
    name: "Refus attendu",
    method: "GET",
    url: "{{baseUrl}}/orders/{{order.id}}",
    extractions: [],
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

  it("4.2-a : la marque d'une requête porte son code HTTP et sa durée", () => {
    expect(runMark(item({}))?.text).toBe("✓ 201 · 88 ms");
    expect(runMark(item({ status: "failed", httpStatus: 500, durationMs: 1200 }))?.text).toBe(
      "✕ 500 · 1,2 s",
    );
    expect(runMark(item({ status: "error", httpStatus: null, durationMs: null }))?.text).toBe("✕");
    expect(runMark(item({ kind: "condition", detail: "oui" }))?.text).toBe("✓ oui");
  });

  it("PT2 : dans la liste, une marque reste courte ; ce qu'une étape écrit se lit à sa droite", () => {
    const played = { httpStatus: null, durationMs: 20 };
    const batch = { ...played, kind: "nature" as const, detail: "Code de sortie 0 · 20 ms\nfini" };
    expect(stepMark(item(batch), null)).toEqual({ text: "✓ 20 ms", tone: "ok" });
    expect(stepMark(item({ ...batch, status: "failed" }), null)).toEqual({ text: "✕", tone: "ko" });
    const script = { ...played, kind: "script" as const, detail: "total calculé : 42" };
    expect(stepMark(item(script), null)?.text).toBe("✓ 20 ms");
    expect(stepMark(item({ ...script, status: "failed" }), null)?.text).toBe("✕");
    // Dans le navigateur : l'action où l'étape s'est arrêtée.
    const ui = { ...played, kind: "ui" as const, status: "failed" as const };
    expect(stepMark(item({ ...ui, detail: "1/3 actions" }), null)?.text).toBe("✕ 1/3");
    expect(stepMark(item({ ...ui, detail: "0/1 action" }), null)?.text).toBe("✕ 0/1");
    // Ce qui tient en un mot reste écrit : la branche suivie, les tours, les étapes d'un test joué.
    const short = { ...played, kind: "condition" as const, detail: "oui" };
    expect(stepMark(item(short), null)?.text).toBe("✓ oui");
    expect(stepMark(item({ ...short, kind: "test", detail: "3/3" }), null)?.text).toBe("✓ 3/3");
  });
});

describe("aide d'une étape, derrière « ? » (docs/plan-meme-barre.md, R8)", () => {
  it("dit ce que ses champs ne disent pas ; rien quand ils suffisent", () => {
    expect(stepHelp(stepAt(1))).toContain("vars.nom lit une variable du test");
    expect(stepHelp(stepAt(0))).toBeNull();
  });

  it("d'un script encore à réécrire, rien : la page propose sa réécriture", () => {
    const script: FlowStep = { id: "j", name: "Calcul", kind: "script", code: "" };
    expect(stepHelp(script)).toBe("Le script s'exécute sans disque ni réseau, 2 s au plus.");
    const rewrite = { language: "groovy", code: "", targets: {} };
    expect(stepHelp({ ...script, rewrite })).toBeNull();
  });
});

describe("requête dont personne n'a encore écrit l'adresse (PT7)", () => {
  it("attend une opération, HTTP ou SOAP seulement", () => {
    expect(awaitsOperation({ protocol: "http", url: "" })).toBe(true);
    expect(awaitsOperation({ protocol: "http", url: "{{baseUrl}}/ " })).toBe(true);
    expect(awaitsOperation({ protocol: "soap", url: "{{baseUrl}}" })).toBe(true);
    expect(awaitsOperation({ protocol: "http", url: "{{baseUrl}}/orders" })).toBe(false);
    expect(awaitsOperation({ protocol: "http", url: "{{autreUrl}}/" })).toBe(false);
    expect(awaitsOperation({ protocol: "graphql", url: "{{baseUrl}}/" })).toBe(false);
    expect(awaitsOperation({ protocol: "websocket", url: "{{baseUrl}}" })).toBe(false);
  });
});

describe("disposition du schéma (4.3-b)", () => {
  it("garde le chemin principal en colonne, la branche « non » à côté, chaque fin dessous", () => {
    const layout = layoutFlow(FLOW);
    const node = (id: string) => layout.nodes.find((n) => n.id === id);
    expect(node("s1")?.x).toBe(node("w")?.x);
    expect(node("r")?.x).toBeGreaterThan(node("w")?.x ?? 0);
    expect(node("r")?.y).toBe(node("w")?.y);
    expect(node("end")?.y).toBeGreaterThan(node("w")?.y ?? 0);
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
    // Le retour et son libellé tiennent à gauche du schéma.
    expect(back?.tag[0]).toBeGreaterThan(24);
  });

  /** Étape requête qui va à `next` (par défaut, à la suivante). */
  const request = (id: string, next?: string): Flow["steps"][number] => ({
    id,
    name: id,
    kind: "request",
    file: `${id}.yml`,
    ...(next === undefined ? {} : { next }),
  });
  const condition = (id: string, otherwise: string): Flow["steps"][number] => ({
    id,
    name: id,
    kind: "condition",
    check: { target: "status", operator: "equals", value: 201 },
    otherwise,
  });
  /** Case de chaque nœud, en abscisse et ordonnée. */
  const places = (steps: Flow["steps"]) =>
    Object.fromEntries(
      layoutFlow({ onFailure: "stop", steps }).nodes.map((n) => [n.id, [n.x, n.y] as const]),
    );

  it("met une étape où deux branches se rejoignent sous les deux", () => {
    const at = places([
      condition("c", "non"),
      request("oui", "suite"),
      request("suite", "end"),
      request("non", "suite"),
    ]);
    expect(at["non"]?.[1]).toBe(at["oui"]?.[1]);
    expect(at["suite"]?.[1]).toBeGreaterThan(at["non"]?.[1] ?? 0);
    expect(at["suite"]?.[0]).toBe(at["oui"]?.[0]);
  });

  /** Nœuds et liens d'un schéma, par identifiant d'étape et par libellé. */
  const drawn = (steps: Flow["steps"]) => {
    const layout = layoutFlow({ onFailure: "stop", steps });
    return {
      width: layout.width,
      node: (id: string) => {
        const found = layout.nodes.find((n) => n.id === id);
        if (!found) throw new Error(`nœud ${id} absent`);
        return found;
      },
      edge: (from: string, label: string) => {
        const found = layout.edges.find((e) => e.from === from && e.label === label);
        if (!found) throw new Error(`lien « ${label} » de ${from} absent`);
        return found;
      },
    };
  };

  it("fait passer à droite de sa colonne un « non » qui y redescend, sans couvrir d'étape ni le « oui »", () => {
    // Une condition qu'on vient d'insérer : ses deux branches mènent à l'étape suivante.
    const { node, edge, width } = drawn([
      condition("c", "s"),
      condition("d", "end"),
      request("s", "end"),
    ]);
    const right = node("c").x + node("c").w;
    for (const from of ["c", "d"]) {
      const no = edge(from, "non");
      // Ni le trait, ni son libellé, ni son « + » ne passent sur une étape ou sur le « oui ».
      for (const [x] of [...no.points.slice(1, -1), no.tag, no.mid])
        expect(x).toBeGreaterThan(right);
      expect(edge(from, "oui").mid[0]).toBeLessThan(right);
      expect(no.tag[0] + 16).toBeLessThanOrEqual(width);
    }
    // Deux traits qui se croisent ne se confondent pas.
    expect(edge("c", "non").mid[0]).not.toBe(edge("d", "non").mid[0]);
    expect(edge("c", "non").points.at(-1)?.[1]).toBe(node("s").y + node("s").h / 2);
  });

  it("garde l'ordre des étapes quand une branche revient à la première", () => {
    // Redemander tant que la réponse n'est pas bonne.
    const at = places([
      request("demander"),
      condition("prête ?", "patienter"),
      request("lire", "end"),
      request("patienter", "demander"),
    ]);
    const row = (id: string) => at[id]?.[1] ?? 0;
    expect(row("demander")).toBeLessThan(row("prête ?"));
    expect(row("prête ?")).toBeLessThan(row("lire"));
    expect(row("patienter")).toBe(row("lire"));
  });

  it("fait partir un « non » du côté où il mène, et arriver sous une étape d'avant", () => {
    // « d » est la branche de droite ; son « non » revient à « m », dans la colonne principale.
    const back = drawn([
      condition("c", "d"),
      request("m", "end"),
      condition("d", "m"),
      request("x", "fail"),
    ]);
    expect(back.edge("c", "non").points[0]?.[0]).toBe(back.node("c").x + back.node("c").w);
    expect(back.edge("d", "non").points[0]?.[0]).toBe(back.node("d").x);
    // Ici il remonte à « c », qui l'a précédée : il arrive par-dessous, sans traverser son nœud.
    const up = drawn([condition("c", "d"), request("m", "end"), condition("d", "c")]);
    expect(up.edge("d", "non").points.at(-1)?.[1]).toBe(up.node("c").y + up.node("c").h);
  });

  it("ne superpose jamais deux nœuds, même si l'enchaînement tourne en rond ou laisse une étape libre", () => {
    const at = places([
      condition("c1", "x"),
      condition("c2", "x"),
      request("a", "c1"),
      request("x", "y"),
      request("libre"),
      request("y", "fail"),
    ]);
    const cells = Object.values(at).map(([x, y]) => `${String(x)}:${String(y)}`);
    expect(new Set(cells).size).toBe(cells.length);
    expect(Object.keys(at)).toEqual(["start", "c1", "c2", "a", "x", "libre", "y", "fail"]);
  });
});
