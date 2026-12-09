/**
 * Faux serveur gRPC des e2e (V6 lot F, NA4) : HTTP/2 en clair (h2c) de Node, une méthode
 * `boutique.Stock/Reserve` qui rend une réservation, toute autre méthode en `UNIMPLEMENTED`.
 * La réponse protobuf est écrite à la main ; le message reçu est gardé tel quel.
 */
import { createServer, type Http2Server, type ServerHttp2Stream } from "node:http2";
import type { AddressInfo } from "node:net";

export const BOUTIQUE_PROTO = `syntax = "proto3";
package boutique;

service Stock {
  rpc Reserve (ReserveRequest) returns (ReserveReply);
}

message ReserveRequest {
  string sku = 1;
  int32 quantity = 2;
}

message ReserveReply {
  enum State {
    UNKNOWN = 0;
    RESERVED = 1;
  }
  string reservation_id = 1;
  State state = 2;
  int64 total_cents = 3;
}
`;

export interface GrpcCall {
  path: string;
  authorization: string | undefined;
  /** Message protobuf reçu, sans le préfixe gRPC. */
  message: Buffer;
}

export interface FakeGrpc {
  port: number;
  calls: GrpcCall[];
  close(): Promise<void>;
}

function field(number: number, wire: number, payload: Buffer): Buffer {
  return Buffer.concat([Buffer.from([(number << 3) | wire]), payload]);
}

function text(number: number, value: string): Buffer {
  const bytes = Buffer.from(value, "utf8");
  return field(number, 2, Buffer.concat([Buffer.from([bytes.length]), bytes]));
}

function varint(value: number): Buffer {
  const out: number[] = [];
  let v = value;
  while (v >= 0x80) {
    out.push((v & 0x7f) | 0x80);
    v = Math.floor(v / 128);
  }
  out.push(v);
  return Buffer.from(out);
}

function reply(): Buffer {
  return Buffer.concat([text(1, "R-42"), field(2, 0, varint(1)), field(3, 0, varint(12_990))]);
}

function frame(message: Buffer): Buffer {
  const head = Buffer.alloc(5);
  head.writeUInt32BE(message.length, 1);
  return Buffer.concat([head, message]);
}

function answer(stream: ServerHttp2Stream, path: string): void {
  stream.respond({ ":status": 200, "content-type": "application/grpc" }, { waitForTrailers: true });
  stream.on("wantTrailers", () => {
    if (path === "/boutique.Stock/Reserve") {
      stream.sendTrailers({ "grpc-status": "0" });
    } else {
      stream.sendTrailers({ "grpc-status": "12", "grpc-message": "méthode inconnue" });
    }
  });
  stream.end(path === "/boutique.Stock/Reserve" ? frame(reply()) : undefined);
}

export async function startFakeGrpc(): Promise<FakeGrpc> {
  const calls: GrpcCall[] = [];
  const server: Http2Server = createServer();
  server.on("stream", (stream, headers) => {
    const path = headers[":path"] ?? "";
    const authorization = headers.authorization;
    const chunks: Buffer[] = [];
    stream.on("data", (chunk: Buffer) => chunks.push(chunk));
    stream.on("end", () => {
      const data = Buffer.concat(chunks);
      calls.push({ path, authorization, message: data.subarray(5) });
      answer(stream, path);
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as AddressInfo;
  return {
    port,
    calls,
    close: () =>
      new Promise<void>((resolve) => {
        server.close(() => {
          resolve();
        });
      }),
  };
}
