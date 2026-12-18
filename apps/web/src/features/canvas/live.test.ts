import { readFileSync } from "node:fs";
import type { Part, Project } from "@iotsprout/circuit";
import { SimulationHost, type FromWorker, type SimBoard } from "@iotsprout/sim-core";
import { describe, expect, it } from "vitest";
import { inputCommands, liveFrame, PinTracker, servoAngle } from "./live";

const hex = (name: string) =>
  readFileSync(
    new URL(`../../../../../packages/sim-core/test/fixtures/${name}.hex`, import.meta.url),
    "utf8",
  );

function project(
  parts: Omit<Part, "x" | "y" | "rotation">[],
  wires: string[],
  board: Project["board"] = "arduino-uno",
): Project {
  return {
    version: 1,
    board,
    code: "",
    parts: [{ id: "uno", type: board, props: {} }, ...parts].map((p) => ({
      x: 0,
      y: 0,
      rotation: 0,
      ...p,
    })),
    wires: wires.map((spec, i) => {
      const [from, to] = spec.split(" ").map((e) => {
        const [part = "", pin = ""] = e.split(/:(.*)/s);
        return { part, pin };
      });
      return { id: `w${i}`, from: from!, to: to!, color: "green", points: [] };
    }),
  };
}

/** Runs a fixture in SimulationHost (the worker's logic) with a fake clock. */
function run(name: string, getProject: () => Project, board?: SimBoard) {
  const tracker = new PinTracker();
  let t = 0;
  const queue: (() => void)[] = [];
  let last: ReturnType<typeof liveFrame> | undefined;
  const host: SimulationHost = new SimulationHost(
    (m: FromWorker) => {
      if (m.type === "modes") tracker.setModes(m);
      if (m.type !== "pins") return;
      tracker.apply(m.changes, m.ms);
      const frame = liveFrame(getProject(), tracker);
      for (const cmd of inputCommands(last?.resolution, frame.resolution)) host.handle(cmd);
      last = frame;
    },
    { now: () => t, schedule: (fn) => queue.push(fn), budgetMs: 1e9 },
  );
  host.handle({ type: "load", hex: hex(name), board });
  const frames = (n: number) => {
    for (let i = 0; i < n; i++) {
      t += 16;
      queue.shift()?.();
    }
    return last!;
  };
  return { frames, tracker };
}

describe("live part state", () => {
  it("Blink lights the LED and the on-board LED", () => {
    const p = project(
      [
        { id: "r1", type: "resistor", props: { resistance: 220 } },
        { id: "led1", type: "led", props: {} },
      ],
      ["uno:13 r1:1", "r1:2 led1:A", "led1:C uno:GND.1"],
    );
    const { frames } = run("blink", () => p);
    const seen = new Set<boolean>();
    for (let i = 0; i < 80; i++) seen.add(frames(1).props.led1?.value as boolean);
    expect(seen).toEqual(new Set([true, false]));
  });

  it("a pressed button on the canvas drives the button sketch", () => {
    let pressed = false;
    const make = () =>
      project(
        [
          { id: "btn", type: "pushbutton", props: { pressed } },
          { id: "r1", type: "resistor", props: {} },
          { id: "led1", type: "led", props: {} },
        ],
        ["uno:2 btn:1.l", "btn:2.r uno:GND.1", "uno:13 r1:1", "r1:2 led1:A", "led1:C uno:GND.2"],
      );
    let p = make();
    const { frames } = run("button", () => p);
    expect(frames(10).props.led1?.value).toBe(false);
    pressed = true;
    p = make();
    frames(10);
    expect(frames(10).props.led1?.value).toBe(true);
  });

  it("the servo rotates to the angle the sketch writes", () => {
    const p = project(
      [{ id: "servo1", type: "servo", props: {} }],
      ["uno:9 servo1:PWM", "uno:5V servo1:V+", "servo1:GND uno:GND.1"],
    );
    const { frames } = run("servo", () => p);
    const angle = frames(30).props.servo1?.angle as number;
    expect(Math.abs(angle - 90)).toBeLessThanOrEqual(3);
  });

  it("the buzzer sounds at the tone() frequency", () => {
    const p = project(
      [{ id: "bz1", type: "buzzer", props: {} }],
      ["uno:8 bz1:2", "bz1:1 uno:GND.1"],
    );
    const { frames } = run("tone", () => p);
    const frame = frames(20);
    expect(frame.props.bz1).toEqual({ hasSignal: true });
    expect(Math.abs(frame.tones.bz1! - 440)).toBeLessThan(5);
  });

  it("the potentiometer feeds analogRead", () => {
    const p = project(
      [{ id: "pot", type: "potentiometer", props: { value: 512 } }],
      ["uno:5V pot:VCC", "pot:GND uno:GND.1", "pot:SIG uno:A0"],
    );
    const { frames } = run("analog_read", () => p);
    expect(frames(5).resolution.analog.A0).toBeCloseTo(2.5, 1);
  });

  it.each([
    ["arduino-leonardo", "leonardo", "leonardo/blink", "13", "GND.1", "led13"],
    ["franzininho", "attiny85", "attiny85/blink", "PB1", "GND.1", "led1"],
    ["arduino-micro", "micro", "micro/blink", "13", "GND.2", "led"],
    ["arduino-pro-mini", "promini", "promini/blink", "13", "GND.1", "led"],
  ] as const)("%s Blink lights an LED and the on-board LED", (board, sim, file, pin, gnd, prop) => {
    const p = project(
      [
        { id: "r1", type: "resistor", props: { resistance: 220 } },
        { id: "led1", type: "led", props: {} },
      ],
      [`uno:${pin} r1:1`, "r1:2 led1:A", `led1:C uno:${gnd}`],
      board,
    );
    const { frames } = run(file, () => p, sim);
    const seen = new Set<string>();
    for (let i = 0; i < 80; i++) {
      const f = frames(1);
      seen.add(`${f.props.led1?.value}/${f.props.uno?.[prop]}`);
    }
    expect(seen).toEqual(new Set(["true/true", "false/false"]));
  });

  it("maps servo pulse widths like Servo.h", () => {
    expect(servoAngle(0.544)).toBe(0);
    expect(servoAngle(2.4)).toBe(180);
    expect(servoAngle(1.472)).toBe(90);
  });

  it("releases an input when it is no longer driven", () => {
    const a = { parts: {}, inputs: { D2: false }, analog: {}, netLevels: [] };
    const b = { parts: {}, inputs: {}, analog: {}, netLevels: [] };
    expect(inputCommands(a, b)).toEqual([{ type: "releasePin", pin: "D2" }]);
  });
});
