import { readFileSync } from "node:fs";
import { parseCheckpoints, type Project } from "@iotsprout/circuit";
import { circuit } from "@iotsprout/circuit/testing";
import { describe, expect, it } from "vitest";
import { grade } from "./grade";

const echoHex = readFileSync(
  new URL("../../sim-core/test/fixtures/mqtt_echo.hex", import.meta.url),
  "utf8",
);
const echoCode = readFileSync(
  new URL("../../sim-core/test/fixtures/mqtt_echo.ino", import.meta.url),
  "utf8",
);
const project = (code: string): Project => ({ ...circuit([], []), code });

const lesson = parseCheckpoints({
  runMs: 400,
  inputs: [{ atMs: 200, topic: "cmd", payload: "ping" }],
  rules: [
    { type: "mqttSubscribes", topic: "cmd" },
    { type: "mqttPublishes", topic: "status", text: "online", retain: true, withinMs: 100 },
    { type: "mqttPublishes", topic: "echo", text: "ping" },
    { type: "serialContains", text: "cmd: ping" },
  ],
});

describe("MQTT checkpoints", () => {
  it("grades the Echo sketch against an in-memory broker", () => {
    const r = grade(project(echoCode), echoHex, lesson);
    expect(r.results.filter((x) => !x.passed).map((x) => x.reason)).toEqual([]);
    expect(r.results[2]!.reason).toMatch(/Published "ping" to "echo"/);
  });

  it("explains wrong topics, missing retain and missing subscriptions", () => {
    const r = grade(
      project(echoCode),
      echoHex,
      parseCheckpoints({
        runMs: 100,
        rules: [
          { type: "mqttPublishes", topic: "state" },
          { type: "mqttPublishes", topic: "status", text: "offline" },
          { type: "mqttSubscribes", topic: "led" },
        ],
      }),
    );
    const reasons = r.results.map((x) => x.reason);
    expect(reasons[0]).toContain('The sketch published to: "status"');
    expect(reasons[1]).toContain('Last message: "online"');
    expect(reasons[2]).toContain('subscribed to: "cmd"');
  });

  it("fails MQTT rules for a sketch without the library", () => {
    const r = grade(project("void setup(){}\nvoid loop(){}\n"), echoHex, lesson);
    expect(r.passed).toBe(false);
    expect(r.results[0]!.reason).toMatch(/does not use MQTT/);
  });

  it("validates MQTT inputs and describes the rules", () => {
    expect(() =>
      parseCheckpoints({
        inputs: [{ atMs: 1, topic: "a/#", payload: "x" }],
        rules: [{ type: "mqttSubscribes", topic: "a" }],
      }),
    ).toThrow();
    expect(lesson.inputs[0]).toMatchObject({ retain: false });
  });
});
