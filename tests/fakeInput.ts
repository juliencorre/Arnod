/**
 * Faux cœur de la saisie (docs/plan-mvp-b-saisie-curl.md) : variables connues et inconnues,
 * en-têtes ajoutés, listes en texte et copie en cURL, en version simplifiée (le vrai
 * comportement est testé côté Rust).
 */
import type {
  ClearSecret,
  AddedHeader,
  CurlCopy,
  DynamicValue,
  KnownVariable,
  Pair,
  PairsFormat,
  PairsText,
  RequestDoc,
  RequestInput,
  TextError,
  VariableSource,
} from "@/types/ipc";

import { testView, type FakeWorkbench } from "./fakeWorkbench";

/** Remplace chaque `{{nom}}` d'un texte (lecture linéaire, sans expression régulière). */
function eachVariable(text: string, replace: (name: string, all: string) => string): string {
  let out = "";
  let from = 0;
  for (;;) {
    const start = text.indexOf("{{", from);
    const end = start < 0 ? -1 : text.indexOf("}}", start + 2);
    if (end < 0) return out + text.slice(from);
    const all = text.slice(start, end + 2);
    out += text.slice(from, start) + replace(text.slice(start + 2, end).trim(), all);
    from = end + 2;
  }
}

/** Noms des `{{…}}` d'un texte. */
function names(text: string): string[] {
  const found: string[] = [];
  eachVariable(text, (name, all) => {
    found.push(name);
    return all;
  });
  return found;
}

function used(request: RequestDoc): string[] {
  const texts = [
    request.url,
    ...request.params.filter((p) => p.enabled).flatMap((p) => [p.name, p.value]),
    ...request.headers.filter((p) => p.enabled).flatMap((p) => [p.name, p.value]),
    request.auth.token,
    request.auth.username,
    request.auth.password,
    ...request.body.variants.map((v) => v.content),
  ];
  return [...new Set(texts.flatMap(names))].filter((n) => n !== "" && !n.startsWith("$"));
}

function added(request: RequestDoc): AddedHeader[] {
  const written = new Set(
    request.headers.filter((h) => h.enabled).map((h) => h.name.toLowerCase()),
  );
  const list: AddedHeader[] = [];
  if (request.auth.type === "bearer") {
    list.push({ name: "Authorization", value: "Bearer ••••", origin: "auth", source: null });
  }
  const push = (name: string, value: string, origin: AddedHeader["origin"]): void => {
    if (!written.has(name.toLowerCase())) list.push({ name, value, origin, source: null });
  };
  if (request.body.kind === "json") push("Content-Type", "application/json", "body");
  push("User-Agent", "Arnod/0.0.2", "client");
  push("Accept", "*/*", "client");
  if (request.body.kind !== "none") push("Content-Length", "calculé à l'envoi", "client");
  push("Host", "recette.boutique.dev", "client");
  return list;
}

function toText(pairs: Pair[], format: PairsFormat): string {
  return pairs
    .map((p) => {
      const line = format === "header" ? `${p.name}: ${p.value}` : `${p.name}=${p.value}`;
      return p.enabled ? line : `# ${line}`;
    })
    .join("\n");
}

