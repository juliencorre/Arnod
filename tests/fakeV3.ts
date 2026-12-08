/**
 * Faux cœur de la V3 (docs/plan-v3.md) : fichiers d'un corps (lot B). Tailles et chemins comme
 * `request::upload` : un fichier choisi ou déposé est rangé dans `fichiers/` du projet.
 */
import type { BodyFile, CommandError, GraphqlSchema, GraphqlSuggestion } from "@/types/ipc";

export interface FakeUploads {
  /** Lot A : schémas GraphQL gardés, par projet et adresse écrite. */
  schemas: Map<string, GraphqlSchema>;
  /** Lot A : schéma rendu par la prochaine introspection, ou le refus du serveur. */
  nextSchema: GraphqlSchema | string;
  /** Fichiers présents dans le projet, par chemin, avec leur taille. */
  sizes: Map<string, number>;
  /** Prochain fichier rendu par « Choisir… » ; `null` : l'utilisateur annule. */
  nextPick: { name: string; size: number } | null;
}

const field = (
  name: string,
  typeLabel: string,
  args: GraphqlSchema["types"][0]["fields"] = [],
) => ({
  name,
  typeLabel,
  typeName: typeLabel.replace(/[[\]!]/g, ""),
  description: "",
  args,
});

/** Schéma de la boutique : `order(id)`, `orders`, et les champs d'une commande. */
export function boutiqueSchema(url = "{{baseUrl}}/graphql", types = 42): GraphqlSchema {
  const known = [
    {
      name: "Query",
      kind: "OBJECT",
      fields: [field("order", "Order", [field("id", "ID!")]), field("orders", "[Order!]!")],
    },
    {
      name: "Order",
      kind: "OBJECT",
      fields: [
        field("id", "ID!"),
        field("items", "[Item!]!"),
        field("status", "String!"),
        field("total", "Float"),
      ],
    },
    { name: "Item", kind: "OBJECT", fields: [field("sku", "String!"), field("qty", "Int!")] },
  ];
  const filler = Array.from({ length: Math.max(0, types - known.length) }, (_, i) => ({
    name: `Type${String(i)}`,
    kind: "SCALAR",
    fields: [],
  }));
  return {
    url,
    queryType: "Query",
    mutationType: null,
    subscriptionType: null,
    types: [...known, ...filler],
    readAt: 0,
  };
}

/** Propositions comme `graphql::suggest`, simplifiées : type d'après la profondeur des `{`. */
function suggest(schema: GraphqlSchema, query: string, cursor: number): GraphqlSuggestion[] {
  const text = Array.from(query).slice(0, cursor).join("");
  const prefix = /[A-Za-z0-9_]*$/.exec(text)?.[0] ?? "";
  const open = text.lastIndexOf("(") > text.lastIndexOf(")");
  const depth = Array.from(text).reduce((d, c) => d + (c === "{" ? 1 : c === "}" ? -1 : 0), 0);
  const type = (name: string) => schema.types.find((t) => t.name === name);
  const keep = (name: string) =>
    name.toLowerCase().startsWith(prefix.toLowerCase()) && name !== prefix;
  if (open) {
    return (type("Query")?.fields.find((f) => f.name === "order")?.args ?? [])
      .filter((a) => keep(a.name))
      .map((a) => ({
        insert: `${a.name}: `,
        detail: a.typeLabel,
        kind: "argument",
        description: "",
      }));
  }
  if (depth < 1) return [];
  const current = depth === 1 ? type("Query") : depth === 2 ? type("Order") : type("Item");
  return (current?.fields ?? [])
    .filter((f) => keep(f.name))
    .map((f) => ({ insert: f.name, detail: f.typeLabel, kind: "field", description: "" }));
}

export function newUploads(): FakeUploads {
  return {
    schemas: new Map(),
    nextSchema: boutiqueSchema(),
    sizes: new Map([["fichiers/facture-test.pdf", 84 * 1024]]),
    nextPick: { name: "facture-test.pdf", size: 84 * 1024 },
  };
}

function sizeLabel(bytes: number): string {
  if (bytes < 1024) return `${String(bytes)} o`;
  if (bytes < 1024 * 1024) return `${String(Math.ceil(bytes / 1024))} Ko`;
  const tenths = Math.ceil((bytes * 10) / (1024 * 1024));
  return tenths % 10 === 0
    ? `${String(tenths / 10)} Mo`
    : `${String(Math.floor(tenths / 10))},${String(tenths % 10)} Mo`;
}

const TYPES: Record<string, string> = {
  pdf: "application/pdf",
  png: "image/png",
  csv: "text/csv",
  json: "application/json",
};

export function describe(up: FakeUploads, path: string): BodyFile {
  const name = path.split("/").pop() ?? path;
  const size = up.sizes.get(path);
  const ext = name.includes(".") ? (name.split(".").pop() ?? "").toLowerCase() : "";
  return {
    path,
    name,
    ...(size === undefined ? {} : { size }),
    sizeLabel: size === undefined ? "" : sizeLabel(size),
    outside: path.startsWith("/") || path.startsWith(".."),
    contentType: TYPES[ext] ?? "application/octet-stream",
  };
}

/** Répond aux commandes de la V3 ; `undefined` pour une autre commande. */
export function handleV3(up: FakeUploads, cmd: string, args: Record<string, unknown>): unknown {
  switch (cmd) {
    case "body_files":
      return (args.paths as string[]).map((p) => describe(up, p));
    case "body_file_pick": {
      if (!up.nextPick) return null;
      const path = `fichiers/${up.nextPick.name}`;
      up.sizes.set(path, up.nextPick.size);
      return describe(up, path);
    }
    case "body_file_drop": {
      const name = String(args.name).split(/[\\/]/).pop() ?? "fichier";
      const path = `fichiers/${name}`;
      up.sizes.set(path, (args.content as number[]).length);
      return describe(up, path);
    }
    case "graphql_schema":
      return up.schemas.get(`${String(args.project)}\n${String(args.url)}`) ?? null;
    case "graphql_introspect": {
      if (typeof up.nextSchema === "string") {
        throw { kind: "invalidRequest", message: up.nextSchema } satisfies CommandError;
      }
      const request = args.request as { url: string };
      const schema = { ...up.nextSchema, url: request.url };
      up.schemas.set(`${String(args.project)}\n${request.url}`, schema);
      return schema;
    }
    case "graphql_suggest": {
      const schema = up.schemas.get(`${String(args.project)}\n${String(args.url)}`);
      if (!schema) return [];
      return suggest(schema, String(args.query), Number(args.cursor));
    }
    default:
      return undefined;
  }
}
