import { readFileSync } from "node:fs";
import {
  AvrRunner,
  MEGA,
  MICRO,
  NANO,
  PRO_MINI,
  loadHex,
  type AvrBoard,
} from "@iotsprout/sim-core";
import { describe, expect, it } from "vitest";
import { resolve, type BoardPin, type BoardState } from "./resolve";
import type { Project } from "./schema";
import { circuit } from "./testing";

const fixture = (board: AvrBoard, name: string) =>
  new AvrRunner(
    loadHex(
      readFileSync(
        new URL(`../../sim-core/test/fixtures/${board.id}/${name}.hex`, import.meta.url),
        "utf8",
      ),
      board.flashBytes,
    ),
    board,
  );

/** Board outputs → circuit → part states and board inputs, as the canvas will do. */
function step(runner: AvrRunner<string>, project: Project, pins: BoardPin[]) {
  const board: BoardState = { outputs: {} };
  for (const p of pins) if (runner.isOutput(p)) board.outputs[p] = runner.readPin(p);
  const res = resolve(project, board);
  for (const [pin, high] of Object.entries(res.inputs))
    if (high !== undefined) runner.setPin(pin, high);
  return res;
}

const blinkOn = (board: "arduino-nano" | "arduino-mega", gnd: string) =>
  circuit(
    [
      { id: "r1", type: "resistor", props: { resistance: 220 } },
      { id: "led1", type: "led" },
    ],
    ["uno:13 r1:1", "r1:2 led1:A", `led1:C uno:${gnd}`],
    board,
  );

describe.each([
  ["nano", NANO, "arduino-nano", "GND.1"],
  ["mega", MEGA, "arduino-mega", "GND.4"],
] as const)("%s board + circuit + real firmware", (_, sim, type, gnd) => {
  it("Blink lights the LED about half the time", () => {
    const runner = fixture(sim, "blink");
    const project = blinkOn(type, gnd);
    let on = 0;
    let samples = 0;
    for (let ms = 0; ms < 1000; ms += 5) {
      runner.runFor(5);
      if (step(runner, project, ["D13"]).parts.led1?.lit) on++;
      samples++;
    }
    expect(on / samples).toBeGreaterThan(0.4);
    expect(on / samples).toBeLessThan(0.6);
  });

  it("a wired button turns on the LED in the button sketch", () => {
    const runner = fixture(sim, "button");
    const wiring = (pressed: boolean) =>
      circuit(
        [
          { id: "btn", type: "pushbutton", props: { pressed } },
          { id: "r1", type: "resistor" },
          { id: "led1", type: "led" },
        ],
        ["uno:2 btn:1.l", `btn:2.r uno:${gnd}`, "uno:13 r1:1", "r1:2 led1:A", `led1:C uno:${gnd}`],
        type,
      );
    const pins: BoardPin[] = ["D2", "D13"];
    runner.runFor(5);
    step(runner, wiring(false), pins);
    runner.runFor(5);
    expect(step(runner, wiring(false), pins).parts.led1?.lit).toBe(false);
    step(runner, wiring(true), pins);
    runner.runFor(5);
    expect(step(runner, wiring(true), pins).parts.led1?.lit).toBe(true);
  });
});

describe.each([
  ["micro", MICRO, "arduino-micro", "GND.2"],
  ["promini", PRO_MINI, "arduino-pro-mini", "GND.1"],
] as const)("%s board part + real Blink firmware", (_, sim, type, gnd) => {
  it("an LED on header pin 13 follows LED_BUILTIN", () => {
    const runner = fixture(sim, "blink"); // 100 ms on, 100 ms off
    const project = circuit(
      [
        { id: "r1", type: "resistor", props: { resistance: 220 } },
        { id: "led1", type: "led" },
      ],
      ["uno:13 r1:1", "r1:2 led1:A", `led1:C uno:${gnd}`],
      type,
    );
    const seen = new Set<boolean>();
    for (let ms = 0; ms < 600; ms += 20) {
      runner.runFor(20);
      seen.add(!!step(runner, project, ["D13"]).parts.led1?.lit);
    }
    expect([...seen].sort()).toEqual([false, true]);
  });
});
