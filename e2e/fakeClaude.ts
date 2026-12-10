/**
 * Faux service Claude des e2e (V9 lot A) : l'API Messages que lit l'agent d'Arnod
 * (`core/src/agent/client.rs`, adresse donnée par `ARNOD_AGENT_URL`). Rien ne part chez Anthropic :
 * le serveur reconnaît la demande à son prompt système (génération ou analyse) et rend une réponse
 * JSON conforme au schéma demandé. Il sert aussi l'adresse d'une commande annulée
 * (`/demo/orders/1`), qu'un test de l'e2e attend « en attente » pour échouer.
 */
import { createServer, type IncomingMessage, type Server } from "node:http";
import type { AddressInfo } from "node:net";

export const CLAUDE_KEY = "sk-ant-e2e-cle";

export interface FakeClaude {
  url: string;
  /** Corps des demandes reçues sur `/v1/messages`, dans l'ordre. */
  requests: Record<string, unknown>[];
  close(): Promise<void>;
}

async function body(request: IncomingMessage): Promise<string> {
  const chunks: Buffer[] = [];
  for await (const chunk of request) chunks.push(chunk as Buffer);
  return Buffer.concat(chunks).toString("utf8");
}

const status = (value: string) => ({ target: "status", operator: "equals", value });

/** Propositions pour l'opération du contrat « API Agent ». */
function contractTests(): unknown {
  return {
    tests: [
      {
        name: "Créer une commande",
        intent: "Une commande valide est créée et rendue avec son identifiant.",
        kind: "nominal",
        criterion: "",
        steps: [
          {
            name: "Créer la commande",
            method: "POST",
            path: "/agent-orders",
            body: '{"items":[{"sku":"A1","qty":2}]}',
            assertions: [status("201"), { target: "body.id", operator: "exists", value: "" }],
            extractions: [{ name: "order.id", source: "body.id" }],
          },
        ],
      },
      {
        name: "Refuser une commande vide",
        intent: "Une commande sans article est refusée par une 400.",
        kind: "erreur",
        criterion: "",
        steps: [
          {
            name: "Créer une commande vide",
            method: "POST",
            path: "/agent-orders",
            body: '{"items":[]}',
            assertions: [status("400")],
            extractions: [],
          },
        ],
      },
    ],
  };
}

/** Propositions pour les critères de l'exigence EX-AGT-001. */
function requirementTests(): unknown {
  return {
    tests: [
      {
        name: "Commande créée avec un article",
        intent: "C1 : la commande d'un article est créée.",
        kind: "nominal",
        criterion: "C1",
        steps: [
          {
            name: "Créer la commande",
            method: "POST",
            path: "/agent-orders",
            body: '{"items":[{"sku":"A1","qty":1}]}',
            assertions: [status("201")],
            extractions: [],
          },
        ],
      },
      {
        name: "Commande vide refusée",
        intent: "C2 : une commande sans article est refusée.",
        kind: "erreur",
        criterion: "C2",
        steps: [
          {
            name: "Créer une commande vide",
            method: "POST",
            path: "/agent-orders",
            body: '{"items":[]}',
            assertions: [status("400")],
            extractions: [],
          },
        ],
      },
    ],
  };
}

/** Analyse de l'échec : le test attend un statut que le service n'a plus. */
function analysis(): unknown {
  return {
    category: "test",
    confidence: "high",
    title: "Le test attend un statut dépassé",
    explanation:
      "La commande 1 est annulée dans les données de démonstration ; l'assertion attend encore « pending ».",
    expected: "body.status = pending",
    obtained: "body.status = cancelled",
    suggestions: [
      {
        kind: "fixAssertion",
        label: "C'est le test : corriger l'assertion",
        assertion: { target: "body.status", operator: "equals", value: "cancelled" },
      },
      { kind: "anomaly", label: "C'est un défaut", assertion: status("") },
    ],
  };
}

export async function startFakeClaude(): Promise<FakeClaude> {
  const requests: Record<string, unknown>[] = [];
  const server: Server = createServer((request, response) => {
    void (async () => {
      const send = (code: number, value: unknown) => {
        response.writeHead(code, { "Content-Type": "application/json" });
        response.end(JSON.stringify(value));
      };
      const url = new URL(request.url ?? "/", "http://claude");
      if (url.pathname === "/demo/orders/1") {
        send(200, { id: 1, status: "cancelled" });
        return;
      }
      if (request.headers["x-api-key"] !== CLAUDE_KEY) {
        send(401, {
          type: "error",
          error: { type: "authentication_error", message: "invalid x-api-key" },
        });
        return;
      }
      if (request.method === "GET" && url.pathname === "/v1/models") {
        send(200, { data: [{ id: "claude-opus-5-5", type: "model" }], has_more: false });
        return;
      }
      if (request.method !== "POST" || url.pathname !== "/v1/messages") {
        send(404, { type: "error", error: { type: "not_found_error", message: url.pathname } });
        return;
      }
      const data = JSON.parse(await body(request)) as Record<string, unknown>;
      requests.push(data);
      const system = typeof data.system === "string" ? data.system : "";
      const messages = data.messages as { content: string }[] | undefined;
      const user = messages?.[0]?.content ?? "";
      const reply = system.includes("en échec")
        ? analysis()
        : user.includes("critère d'acceptation")
          ? requirementTests()
          : contractTests();
      send(200, {
        id: "msg_e2e",
        type: "message",
        role: "assistant",
        model: String(data.model),
        stop_reason: "end_turn",
        content: [{ type: "text", text: JSON.stringify(reply) }],
        usage: { input_tokens: 1200, output_tokens: 600 },
      });
    })();
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as AddressInfo;
  return {
    url: `http://127.0.0.1:${String(port)}`,
    requests,
    close: () =>
      new Promise<void>((resolve) => {
        server.close(() => {
          resolve();
        });
      }),
  };
}
