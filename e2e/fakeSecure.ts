/**
 * Faux service des e2e des tests de sécurité (V9 lot C, 3.6-a et 3.6-b) : `/secure-orders`
 * refuse tout appel sans le bon jeton, sauf la lecture d'une commande par son identifiant, qui
 * répond à n'importe qui (accès sans jeton et ressource d'un autre) ; aucune réponse ne porte
 * `X-Content-Type-Options`. Chaque appel est relevé.
 */
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";

export interface FakeSecure {
  url: string;
  /** Appels reçus : `MÉTHODE /chemin`. */
  calls: string[];
  close(): Promise<void>;
}

export const SECURE_TOKEN = "jeton-e2e-securite";

export async function startFakeSecure(): Promise<FakeSecure> {
  const calls: string[] = [];
  let next = 1;
  const server: Server = createServer((request, response) => {
    const chunks: Buffer[] = [];
    request.on("data", (c: Buffer) => chunks.push(c));
    request.on("end", () => {
      const url = request.url ?? "/";
      const method = request.method ?? "GET";
      calls.push(`${method} ${url}`);
      const send = (status: number, value: unknown) => {
        response.writeHead(status, { "Content-Type": "application/json" });
        response.end(JSON.stringify(value));
      };
      const authorized = request.headers.authorization === `Bearer ${SECURE_TOKEN}`;
      if (method === "GET" && /^\/secure-orders\/\d+$/.test(url)) {
        send(200, { id: Number(url.split("/").at(-1)), status: "pending" });
        return;
      }
      if (!authorized) {
        send(401, { error: "unauthorized" });
        return;
      }
      if (method === "POST" && url === "/secure-orders") {
        send(201, { id: next++, status: "pending" });
        return;
      }
      if (method === "DELETE" && /^\/secure-orders\/\d+$/.test(url)) {
        response.writeHead(204);
        response.end();
        return;
      }
      send(404, { error: "not found" });
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as AddressInfo;
  return {
    url: `http://127.0.0.1:${String(port)}`,
    calls,
    close: () =>
      new Promise<void>((resolve) => {
        // Les connexions gardées ouvertes (keep-alive) retiendraient la fermeture.
        server.closeAllConnections();
        server.close(() => {
          resolve();
        });
      }),
  };
}
