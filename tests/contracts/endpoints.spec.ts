/**
 * Endpoints d'un contrat dans sa page (docs/plan-contrat-une-page.md, CO2, CO4, CO9, CO10) : lignes,
 * endpoint montré par défaut, groupes, filtre et marques (`lib/endpoints`, pur).
 */
import { describe, expect, it } from "vitest";

import {
  changeFlags,
  creatable,
  defaultEndpoint,
  endpointFlags,
  endpointGroups,
  endpointRef,
  endpointRows,
  findEndpoint,
  isMain,
  specLabel,
  type EndpointFacts,
  type EndpointRow,
} from "@/lib/endpoints";
import type { StepMark } from "@/lib/flow";
import type { ContractView, EndpointChange, LinkedView, OperationView } from "@/types/ipc";

function linked(path: string, name: string): LinkedView {
  return { path, name, method: "GET", examples: [] };
}

function operation(
  key: string,
  requests: LinkedView[] = [],
  more: Partial<OperationView> = {},
): OperationView {
  const [method = "GET", path = "/"] = key.split(" ");
  return {
    key,
    method,
    path,
    summary: `Résumé de ${key}`,
    operationId: null,
    tag: null,
    deprecated: false,
    supported: true,
    externalRefs: false,
    requests,
    ...more,
  };
}

function contract(operations: OperationView[], more: Partial<ContractView> = {}): ContractView {
  return {
    deduced: false,
    path: "contracts/boutique.yaml",
    name: "Boutique",
    version: "1.0.0",
    kind: "openApi3",
    specVersion: "3.0.3",
    description: null,
    servers: [],
    error: null,
    source: "",
    operations,
    orphans: [],
    ...more,
  };
}

const NOTHING: EndpointFacts = { nameOf: () => null, markOf: () => null, removed: [] };
const OK: StepMark = { text: "✓ 200", tone: "ok" };
const KO: StepMark = { text: "✕ 409", tone: "ko" };

const LISTER = linked("Boutique/lister.yml", "Lister");
const PAGE_2 = linked("Boutique/page-2.yml", "Page 2");

/** Deux requêtes sur GET /orders, aucune sur POST /orders ni sur TRACE /orders. */
const ORDERS = contract(
  [
    operation("GET /orders", [LISTER, PAGE_2], { tag: "commandes" }),
    operation("POST /orders", [], { tag: "commandes" }),
    operation("TRACE /orders", [], { tag: "commandes", supported: false }),
  ],
  {
    orphans: [
      { operation: "DELETE /orders/{id}", path: "Boutique/ancienne.yml", name: "Ancienne" },
      { operation: "AnnulerCommande", path: "Boutique/soap.yml", name: "Annuler" },
    ],
  },
);

/** Identité des lignes. */
function ids(rows: readonly EndpointRow[]): string[] {
  return rows.map((row) => row.id);
}

