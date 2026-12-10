/**
 * Faux serveur Kafka des e2e (V6 lot E, NA3) : ApiVersions v0, Metadata v8, Produce v3,
 * ListOffsets v1 et Fetch v4, un topic à une partition gardé en mémoire. Les lots reçus sont
 * relus avec leur CRC-32C ; les lots rendus sont écrits sans compression.
 */
import { createServer, type Server, type Socket } from "node:net";
import type { AddressInfo } from "node:net";

export interface KafkaMessage {
  key: string | null;
  value: string;
}

export interface FakeKafka {
  port: number;
  /** Messages du topic, dans l'ordre. */
  log: KafkaMessage[];
  close(): Promise<void>;
}

function crc32c(data: Buffer): number {
  let crc = ~0 >>> 0;
  for (const byte of data) {
    crc ^= byte;
    for (let i = 0; i < 8; i++) crc = crc & 1 ? (crc >>> 1) ^ 0x82f63b78 : crc >>> 1;
  }
  return ~crc >>> 0;
}

function varint(value: number): Buffer {
  let z = value >= 0 ? value * 2 : -value * 2 - 1;
  const out: number[] = [];
  while (z >= 0x80) {
    out.push((z & 0x7f) | 0x80);
    z = Math.floor(z / 128);
  }
  out.push(z);
  return Buffer.from(out);
}

class Reader {
  at = 0;
  constructor(readonly data: Buffer) {}
  i8(): number {
    return this.data.readInt8(this.at++);
  }
  i16(): number {
    const v = this.data.readInt16BE(this.at);
    this.at += 2;
    return v;
  }
  i32(): number {
    const v = this.data.readInt32BE(this.at);
    this.at += 4;
    return v;
  }
  i64(): bigint {
    const v = this.data.readBigInt64BE(this.at);
    this.at += 8;
    return v;
  }
  take(n: number): Buffer {
    const v = this.data.subarray(this.at, this.at + n);
    this.at += n;
    return v;
  }
  string(): string | null {
    const n = this.i16();
    return n < 0 ? null : this.take(n).toString("utf8");
  }
  varint(): number {
    let z = 0;
    let mul = 1;
    for (;;) {
      const b = this.data[this.at++] ?? 0;
      z += (b & 0x7f) * mul;
      if ((b & 0x80) === 0) break;
      mul *= 128;
    }
    return z % 2 === 0 ? z / 2 : -(z + 1) / 2;
  }
  varBytes(): Buffer | null {
    const n = this.varint();
    return n < 0 ? null : this.take(n);
  }
}

function i16(v: number): Buffer {
  const b = Buffer.alloc(2);
  b.writeInt16BE(v);
  return b;
}
function i32(v: number): Buffer {
  const b = Buffer.alloc(4);
  b.writeInt32BE(v);
  return b;
}
function i64(v: bigint | number): Buffer {
  const b = Buffer.alloc(8);
  b.writeBigInt64BE(BigInt(v));
  return b;
}
function str(v: string | null): Buffer {
  if (v === null) return i16(-1);
  const b = Buffer.from(v);
  return Buffer.concat([i16(b.length), b]);
}

function unbatch(data: Buffer): KafkaMessage[] {
  const r = new Reader(data);
  r.i64();
  r.i32();
  r.i32();
  if (r.i8() !== 2) throw new Error("lot version 2 attendu");
  const crc = r.i32() >>> 0;
  if (crc32c(data.subarray(r.at)) !== crc) throw new Error("CRC-32C du lot faux");
  r.i16();
  r.i32();
  r.i64();
  r.i64();
  r.i64();
  r.i16();
  r.i32();
  const count = r.i32();
  const out: KafkaMessage[] = [];
  for (let i = 0; i < count; i++) {
    const m = new Reader(r.take(r.varint()));
    m.i8();
    m.varint();
    m.varint();
    const key = m.varBytes();
    out.push({ key: key?.toString("utf8") ?? null, value: m.varBytes()?.toString("utf8") ?? "" });
  }
  return out;
}

function batch(messages: KafkaMessage[]): Buffer {
  const records = messages.map((m, delta) => {
    const key = m.key === null ? null : Buffer.from(m.key);
    const value = Buffer.from(m.value);
    const body = Buffer.concat([
      Buffer.from([0]),
      varint(0),
      varint(delta),
      key === null ? varint(-1) : Buffer.concat([varint(key.length), key]),
      varint(value.length),
      value,
      varint(0),
    ]);
    return Buffer.concat([varint(body.length), body]);
  });
  const time = Date.now();
  const tail = Buffer.concat([
    i16(0),
    i32(messages.length - 1),
    i64(time),
    i64(time),
    i64(-1),
    i16(-1),
    i32(-1),
    i32(messages.length),
    ...records,
  ]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32c(tail));
  return Buffer.concat([
    i64(0),
    i32(4 + 1 + 4 + tail.length),
    i32(-1),
    Buffer.from([2]),
    crc,
    tail,
  ]);
}

