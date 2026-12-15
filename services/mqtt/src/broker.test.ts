import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Aedes } from "aedes";
import mqtt, { type IClientOptions, type MqttClient } from "mqtt";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createBroker } from "./broker.ts";
import { type Listener, closeAll, listenAll } from "./servers.ts";
import { signToken } from "./token.ts";

const SECRET = "test-secret-that-is-at-least-32-chars";
const exp = () => Math.floor(Date.now() / 1000) + 300;
const token = (sub: string) => signToken({ sub, exp: exp() }, SECRET);

let broker: Aedes;
let servers: Listener[];
let cert: string;
const urls: Record<"tcp" | "tls" | "ws", string> = { tcp: "", tls: "", ws: "" };

beforeAll(async () => {
  // Self-signed cert for 127.0.0.1, made fresh for each run.
  const dir = mkdtempSync(join(tmpdir(), "mqtt-tls-"));
  try {
    execFileSync(
      "openssl",
      [
        "req",
        "-x509",
        "-newkey",
        "rsa:2048",
        "-nodes",
        "-days",
        "1",
        "-subj",
        "/CN=127.0.0.1",
        "-addext",
        "subjectAltName=IP:127.0.0.1",
        "-keyout",
        join(dir, "key.pem"),
        "-out",
        join(dir, "cert.pem"),
      ],
      { stdio: "ignore" },
    );
    cert = readFileSync(join(dir, "cert.pem"), "utf8");
    const key = readFileSync(join(dir, "key.pem"), "utf8");
    broker = await createBroker({ secret: SECRET });
    servers = await listenAll(broker, {
      host: "127.0.0.1",
      tcpPort: 0,
      tlsPort: 0,
      wsPort: 0,
      cert,
      key,
    });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
  const [tcp, tls, ws] = servers.map((s) => (s.address() as AddressInfo).port);
  urls.tcp = `mqtt://127.0.0.1:${tcp}`;
  urls.tls = `mqtts://127.0.0.1:${tls}`;
  urls.ws = `ws://127.0.0.1:${ws}/mqtt`;
});

afterAll(async () => {
  await closeAll(servers);
  await new Promise<void>((r) => broker.close(() => r()));
});

const open: MqttClient[] = [];
afterAll(() => open.forEach((c) => c.end(true)));

function connect(url: string, password: string, extra: IClientOptions = {}): Promise<MqttClient> {
  return new Promise((resolve, reject) => {
    const c = mqtt.connect(url, {
      username: "token",
      password,
      reconnectPeriod: 0,
      connectTimeout: 3000,
      ...extra,
    });
    open.push(c);
    c.once("connect", () => resolve(c));
    c.once("error", reject);
  });
}

const as = (user: string, extra?: IClientOptions) => connect(urls.tcp, token(user), extra);

function nextMessage(c: MqttClient, ms = 500): Promise<{ topic: string; payload: string } | null> {
  return new Promise((resolve) => {
    const t = setTimeout(() => (c.off("message", on), resolve(null)), ms);
    const on = (topic: string, payload: Buffer) => {
      clearTimeout(t);
      c.off("message", on);
      resolve({ topic, payload: payload.toString() });
    };
    c.on("message", on);
  });
}

describe("authentication", () => {
  it("accepts a valid token", async () => {
    const c = await as("alice");
    expect(c.connected).toBe(true);
  });

  it.each([
    ["a token signed with another secret", signToken({ sub: "alice", exp: exp() }, "w".repeat(32))],
    ["an expired token", signToken({ sub: "alice", exp: 1 }, SECRET)],
    ["garbage", "not-a-token"],
  ])("rejects %s", async (_name, password) => {
    await expect(connect(urls.tcp, password)).rejects.toThrow(/Bad username or password/i);
  });

  it("rejects a missing password", async () => {
    await expect(connect(urls.tcp, undefined as never)).rejects.toThrow(
      /Bad username or password/i,
    );
  });
});

describe("ACL: user A cannot reach user B's topics", () => {
  it("lets a user publish and subscribe under their own prefix", async () => {
    const alice = await as("alice");
    await alice.subscribeAsync("u/alice/#");
    const got = nextMessage(alice);
    await alice.publishAsync("u/alice/led", "on");
    expect(await got).toEqual({ topic: "u/alice/led", payload: "on" });
  });

  it("refuses a subscription to another user's topics", async () => {
    const alice = await as("alice");
    for (const filter of ["u/bob/#", "u/+/led", "#", "u/#"]) {
      // A SUBACK failure code (0x80) makes MQTT.js reject the subscribe.
      await expect(alice.subscribeAsync(filter), filter).rejects.toThrow(/Subscribe error/);
    }
  });

  it("drops a publish into another user's space", async () => {
    const bob = await as("bob");
    await bob.subscribeAsync("u/bob/#");
    const got = nextMessage(bob, 800);
    const alice = await as("alice");
    // Aedes closes a client that publishes where it may not (MQTT 3.1.1 has no NACK).
    const closed = new Promise<void>((r) => alice.once("close", () => r()));
    alice.publish("u/bob/led", "pwned");
    await closed;
    expect(await got).toBeNull();
  });

  it("does not deliver another user's messages through a wildcard", async () => {
    const alice = await as("alice");
    await alice.subscribeAsync("u/alice/#");
    const got = nextMessage(alice, 500);
    const bob = await as("bob");
    await bob.publishAsync("u/bob/secret", "x");
    expect(await got).toBeNull();
  });

  it("refuses a will message aimed at another user", async () => {
    const bob = await as("bob");
    await bob.subscribeAsync("u/bob/#");
    const got = nextMessage(bob, 800);
    const alice = await as("alice", {
      will: { topic: "u/bob/status", payload: Buffer.from("x"), qos: 0, retain: false },
    });
    alice.stream.destroy(); // ungraceful drop triggers the will
    expect(await got).toBeNull();
  });
});

describe("sessions are scoped to the user", () => {
  const persistent = (clientId: string) => ({ clientId, clean: false });

  it("does not let another user resume a session by reusing its client id", async () => {
    const alice = await as("alice", persistent("shared-id"));
    await alice.subscribeAsync("u/alice/#", { qos: 1 });
    await alice.endAsync();
    const sender = await as("alice");
    await sender.publishAsync("u/alice/secret", "queued", { qos: 1 });
    const bob = await as("bob", persistent("shared-id"));
    expect(await nextMessage(bob, 500)).toBeNull();
    // Alice still gets her queued message when she comes back.
    // Listen before connecting: the queued message can arrive in the same packet as CONNACK.
    const back = mqtt.connect(urls.tcp, {
      username: "token",
      password: token("alice"),
      reconnectPeriod: 0,
      ...persistent("shared-id"),
    });
    open.push(back);
    expect(await nextMessage(back, 3000)).toEqual({ topic: "u/alice/secret", payload: "queued" });
  });

  it("does not let another user kick a live client off by reusing its client id", async () => {
    const alice = await as("alice", { clientId: "device-1" });
    const closed = new Promise<boolean>((r) => {
      alice.once("close", () => r(true));
      setTimeout(() => r(false), 500);
    });
    await as("bob", { clientId: "device-1" });
    expect(await closed).toBe(false);
  });
});

describe("transports", () => {
  it("works over TLS with the configured certificate", async () => {
    const c = await connect(urls.tls, token("alice"), { ca: cert });
    await c.subscribeAsync("u/alice/t");
    const got = nextMessage(c);
    await c.publishAsync("u/alice/t", "secure");
    expect(await got).toEqual({ topic: "u/alice/t", payload: "secure" });
  });

  it("refuses TLS clients that do not trust the certificate", async () => {
    await expect(connect(urls.tls, token("alice"))).rejects.toThrow(/self[- ]signed/i);
  });

  it("works over WebSocket and reaches TCP clients", async () => {
    const tcp = await as("alice");
    await tcp.subscribeAsync("u/alice/ws");
    const got = nextMessage(tcp);
    const ws = await connect(urls.ws, token("alice"));
    await ws.publishAsync("u/alice/ws", "hi");
    expect(await got).toEqual({ topic: "u/alice/ws", payload: "hi" });
  });

  it("rejects bad tokens over WebSocket too", async () => {
    await expect(connect(urls.ws, "nope")).rejects.toThrow(/Bad username or password/i);
  });
});

describe("createBroker", () => {
  it("refuses a short secret", async () => {
    await expect(createBroker({ secret: "short" })).rejects.toThrow(/32/);
  });
});