describe("lignes d'un contrat (CO2, CO4)", () => {
  it("suit l'ordre du contrat ; les requêtes sans opération viennent à la fin", () => {
    const rows = endpointRows(ORDERS, NOTHING);
    expect(rows.map((r) => [r.kind, r.id, r.path, r.name, r.method, r.route])).toEqual([
      ["endpoint", "GET /orders", "Boutique/lister.yml", "Lister", "GET", "/orders"],
      // L'autre requête de l'opération la suit, sous sa propre identité.
      ["endpoint", "Boutique/page-2.yml", "Boutique/page-2.yml", "Page 2", "GET", "/orders"],
      ["missing", "POST /orders", null, "Résumé de POST /orders", "POST", "/orders"],
      ["missing", "TRACE /orders", null, "Résumé de TRACE /orders", "TRACE", "/orders"],
      [
        "orphan",
        "Boutique/ancienne.yml",
        "Boutique/ancienne.yml",
        "Ancienne",
        "DELETE",
        "/orders/{id}",
      ],
      // Opération d'un WSDL : son nom seul, sans méthode à en tirer.
      ["orphan", "Boutique/soap.yml", "Boutique/soap.yml", "Annuler", null, "AnnulerCommande"],
    ]);
    expect(rows.filter(isMain).map((r) => r.id)).toEqual([
      "GET /orders",
      "POST /orders",
      "TRACE /orders",
    ]);
  });

  it("prend le nom en cours de saisie et le dernier résultat ; sans résumé, l'identifiant", () => {
    const rows = endpointRows(
      contract([
        operation("GET /orders", [LISTER]),
        operation("GET /a", [], { summary: null, operationId: "listA" }),
        operation("GET /b", [], { summary: null }),
      ]),
      {
        nameOf: (path) => (path === LISTER.path ? "Lister les commandes" : null),
        markOf: (path) => (path === LISTER.path ? OK : null),
        removed: [],
      },
    );
    expect(rows.map((r) => [r.name, r.mark])).toEqual([
      ["Lister les commandes", OK],
      ["listA", null],
      ["GET /b", null],
    ]);
  });

  it("garde une requête supprimée hors d'Arnod dont le brouillon attend une décision (CO12)", () => {
    const removed = [
      { path: "Boutique/creer.yml", name: "Créer" },
      // Encore liée : déjà dans la liste.
      { path: LISTER.path, name: "Lister" },
    ];
    const rows = endpointRows(ORDERS, { ...NOTHING, removed });
    expect(rows.filter((r) => r.kind === "removed").map((r) => [r.path, r.name, r.route])).toEqual([
      ["Boutique/creer.yml", "Créer", "Supprimée hors d'Arnod"],
    ]);
  });

  it("ne propose de créer que ce qu'Arnod sait envoyer", () => {
    expect(creatable(endpointRows(ORDERS, NOTHING))).toEqual(["POST /orders"]);
  });
});

describe("endpoint montré (R1, R5)", () => {
  it("se retrouve par sa requête ou, sans requête, par la clé de son opération", () => {
    const rows = endpointRows(ORDERS, NOTHING);
    for (const row of rows) expect(findEndpoint(rows, endpointRef(row))).toBe(row);
    expect(rows.slice(1, 3).map(endpointRef)).toEqual([
      { kind: "request", path: "Boutique/page-2.yml" },
      { kind: "other", id: "POST /orders" },
    ]);
    // L'opération a reçu sa requête depuis : sa clé la désigne encore.
    expect(findEndpoint(rows, { kind: "other", id: "GET /orders" })?.path).toBe(LISTER.path);
    expect(findEndpoint(rows, { kind: "request", path: "Boutique/partie.yml" })).toBeNull();
  });

  it("par défaut : la première en échec, sinon la première qui a une requête", () => {
    const view = contract([
      operation("GET /sans"),
      operation("GET /orders", [LISTER]),
      operation("GET /page", [PAGE_2]),
    ]);
    const marked = (path: string | null): EndpointRow[] =>
      endpointRows(view, { ...NOTHING, markOf: (p) => (p === path ? KO : OK) });
    expect(defaultEndpoint(marked(PAGE_2.path))?.path).toBe(PAGE_2.path);
    expect(defaultEndpoint(marked(null))?.path).toBe(LISTER.path);
  });

  it("aucune requête : aucun endpoint, la page propose de les créer, s'il y en a à créer", () => {
    expect(defaultEndpoint(endpointRows(contract([operation("GET /a")]), NOTHING))).toBeNull();
    const refused = endpointRows(
      contract([operation("TRACE /a", [], { supported: false })]),
      NOTHING,
    );
    expect(defaultEndpoint(refused)?.id).toBe("TRACE /a");
    expect(defaultEndpoint([])).toBeNull();
  });
});

