// A sketch compiled with the IoTSproutMQTT library talks to a real broker through the
// simulator's virtual network module. No sockets exist inside the emulator.
import { readFileSync } from "node:fs";
import type { AddressInfo } from "node:net";
import { AvrRunner, NETWORK_MODULE_ADDRESS, bridgeMqtt, loadHex } from "@iotsprout/sim-core";
import type { Aedes } from "aedes";
import mqtt, { type MqttClient } from "mqtt";
import { afterAll, beforeAll, expect, it } from "vitest";
import { createBroker } from "./broker.ts";
import { type Listener, closeAll, listenAll } from "./servers.ts";
import { signToken } from "./token.ts";

const SECRET = "e2e-secret-that-is-at-least-32-chars";
const HEX = new URL("../../../packages/sim-core/test/fixtures/mqtt_echo.hex", import.meta.url);

let broker: Aedes;
let servers: Listener[];
let url: string;
const clients: MqttClient[] = [];

beforeAll(async () => {
  broker = await createBroker({ secret: SECRET });
  servers = await listenAll(broker, { host: "127.0.0.1", wsPort: 0 });
  url = `ws://127.0.0.1:${(servers[0]!.address() as AddressInfo).port}/mqtt`;
});

afterAll(async () => {
  clients.forEach((c) => c.end(true));
  await closeAll(servers);
  await new Promise<void>((r) => broker.close(() => r()));
});

function client(user: string): MqttClient {
  const password = signToken({ sub: user, exp: Math.floor(Date.now() / 1000) + 300 }, SECRET);
  const c = mqtt.connect(url, { username: "token", password, reconnectPeriod: 0 });
  clients.push(c);
  return c;
}

/** Runs the simulation in small slices, letting network I/O happen between them. */
async function runUntil(runner: AvrRunner, done: () => boolean, timeoutMs = 5000) {
  const deadline = Date.now() + timeoutMs;
  while (!done()) {
    if (Date.now() > deadline) throw new Error("timed out");
    runner.runFor(5);
    await new Promise((r) => setTimeout(r, 1));
  }
}

it("a simulated sketch publishes and receives through a real broker", async () => {
  const runner = new AvrRunner(loadHex(readFileSync(HEX, "utf8")));
  let serial = "";
  runner.onSerial((t) => (serial += t));
  const device = client("alice");
  runner.addI2CDevice(NETWORK_MODULE_ADDRESS, bridgeMqtt(device, "alice", Buffer.from));

  // A second client of the same user plays the dashboard.
  const dashboard = client("alice");
  const seen: string[] = [];
  dashboard.on("message", (topic, payload) => seen.push(`${topic}=${payload}`));
  await dashboard.subscribeAsync("u/alice/#");

  // The sketch waits for connected(), then subscribes to "cmd" and publishes its status.
  await runUntil(runner, () => seen.includes("u/alice/status=online"));

  // Retained: a client that joins later still sees it.
  const late = client("alice");
  const retained = new Promise((r) => late.on("message", (t, p) => r(`${t}=${p}`)));
  await late.subscribeAsync("u/alice/status");
  expect(await retained).toBe("u/alice/status=online");

  // Give the sketch's SUBSCRIBE time to reach the broker, then send it a command.
  await runUntil(runner, () => runner.millis > 200);
  await dashboard.publishAsync("u/alice/cmd", "ping");
  await runUntil(runner, () => seen.includes("u/alice/echo=ping"));
  expect(serial).toContain("cmd: ping");
});

it("another user cannot reach the sketch", async () => {
  const runner = new AvrRunner(loadHex(readFileSync(HEX, "utf8")));
  let serial = "";
  runner.onSerial((t) => (serial += t));
  const device = client("carol");
  runner.addI2CDevice(NETWORK_MODULE_ADDRESS, bridgeMqtt(device, "carol", Buffer.from));
  await runUntil(runner, () => runner.millis > 300);

  const mallory = client("mallory");
  await new Promise((r) => mallory.once("connect", r));
  const closed = new Promise<void>((r) => mallory.once("close", () => r()));
  mallory.publish("u/carol/cmd", "pwned");
  await closed;
  await runUntil(runner, () => runner.millis > 600);
  expect(serial).not.toContain("pwned");
});
