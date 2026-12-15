import { describe, expect, it } from "vitest";
import { collectSerial, runFixture } from "../avr/fixture";
import { NETWORK_MODULE_ADDRESS, NetworkModule, type NetworkTransport } from "./NetworkModule";

const text = (b: Uint8Array) => new TextDecoder().decode(b);

function fakeTransport() {
  const published: { topic: string; payload: string; retain: boolean }[] = [];
  const subs: string[] = [];
  const transport: NetworkTransport = {
    publish: (topic, payload, retain) => published.push({ topic, payload: text(payload), retain }),
    subscribe: (f) => subs.push(f),
    unsubscribe: (f) => subs.splice(subs.indexOf(f), 1),
  };
  return { transport, published, subs };
}

/** Runs the IoTSproutMQTT Echo example (compiled by the real compiler). */
function echo(connected = true) {
  const runner = runFixture("mqtt_echo");
  const out = collectSerial(runner);
  const fake = fakeTransport();
  const net = new NetworkModule(fake.transport);
  net.connected = connected;
  runner.addI2CDevice(NETWORK_MODULE_ADDRESS, net);
  return { runner, out, net, ...fake };
}

describe("NetworkModule with IoTSproutMQTT firmware", () => {
  it("subscribes and publishes a retained status once connected", () => {
    const { runner, published, subs } = echo();
    runner.runFor(50);
    expect(subs).toEqual(["cmd"]);
    expect(published).toEqual([{ topic: "status", payload: "online", retain: true }]);
  });

  it("waits for the connection before doing anything", () => {
    const { runner, net, published, subs } = echo(false);
    runner.runFor(50);
    expect(subs).toEqual([]);
    net.connected = true;
    runner.runFor(50);
    expect(subs).toEqual(["cmd"]);
    expect(published).toHaveLength(1);
  });

  it("delivers incoming messages to the sketch, which echoes them", () => {
    const { runner, out, net, published } = echo();
    runner.runFor(50);
    net.deliver("cmd", "hello");
    net.deliver("cmd", "world");
    runner.runFor(50);
    expect(out()).toBe("cmd: hello\r\ncmd: world\r\n");
    expect(published.slice(1)).toEqual([
      { topic: "echo", payload: "hello", retain: false },
      { topic: "echo", payload: "world", retain: false },
    ]);
  });

  it("carries payloads longer than one I2C transaction", () => {
    const { runner, net, published } = echo();
    runner.runFor(50);
    const long = "x".repeat(100);
    net.deliver("cmd", long);
    runner.runFor(100);
    expect(published.at(-1)).toEqual({ topic: "echo", payload: long, retain: false });
  });

  it("cuts messages longer than the sketch buffer instead of overflowing it", () => {
    const { runner, net, published } = echo();
    runner.runFor(50);
    net.deliver("cmd", "y".repeat(300));
    net.deliver("cmd", "after");
    runner.runFor(200);
    // 128-byte buffer minus "cmd\0"
    expect(published.slice(1).map((p) => p.payload)).toEqual(["y".repeat(124), "after"]);
  });
});

describe("NetworkModule protocol", () => {
  // Drives the module the way the Wire library would, without firmware.
  function tx(net: NetworkModule, bytes: number[]) {
    net.connect(true);
    const acks = bytes.map((b) => net.write(b));
    net.stop();
    return acks;
  }
  const bytes = (s: string) => [...new TextEncoder().encode(s)];

  it("ignores a publish without a topic", () => {
    const { transport, published } = fakeTransport();
    const net = new NetworkModule(transport);
    tx(net, [0x01, ...bytes("no-separator")]);
    tx(net, [0x02, 0]);
    tx(net, [0x01, 0, ...bytes("payload")]);
    tx(net, [0x02, 0]);
    expect(published).toEqual([]);
  });

  it("NACKs appends past the outgoing limit", () => {
    const net = new NetworkModule(fakeTransport().transport);
    for (let i = 0; i < 1024 / 16; i++) tx(net, [0x01, ...Array(16).fill(65)]);
    expect(tx(net, [0x01, 65])).toEqual([true, false]);
    tx(net, [0x05]);
    expect(tx(net, [0x01, 65])).toEqual([true, true]);
  });

  it("drops new messages when the inbox is full", () => {
    const net = new NetworkModule(fakeTransport().transport);
    for (let i = 0; i < 40; i++) net.deliver("t", String(i));
    expect(net.dropped).toBe(8);
    tx(net, [0x10]);
    net.connect(false);
    expect([net.read(), net.read(), net.read()]).toEqual([2, 3, 0]);
  });
});
