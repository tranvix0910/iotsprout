import { describe, expect, it } from "vitest";
import { collectSerial, runFixture } from "../avr/fixture";
import { LoopbackNetwork } from "./LoopbackNetwork";
import { NETWORK_MODULE_ADDRESS, NetworkModule, usesNetwork } from "./NetworkModule";

const text = (b: Uint8Array) => new TextDecoder().decode(b);

function echo() {
  const runner = runFixture("mqtt_echo");
  const out = collectSerial(runner);
  const loop = new LoopbackNetwork();
  const net = new NetworkModule(loop);
  loop.attach(net);
  runner.addI2CDevice(NETWORK_MODULE_ADDRESS, net);
  return { runner, out, loop };
}

describe("LoopbackNetwork", () => {
  it("runs the Echo sketch without a broker", () => {
    const { runner, out, loop } = echo();
    runner.runFor(50);
    expect([...loop.subscriptions]).toEqual(["cmd"]);
    expect(text(loop.retained.get("status")!)).toBe("online");
    loop.send("cmd", "ping");
    runner.runFor(50);
    expect(out()).toContain("cmd: ping");
    expect(loop.log.map((m) => `${m.from}:${m.topic}=${text(m.payload)}`)).toEqual([
      "sketch:status=online",
      "outside:cmd=ping",
      "sketch:echo=ping",
    ]);
  });

  it("delivers retained messages on subscribe and clears them with an empty payload", () => {
    const loop = new LoopbackNetwork();
    const got: string[] = [];
    loop.attach({ setConnected: () => {}, deliver: (t, p) => got.push(`${t}=${p}`) });
    loop.send("a/x", "1", true);
    loop.send("a/y", "", true);
    loop.subscribe("a/+");
    expect(got).toEqual(["a/x=49"]);
    loop.send("a/x", "", true);
    expect(loop.retained.size).toBe(0);
    loop.send("a/z", "2", true);
    loop.detach();
    loop.send("a/x", "3");
    // Live subscribers still get the empty message that clears the topic.
    expect(got).toEqual(["a/x=49", "a/x=", "a/z=50"]);
    expect(loop.subscriptions.size).toBe(0);
    expect(loop.retained.size).toBe(1);
  });

  it("ignores bad filters and wildcard topics, and keeps the log bounded", () => {
    const loop = new LoopbackNetwork();
    loop.subscribe("a#");
    expect(loop.subscriptions.size).toBe(0);
    loop.send("a/#", "x");
    expect(loop.log).toEqual([]);
    for (let i = 0; i < 1100; i++) loop.send("t", "x");
    expect(loop.log).toHaveLength(1000);
  });

  it("detects sketches that use the network module", () => {
    expect(usesNetwork("#include <IoTSproutMQTT.h>\nvoid setup(){}")).toBe(true);
    expect(usesNetwork('#include "IoTSproutMQTT.h"')).toBe(true);
    expect(usesNetwork("// IoTSproutMQTT.h\nvoid setup(){}")).toBe(false);
  });
});
