import { describe, expect, it } from "vitest";
import { parse } from "yaml";
import { describeCheckpoint, needsRun, parseCheckpoints } from "./checkpoints";

describe("checkpoint rules", () => {
  it("parses every rule type with defaults and normalises pin names", () => {
    const cp = parseCheckpoints({
      rules: [
        { type: "serialContains", text: "Hello" },
        { type: "pinToggles", pin: "13", minTimes: 4, withinMs: 1000 },
        { type: "partConnected", part: "led1", pin: "A", toNet: "uno:13" },
        { type: "pinStateAfter", pin: "D13", high: true, afterMs: 500 },
        { type: "partState", part: "led1", lit: true },
      ],
    });
    expect(cp.runMs).toBe(2000);
    expect(cp.inputs).toEqual([]);
    expect(cp.rules[1]).toMatchObject({ pin: "D13" });
    expect(cp.rules.map(describeCheckpoint)).toEqual([
      'Serial prints "Hello"',
      "D13 toggles at least 4 times within 1000 ms",
      "led1 pin A is connected to uno:13",
      "D13 is HIGH after 500 ms",
      "led1 is lit",
    ]);
  });

  it("parses the timing-tolerant rules", () => {
    const cp = parseCheckpoints({
      runMs: 5000,
      rules: [
        { type: "pinPeriod", pin: "13", minMs: 200, maxMs: 3000 },
        {
          type: "sequence",
          fromMs: 1000,
          steps: [
            { name: "yellow", parts: { led2: { lit: true } }, minMs: 300, maxMs: 3000 },
            { pins: { "8": "toggling", A0: "low" }, maxMs: 500 },
          ],
        },
      ],
    });
    expect(cp.rules[0]).toMatchObject({ pin: "D13", cycles: 2 });
    expect(cp.rules[1]).toMatchObject({ steps: [{}, { pins: { D8: "toggling", A0: "low" } }] });
    expect(cp.rules.map(describeCheckpoint)).toEqual([
      "D13 repeats every 200–3000 ms",
      "yellow (300–3000 ms), then D8 toggling, A0 low (at most 500 ms)",
    ]);
    expect(needsRun(cp)).toBe(true);
    expect(
      needsRun(
        parseCheckpoints({ rules: [{ type: "partConnected", part: "a", pin: "1", toNet: "GND" }] }),
      ),
    ).toBe(false);
  });

  it("accepts scripted inputs and a custom label", () => {
    const cp = parseCheckpoints({
      runMs: 1000,
      inputs: [{ atMs: 200, part: "btn", props: { pressed: true } }],
      rules: [{ type: "partState", part: "led1", lit: true, afterMs: 300, label: "LED on" }],
    });
    expect(describeCheckpoint(cp.rules[0]!)).toBe("LED on");
  });

  it.each([
    [{ rules: [] }, ">=1"],
    [{ rules: [{ type: "nope" }] }, "type"],
    [{ rules: [{ type: "pinToggles", pin: "D14", minTimes: 2, withinMs: 10 }] }, "D14"],
    [{ rules: [{ type: "pinToggles", pin: "A6", minTimes: 2, withinMs: 10 }] }, "A6"],
    [{ rules: [{ type: "pinToggles", pin: "D13", minTimes: 0, withinMs: 10 }] }, "minTimes"],
    [{ rules: [{ type: "partState", part: "led1" }] }, "lit or active"],
    [
      { runMs: 100, rules: [{ type: "pinStateAfter", pin: "D2", high: true, afterMs: 200 }] },
      "after runMs",
    ],
    [{ runMs: 120_000, rules: [{ type: "serialContains", text: "x" }] }, "runMs"],
    [{ rules: [{ type: "partConnected", part: "led1", pin: "A" }] }, "toNet"],
    [{ rules: [{ type: "pinPeriod", pin: "D13", minMs: 500, maxMs: 100 }] }, "minMs"],
    [{ rules: [{ type: "sequence", steps: [] }] }, ">=1"],
    [{ rules: [{ type: "sequence", steps: [{ minMs: 10 }] }] }, "parts or pins"],
    [{ rules: [{ type: "sequence", steps: [{ pins: { D99: "high" } }] }] }, "D99"],
    [{ rules: [{ type: "sequence", steps: [{ pins: { D9: "pwm" } }] }] }, "toggling"],
    [{ rules: [{ type: "sequence", steps: [{ parts: { led1: {} } }] }] }, "lit or active"],
    [
      { rules: [{ type: "sequence", steps: [{ pins: { D9: "high" }, minMs: 9, maxMs: 1 }] }] },
      "minMs",
    ],
    [
      { runMs: 100, rules: [{ type: "sequence", fromMs: 200, steps: [{ pins: { D9: "high" } }] }] },
      "after runMs",
    ],
  ])("rejects %j", (data, message) => {
    expect(() => parseCheckpoints(data)).toThrow(message);
  });
});

describe("checkpoints in lesson frontmatter", () => {
  const frontmatter = (mdx: string) =>
    parse(/^---\n([\s\S]*?)\n---/.exec(mdx)![1]!) as {
      checkpoints: unknown;
    };

  it("validates the checkpoints block of a lesson", () => {
    const lesson = `---
title: Blink an LED
checkpoints:
  runMs: 2000
  rules:
    - { type: partConnected, part: led1, pin: A, toNet: "uno:13" }
    - { type: pinToggles, pin: D13, minTimes: 4, withinMs: 1000 }
    - { type: partState, part: led1, lit: true }
---

# Blink
`;
    const cp = parseCheckpoints(frontmatter(lesson).checkpoints);
    expect(cp.rules.map((r) => r.type)).toEqual(["partConnected", "pinToggles", "partState"]);
  });

  it("names the broken rule", () => {
    const lesson = `---
checkpoints:
  rules:
    - { type: pinToggles, pin: D13, minTimes: 4 }
---
`;
    expect(() => parseCheckpoints(frontmatter(lesson).checkpoints)).toThrow(/withinMs/);
  });
});
