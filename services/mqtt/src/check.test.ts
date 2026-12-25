import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import type { Aedes } from "aedes";
import mqtt, { type MqttClient } from "mqtt";
import { afterEach, describe, expect, it } from "vitest";
import { createBroker } from "./broker.ts";
import { type TokenCheck, httpCheck } from "./check.ts";
import { type Listener, closeAll, listenAll } from "./servers.ts";
import { signToken } from "./token.ts";

const secret = "test-secret-that-is-at-least-32-chars";
const token = (sub: string) =>
  signToken({ sub, exp: Math.floor(Date.now() / 1000) + 300, ver: 0 }, secret);
const cleanup: (() => unknown)[] = [];
afterEach(async () => {
  for (const fn of cleanup.splice(0).reverse()) await fn();
});

/** A broker with this check; returns a function that connects a user to it. */
async function start(check: TokenCheck) {
  const broker: Aedes = await createBroker({ secret, check, recheckMs: 50 });
  const servers: Listener[] = await listenAll(broker, { host: "127.0.0.1", tcpPort: 0 });
  cleanup.push(() => new Promise<void>((r) => broker.close(() => r())));
  cleanup.push(() => closeAll(servers));
  const url = `mqtt://127.0.0.1:${(servers[0]!.address() as AddressInfo).port}`;
  return (sub: string) =>
    new Promise<MqttClient>((resolve, reject) => {
      const c = mqtt.connect(url, { username: "token", password: token(sub), reconnectPeriod: 0 });
      cleanup.push(() => c.end(true));
      c.once("connect", () => resolve(c));
      c.once("error", reject);
    });
}

const closed = (c: MqttClient) => new Promise<void>((r) => c.once("close", () => r()));

describe("token check", () => {
  it("lets a good token in and refuses a revoked one", async () => {
    const connect = await start(async () => true);
    expect((await connect("alice")).connected).toBe(true);
    const refusing = await start(async () => false);
    await expect(refusing("alice")).rejects.toThrow(/Bad username or password/i);
  });

  it("cuts off a connected client once its token is revoked, and nobody else", async () => {
    const revoked = new Set<string>();
    const connect = await start(async (t) => !revoked.has(t));
    const [alice, bob] = [await connect("alice"), await connect("bob")];
    const gone = closed(alice);
    revoked.add(alice.options.password as string);
    await gone;
    expect(bob.connected).toBe(true);
  });

  it("when the check fails, refuses new clients but keeps connected ones", async () => {
    let down = false;
    let calls = 0;
    const connect = await start(async () => {
      calls++;
      if (down) throw new Error("web app is down");
      return true;
    });
    const alice = await connect("alice");
    down = true;
    await expect(connect("bob")).rejects.toThrow(/Server unavailable/i);
    const before = calls;
    await expect.poll(() => calls).toBeGreaterThan(before + 1);
    expect(alice.connected).toBe(true);
  });
});

describe("httpCheck", () => {
  it("maps 204 to valid and 401 to revoked, and throws on anything else", async () => {
    let status = 204;
    const seen: unknown[] = [];
    const web = createServer((req, res) => {
      seen.push([req.method, req.headers.authorization]);
      res.writeHead(status).end();
    });
    await new Promise<void>((r) => web.listen(0, "127.0.0.1", r));
    cleanup.push(() => web.close());
    const check = httpCheck(`http://127.0.0.1:${(web.address() as AddressInfo).port}/`);
    expect(await check("abc")).toBe(true);
    status = 401;
    expect(await check("abc")).toBe(false);
    status = 500;
    await expect(check("abc")).rejects.toThrow(/500/);
    expect(seen[0]).toEqual(["POST", "Bearer abc"]);
  });
});
