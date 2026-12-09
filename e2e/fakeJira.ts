/**
 * Faux Jira des e2e (V7 lot E2, AN3) : l'API REST v2 que lit Arnod (`recette/tracker.rs`) :
 * projet, création d'un ticket, ticket avec son statut et ses commentaires, transitions et
 * commentaires. Tout est gardé en mémoire ; chaque appel exige l'authentification Basic.
 */
import { createServer, type IncomingMessage, type Server } from "node:http";
import type { AddressInfo } from "node:net";

export interface JiraComment {
  id: string;
  author: string;
  body: string;
}

export interface JiraIssue {
  key: string;
  summary: string;
  status: string;
  comments: JiraComment[];
}

export interface FakeJira {
  url: string;
  issues: Map<string, JiraIssue>;
  /** Transitions demandées, dans l'ordre (nom du statut visé). */
  transitions: string[];
  /** En-têtes Authorization reçus. */
  auth: Set<string>;
  close(): Promise<void>;
}

const STATUSES = ["À faire", "En cours", "Résolu", "Fermé", "Ne sera pas corrigé"];

async function body(request: IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = [];
  for await (const chunk of request) chunks.push(chunk as Buffer);
  const text = Buffer.concat(chunks).toString("utf8");
  return text === "" ? null : (JSON.parse(text) as unknown);
}

export async function startFakeJira(project: string, token: string): Promise<FakeJira> {
  const issues = new Map<string, JiraIssue>();
  const transitions: string[] = [];
  const auth = new Set<string>();
  let next = 1;
  let commentId = 10000;
  const expected = (user: string) => `Basic ${Buffer.from(`${user}:${token}`).toString("base64")}`;

  const server: Server = createServer((request, response) => {
    void (async () => {
      const send = (status: number, value?: unknown) => {
        response.writeHead(status, { "Content-Type": "application/json" });
        response.end(value === undefined ? "" : JSON.stringify(value));
      };
      const header = request.headers.authorization ?? "";
      auth.add(header);
      if (header !== expected("recette@acme.fr")) {
        send(401, { errorMessages: ["auth"] });
        return;
      }
      const url = new URL(request.url ?? "/", "http://jira");
      const parts = url.pathname.replace(/^\/rest\/api\/2\//, "").split("/");
      const data = (await body(request)) as Record<string, unknown> | null;
      const issue = parts[0] === "issue" && parts[1] ? issues.get(parts[1]) : undefined;

      if (request.method === "GET" && parts[0] === "project" && parts[1] === project) {
        send(200, { key: project, name: "Boutique" });
        return;
      }
      if (request.method === "POST" && parts[0] === "issue" && parts.length === 1) {
        const fields = (data?.fields ?? {}) as { summary?: string };
        const key = `${project}-${String(next++)}`;
        issues.set(key, { key, summary: fields.summary ?? "", status: "À faire", comments: [] });
        send(201, { id: String(next), key });
        return;
      }
      if (!issue) {
        send(404, { errorMessages: ["Ticket introuvable"] });
        return;
      }
      if (request.method === "GET" && parts.length === 2) {
        send(200, {
          key: issue.key,
          fields: {
            status: { name: issue.status },
            comment: {
              comments: issue.comments.map((c) => ({
                id: c.id,
                author: { displayName: c.author },
                created: "2026-12-09T10:00:00.000+0100",
                body: c.body,
              })),
            },
          },
        });
        return;
      }
      if (parts[2] === "transitions" && request.method === "GET") {
        send(200, {
          transitions: STATUSES.filter((s) => s !== issue.status).map((s, i) => ({
            id: String(11 + i),
            name: `Vers ${s}`,
            to: { name: s },
          })),
        });
        return;
      }
      if (parts[2] === "transitions" && request.method === "POST") {
        const id = ((data?.transition ?? {}) as { id?: string }).id ?? "";
        const to = STATUSES.filter((s) => s !== issue.status)[Number(id) - 11];
        if (!to) {
          send(400, { errorMessages: ["Transition inconnue"] });
          return;
        }
        issue.status = to;
        transitions.push(to);
        send(204);
        return;
      }
      if (parts[2] === "comment" && request.method === "POST") {
        const comment = { id: String(commentId++), author: "Arnod", body: String(data?.body) };
        issue.comments.push(comment);
        send(201, { id: comment.id });
        return;
      }
      send(404, { errorMessages: ["Inconnu"] });
    })();
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const port = (server.address() as AddressInfo).port;
  return {
    url: `http://127.0.0.1:${String(port)}`,
    issues,
    transitions,
    auth,
    close: () =>
      new Promise<void>((resolve) => {
        server.closeAllConnections();
        server.close(() => {
          resolve();
        });
      }),
  };
}