describe("groupes et filtre (CO2, CO10)", () => {
  const view = contract(
    [
      operation("GET /products", [], { tag: "catalogue", summary: "Lister les produits" }),
      operation("GET /orders", [LISTER], { tag: "commandes", summary: "Lister les commandes" }),
      operation("POST /orders", [], { tag: "commandes", summary: "Créer une commande" }),
      operation("GET /health", [], { summary: null, operationId: "santé" }),
    ],
    { orphans: [{ operation: "GET /vieux", path: "Boutique/vieux.yml", name: "Vieux" }] },
  );
  const rows = endpointRows(view, NOTHING);
  const titles = (text = ""): [string | null, string[]][] =>
    endpointGroups(rows, text).map((group) => [group.title, ids(group.rows)]);

  it("titre les tags quand il y en a plusieurs, « Hors contrat » toujours", () => {
    expect(titles()).toEqual([
      ["catalogue", ["GET /products"]],
      ["commandes", ["GET /orders", "POST /orders"]],
      ["Sans tag", ["GET /health"]],
      ["Hors contrat", ["Boutique/vieux.yml"]],
    ]);
    const single = endpointRows(ORDERS, NOTHING);
    expect(endpointGroups(single).map((group) => group.title)).toEqual([null, "Hors contrat"]);
  });

  it("un tag repris plus loin dans le contrat garde un seul groupe", () => {
    const split = contract([
      operation("GET /a", [], { tag: "a" }),
      operation("GET /b", [], { tag: "b" }),
      operation("PUT /a", [], { tag: "a" }),
    ]);
    expect(endpointGroups(endpointRows(split, NOTHING)).map((g) => ids(g.rows))).toEqual([
      ["GET /a", "PUT /a"],
      ["GET /b"],
    ]);
  });

  it("filtre par nom, chemin, résumé, identifiant, méthode en capitales et #tag", () => {
    expect(titles("creer")).toEqual([["commandes", ["POST /orders"]]]);
    expect(titles("/orders").flatMap(([, found]) => found)).toEqual([
      "GET /orders",
      "POST /orders",
    ]);
    expect(titles("SANTE").flatMap(([, found]) => found)).toEqual(["GET /health"]);
    expect(titles("GET #comm")).toEqual([["commandes", ["GET /orders"]]]);
    expect(titles("lister #catalogue")).toEqual([["catalogue", ["GET /products"]]]);
    expect(titles("introuvable")).toEqual([]);
  });
});

describe("marques d'une ligne (CO9)", () => {
  const change = (kind: EndpointChange["kind"], breaking = false): EndpointChange => ({
    key: "GET /orders",
    method: "GET",
    path: "/orders",
    summary: null,
    kind,
    breaking,
    details: [],
  });

  it("dit ce que la nouvelle version change, et si c'est cassant", () => {
    expect(changeFlags(undefined)).toEqual([]);
    expect(changeFlags(change("added"))).toEqual([{ label: "ajouté", tone: "added" }]);
    expect(changeFlags(change("modified", true))).toEqual([
      { label: "modifié", tone: "plain" },
      { label: "cassant", tone: "breaking" },
    ]);
  });

  it("ne marque que la première requête de l'opération, avec ce que le contrat en dit", () => {
    const rows = endpointRows(
      contract([operation("GET /orders", [LISTER, PAGE_2], { deprecated: true })]),
      NOTHING,
    );
    const [first, second] = rows;
    if (!first || !second) throw new Error("lignes absentes");
    expect(endpointFlags(first, change("modified")).map((flag) => flag.label)).toEqual([
      "obsolète",
      "modifié",
    ]);
    expect(endpointFlags(second, change("modified"))).toEqual([]);
  });
});

it("dit le format du contrat, rien s'il est illisible", () => {
  expect(specLabel(contract([]))).toBe("OpenAPI 3.0.3");
  expect(specLabel(contract([], { kind: "swagger2", specVersion: "2.0" }))).toBe("Swagger 2.0");
  expect(specLabel(contract([], { kind: "wsdl", specVersion: "1.1" }))).toBe("WSDL 1.1");
  expect(specLabel(contract([], { kind: null, specVersion: "" }))).toBe("");
});
