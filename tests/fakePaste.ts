/**
 * Faux cœur du test créé d'après une adresse ou une commande cURL collée (PA3) : mêmes noms et mêmes
 * refus que le cœur (`tree/paste.rs`, `workbench/paste.rs`), qui porte les règles.
 */
import type { CommandError, HttpMethod, PastedTest } from "@/types/ipc";

import { detect } from "./fakeSteps";
import { createdRequest, type FakeWorkbench } from "./fakeWorkbench";

const METHODS = ["GET", "POST", "PUT", "PATCH", "DELETE", "HEAD", "OPTIONS"];

function refuse(message: string): never {
  throw { kind: "invalidRequest", message } satisfies CommandError;
}

/** `https://…`, où des variables peuvent tenir une place, ou `{{baseUrl}}/…`. */
function isAddress(text: string): boolean {
  const plain = text.replace(/^\{\{[^}]*\}\}/, "http://x").replace(/\{\{[^}]*\}\}/g, "1");
  return /^https?:\/\/[^\s/]\S*$/i.test(plain);
}

/** « GET orders 42 » : la méthode et le chemin de l'adresse, ou son serveur. */
function nameOf(method: string, url: string): string {
  const address = url.replace(/[?#].*$/, "");
  const path = address.replace(/^(\{\{[^}]*\}\}|[a-z]+:\/\/[^/]*)/i, "");
  const place = path.replaceAll("/", "") === "" ? address.replace(/^[a-z]+:\/\//i, "") : path;
  const words = place.replaceAll("{{", "{").replaceAll("}}", "}").split(/[/:]+/).filter(Boolean);
  return [method, ...words].join(" ");
}

function freeName(wb: FakeWorkbench, name: string): string {
  let free = name;
  for (let n = 2; wb.folders.has(free); n += 1) free = `${name} ${String(n)}`;
  return free;
}

function createFromText(wb: FakeWorkbench, input: string, environment: string): PastedTest {
  const text = input.trim();
  if (text === "") refuse("Collez d'abord une adresse ou une commande cURL.");
  const isCurl = /^curl\s+\S/.test(text);
  const curl = isCurl ? detect(text) : null;
  if (isCurl && curl === null)
    refuse("Commande cURL illisible : la commande ne donne aucune adresse.");
  const [first = "", ...rest] = text.split(/\s+/);
  const withMethod = rest.length > 0 && METHODS.includes(first.toUpperCase());
  const method = curl?.values.method ?? (withMethod ? first.toUpperCase() : "GET");
  const url = curl?.subject ?? (withMethod ? rest.join(" ") : text);
  if (!isAddress(url)) {
    if (isCurl) refuse(`Commande cURL illisible : « ${url} » n'est pas une adresse complète.`);
    const quoted = text.length > 60 ? `${text.slice(0, 60).trimEnd()}…` : text;
    refuse(`« ${quoted} » n'est ni une adresse complète (https://…) ni une commande cURL.`);
  }
  if (!METHODS.includes(method))
    refuse(`Arnod n'envoie pas la méthode « ${method} » de cette commande cURL.`);

  const folder = freeName(wb, nameOf(method, url));
  const step = `${folder}/${nameOf(method, url).toLowerCase().replaceAll(" ", "-")}.yml`;
  const request = createdRequest(nameOf(method, url), {
    seq: 1,
    method: method as HttpMethod,
    url,
    headers: (curl?.values.headers ?? "")
      .split("\n")
      .filter((line) => line !== "")
      .map((line) => ({
        name: line.slice(0, line.indexOf(":")),
        value: line.slice(line.indexOf(":") + 1).trim(),
        enabled: true,
        kind: "query" as const,
        description: "",
      })),
  });
  const body = curl?.values.body;
  if (body !== undefined) {
    request.body = {
      kind: curl?.values.bodyType === "JSON" ? "json" : "text",
      variants: [{ title: "", content: body, form: [], parts: [], file: "", contentType: "" }],
      selected: 0,
      other: "",
    };
  }
  // Une étape qui vise le projet hérite de son authentification, sauf si elle porte la sienne.
  const identified = request.headers.some((h) => /^(authorization|cookie)$/i.test(h.name));
  if (identified || !url.startsWith("{{")) request.auth.type = "none";

  const secrets = (curl?.curl?.secrets ?? []).map(({ name, header }) => ({ name, header }));
  const locals = wb.envs.find((env) => env.name === environment)?.locals;
  for (const { name } of secrets) if (locals && !locals.includes(name)) locals.push(name);
  wb.folders.add(folder);
  wb.requests.set(step, request);
  return { folder, step, secrets, ignored: curl?.curl?.ignored ?? [] };
}

/** Commande `tree_create_from_text` ; `undefined` si `cmd` est une autre commande. */
export function handlePaste(
  wb: FakeWorkbench,
  cmd: string,
  args: Record<string, unknown>,
): PastedTest | undefined {
  if (cmd !== "tree_create_from_text") return undefined;
  return createFromText(wb, String(args.text), String(args.environment));
}