function fromText(text: string, format: PairsFormat, previous: Pair[]): PairsText {
  const pairs: Pair[] = [];
  const errors: TextError[] = [];
  text.split("\n").forEach((raw, index) => {
    let line = raw.trim();
    if (line === "") return;
    const enabled = !line.startsWith("#");
    if (!enabled) line = line.replace(/^#+\s*/, "");
    const at = format === "header" ? line.indexOf(":") : line.search(/[=:]/);
    if (at < 0 && format === "header") {
      errors.push({
        line: index + 1,
        message: `Ligne ${String(index + 1)} : « : » manquant entre le nom et la valeur.`,
      });
      return;
    }
    const name = (at < 0 ? line : line.slice(0, at)).trim();
    const value = at < 0 ? "" : line.slice(at + 1).trim();
    const description = previous.find((p) => p.name === name)?.description ?? "";
    pairs.push({ name, value, enabled, kind: "query", description });
  });
  return { pairs, errors };
}

/** Commande cURL simplifiée : variables de l'environnement résolues, jeton en `$TOKEN`. */
function curl(wb: FakeWorkbench, request: RequestDoc): CurlCopy {
  const env = wb.envs.find((e) => e.name === wb.active);
  const resolve = (text: string): string =>
    eachVariable(text, (name, all) => {
      if (env?.locals.includes(name)) return `$${name.toUpperCase()}`;
      return env?.variables.find((v) => v.name === name)?.value ?? all;
    });
  const quote = (text: string): string => (text.includes("$") ? `"${text}"` : `'${text}'`);
  const lines = [`curl -X ${request.method} '${resolve(request.url)}'`];
  for (const h of [...request.headers.filter((p) => p.enabled), ...request.inherited.headers]) {
    lines.push(`-H ${quote(`${h.name}: ${resolve(h.value)}`)}`);
  }
  if (request.auth.type === "bearer") lines.push(`-H "Authorization: Bearer $TOKEN"`);
  const content = request.body.variants[request.body.selected]?.content ?? "";
  if (request.body.kind !== "none" && content !== "") lines.push(`--data '${content}'`);
  return { command: lines.join(" \\\n  "), environment: wb.active };
}

/** Variables extraites par les étapes d'avant de son test, comme `tree::extracted_before`. */
function extractedBefore(wb: FakeWorkbench, path: unknown): string[] {
  const at = typeof path === "string" ? path.lastIndexOf("/") : -1;
  if (typeof path !== "string" || at < 0 || !wb.requests.has(path)) return [];
  const { flow, steps, info } = testView(wb, path.slice(0, at));
  const file = path.slice(at + 1);
  const step = steps.some((s) => s.path === path)
    ? flow.steps.find((s) => s.kind === "request" && s.file === file)
    : undefined;
  return (info.find((i) => i.id === step?.id)?.available ?? []).map((value) => value.name);
}

/** Commandes du lot B ; `undefined` si `cmd` n'en est pas une. */
export function handleInput(
  wb: FakeWorkbench,
  cmd: string,
  args: Record<string, unknown>,
): unknown {
  switch (cmd) {
    case "request_input": {
      const request = args.request as RequestDoc;
      const environment = String(args.environment);
      const env = wb.envs.find((e) => e.name === environment);
      // V4 : les colonnes du jeu de données de la requête sont ses variables (R12).
      const columns =
        request.data && typeof args.path === "string"
          ? (wb.datasets.get(args.path)?.columns ?? [])
          : [];
      const extracted = extractedBefore(wb, args.path);
      const known = [
        ...(env?.variables.map((v) => v.name) ?? []),
        ...(env?.locals ?? []),
        ...extracted,
        ...columns,
      ];
      const unknown = used(request)
        .filter((name) => !known.includes(name))
        .map((name) => ({
          name,
          definedIn: wb.envs
            .filter((e) => e.name !== environment)
            .flatMap((e): VariableSource[] => {
              const v = e.variables.find((x) => x.name === name);
              if (v) return [{ environment: e.name, value: v.value }];
              return e.locals.includes(name) ? [{ environment: e.name, value: null }] : [];
            }),
        }));
      // 5.1-h : partagées avec leur valeur, locales masquées (le faux cœur les tient pour secrètes).
      const variables: KnownVariable[] = [
        ...(env?.variables ?? []).map((v) => ({
          name: v.name,
          source: environment,
          value: v.value,
          secret: false,
        })),
        ...(env?.locals ?? []).map((name) => ({
          name,
          source: "locale",
          value: null,
          secret: true,
        })),
        ...extracted.map((name) => ({
          name,
          source: "extraite avant",
          value: null,
          secret: false,
        })),
        ...columns.map((name) => ({
          name,
          source: "jeu de données",
          value: null,
          secret: false,
        })),
      ].sort((a, b) => a.name.localeCompare(b.name));
      return {
        environment,
        known,
        variables,
        unknown,
        added: added(request),
        secrets: clearSecrets(request, known),
      } satisfies RequestInput;
    }
    case "request_curl":
      return curl(wb, args.request as RequestDoc);
    case "pairs_to_text":
      return toText(args.pairs as Pair[], args.format as PairsFormat);
    case "pairs_from_text":
      return fromText(String(args.text), args.format as PairsFormat, args.previous as Pair[]);
    case "dynamic_values":
      return FAKE_DYNAMIC_VALUES;
    default:
      return undefined;
  }
}

/** Valeurs dynamiques du faux cœur (`dynamic_values`, 5.1-h), dans l'ordre du cœur. */
export const FAKE_DYNAMIC_VALUES: DynamicValue[] = [
  {
    name: "$isoTimestamp",
    description: "Date et heure, ISO 8601",
    example: "2026-11-12T15:02:11Z",
  },
  { name: "$timestamp", description: "Secondes depuis 1970", example: "1794495731" },
  {
    name: "$randomUUID",
    description: "Identifiant unique",
    example: "7c1e2b04-5d3a-4f6e-9b21-0c8d4e7a91f3",
  },
  { name: "$date", description: "Date du jour", example: "2026-11-12" },
  { name: "$date:+3d", description: "Date décalée : +3d, -1d, +2h, +30m", example: "2026-11-15" },
  { name: "$randomInt", description: "Nombre de 0 à 1 000", example: "482" },
  { name: "$randomEmail", description: "Adresse e-mail", example: "lea.martin42@example.com" },
  { name: "$randomFirstName", description: "Prénom", example: "Léa" },
  { name: "$randomLastName", description: "Nom de famille", example: "Martin" },
];

/** Lot K (4.2-c) : secret en clair de l'authentification, nom proposé libre (règle du cœur). */
function clearSecrets(request: RequestDoc, known: string[]): ClearSecret[] {
  const auth = request.auth;
  const found: [string, string, string, string] | null =
    auth.type === "bearer"
      ? ["token", "jeton", auth.token, "token"]
      : auth.type === "basic" || auth.type === "ntlm" || auth.type === "wsse"
        ? ["password", "mot de passe", auth.password, "password"]
        : auth.type === "apiKey"
          ? ["value", "clé d'API", auth.value, "apiKey"]
          : null;
  if (!found) return [];
  const [field, label, value, base] = found;
  if (value.trim() === "" || value.includes("{{")) return [];
  let suggested = base;
  for (let n = 2; known.some((k) => k.toLowerCase() === suggested.toLowerCase()); n++) {
    suggested = `${base}${String(n)}`;
  }
  return [{ field, label, suggested }];
}
