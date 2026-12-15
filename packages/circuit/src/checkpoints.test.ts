import { describe, expect, it } from "vitest";
import { parse } from "yaml";
import { describeCheckpoint, parseCheckpoints } from "./checkpoints";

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