export async function startFakeKafka(topic: string): Promise<FakeKafka> {
  const log: KafkaMessage[] = [];
  const sockets = new Set<Socket>();
  let port = 0;
  const fetchState = { empty: false };

  function answer(api: number, r: Reader): Buffer {
    switch (api) {
      case 18:
        return Buffer.concat([
          i16(0),
          i32(5),
          ...[
            [0, 3, 12],
            [1, 4, 17],
            [2, 1, 10],
            [3, 0, 12],
            [18, 0, 4],
          ].flatMap(([k, min, max]) => [i16(k ?? 0), i16(min ?? 0), i16(max ?? 0)]),
        ]);
      case 3: {
        r.i32();
        const name = r.string();
        const known = name === topic;
        return Buffer.concat([
          i32(0),
          i32(1),
          i32(1),
          str("127.0.0.1"),
          i32(port),
          str(null),
          str("e2e"),
          i32(1),
          i32(1),
          i16(known ? 0 : 3),
          str(name),
          Buffer.from([0]),
          ...(known
            ? [i32(1), i16(0), i32(0), i32(1), i32(0), i32(1), i32(1), i32(1), i32(1), i32(0)]
            : [i32(0)]),
          i32(0),
          i32(0),
        ]);
      }
      case 0: {
        r.string();
        r.i16();
        r.i32();
        r.i32();
        const name = r.string();
        r.i32();
        const partition = r.i32();
        const base = log.length;
        log.push(...unbatch(r.take(r.i32())));
        return Buffer.concat([
          i32(1),
          str(name),
          i32(1),
          i32(partition),
          i16(0),
          i64(base),
          i64(-1),
          i32(0),
        ]);
      }
      case 2: {
        r.i32();
        r.i32();
        const name = r.string();
        r.i32();
        const partition = r.i32();
        const time = r.i64();
        return Buffer.concat([
          i32(1),
          str(name),
          i32(1),
          i32(partition),
          i16(0),
          i64(-1),
          i64(time === -2n ? 0 : log.length),
        ]);
      }
      case 1: {
        r.i32();
        r.i32();
        r.i32();
        r.i32();
        r.i8();
        r.i32();
        const name = r.string();
        r.i32();
        const partition = r.i32();
        const offset = Number(r.i64());
        const records = offset < log.length ? batch(log) : Buffer.alloc(0);
        fetchState.empty = records.length === 0;
        return Buffer.concat([
          i32(0),
          i32(1),
          str(name),
          i32(1),
          i32(partition),
          i16(0),
          i64(log.length),
          i64(log.length),
          i32(-1),
          i32(records.length),
          records,
        ]);
      }
      default:
        throw new Error(`demande Kafka inattendue ${String(api)}`);
    }
  }

  const server: Server = createServer((socket) => {
    sockets.add(socket);
    socket.on("close", () => sockets.delete(socket));
    let data = Buffer.alloc(0);
    socket.on("data", (chunk: Buffer) => {
      data = Buffer.concat([data, chunk]);
      while (data.length >= 4 && data.length >= 4 + data.readInt32BE(0)) {
        const frame = data.subarray(4, 4 + data.readInt32BE(0));
        data = data.subarray(4 + frame.length);
        const r = new Reader(frame);
        const api = r.i16();
        r.i16();
        const correlation = r.i32();
        r.string();
        const body = answer(api, r);
        // Fetch sans message : l'attente du serveur, écourtée pour le test.
        const delay = api === 1 && fetchState.empty ? 200 : 0;
        setTimeout(() => {
          socket.write(Buffer.concat([i32(body.length + 4), i32(correlation), body]));
        }, delay);
      }
    });
    socket.on("error", () => undefined);
  });
  await new Promise<void>((resolve) => {
    server.listen(0, "127.0.0.1", () => {
      resolve();
    });
  });
  port = (server.address() as AddressInfo).port;
  return {
    port,
    log,
    close: () =>
      new Promise<void>((resolve) => {
        for (const socket of sockets) socket.destroy();
        server.close(() => {
          resolve();
        });
      }),
  };
}
