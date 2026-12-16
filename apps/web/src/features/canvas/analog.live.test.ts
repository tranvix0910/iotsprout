import { readFileSync } from "node:fs";
import type { Part, Project } from "@iotsprout/circuit";
import { SimulationHost, type FromWorker } from "@iotsprout/sim-core";
import { describe, expect, it } from "vitest";
import { inputCommands, liveFrame, PinTracker } from "./live";

const hex = (name: string) =>
  readFileSync(
    new URL(`../../../../../packages/sim-core/test/fixtures/${name}.hex`, import.meta.url),
    "utf8",
  );

function project(parts: Omit<Part, "x" | "y" | "rotation">[], wires: string[]): Project {
  return {
    version: 1,
    board: "arduino-uno",
    code: "",
    parts: [{ id: "uno", type: "arduino-uno", props: {} }, ...parts].map((p) => ({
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

/**
 * Runs a fixture in SimulationHost (the worker's logic) with a fake clock, the analog circuit
 * set up as useSimulation does on Run, and the canvas updated on every modes and pins message.
 */
function run(name: string, p: Project) {
  const tracker = new PinTracker();
  tracker.useAnalog(p);
  let t = 0;
  let serial = "";
  const queue: (() => void)[] = [];
  let last: ReturnType<typeof liveFrame> | undefined;
  const update = () => {
    const frame = liveFrame(p, tracker);
    for (const cmd of inputCommands(last?.resolution, frame.resolution)) host.handle(cmd);
    last = frame;
  };
  const host: SimulationHost = new SimulationHost(
    (m: FromWorker) => {
      if (m.type === "serial") serial += m.text;
      if (m.type === "modes") {
        tracker.setModes(m);
        update();
      }
      if (m.type !== "pins") return;
      tracker.apply(m.changes, m.ms);
      update();
    },
    { now: () => t, schedule: (fn) => queue.push(fn), budgetMs: 1e9 },
  );
  host.handle({ type: "load", hex: hex(name) });
  const frames = (n: number) => {
    for (let i = 0; i < n; i++) {
      t += 16;
      queue.shift()?.();
    }
    return last!;
  };
  return { frames, serial: () => serial };
}

describe("analog circuits in the run loop", () => {
  it("Blink through an NPN switch: the LED on the collector follows D13", () => {
    const p = project(
      [
        { id: "r1", type: "resistor", props: { resistance: 220 } },
        { id: "led1", type: "led", props: {} },
        { id: "q1", type: "bjt-2n2222", props: {} },
        { id: "rb", type: "resistor", props: { resistance: 1000 } },
      ],
      ["uno:5V r1:1", "r1:2 led1:A", "led1:C q1:C", "q1:E uno:GND.1", "uno:13 rb:1", "rb:2 q1:B"],
    );
    const { frames } = run("blink", p);
    const seen = new Set<string>();
    for (let i = 0; i < 80; i++) {
      const f = frames(1);
      seen.add(`${!!f.props.led1?.value}/${!!f.board.outputs.D13}`);
    }
    expect([...seen].sort()).toEqual(["false/false", "true/true"]);
  });

  it("Blink into an RC: A0 rises and falls between the rails instead of jumping", () => {
    // D13 → 10 kΩ → A0, 10 µF to GND: τ = 0.1 s, the same as Blink's half period.
    const p = project(
      [
        { id: "r1", type: "resistor", props: { resistance: 10000 } },
        { id: "c1", type: "capacitor-electrolytic", props: { capacitance: 10e-6 } },
      ],
      ["uno:13 r1:1", "r1:2 uno:A0", "uno:A0 c1:+", "c1:- uno:GND.1"],
    );
    const { frames } = run("blink", p);
    frames(60);
    const volts: number[] = [];
    for (let i = 0; i < 60; i++) volts.push(frames(1).resolution.analog.A0 ?? -1);
    // Steady state of a 100 ms/100 ms square wave into τ = 100 ms: 5/(1 + e) to 5e/(1 + e).
    expect(Math.min(...volts)).toBeGreaterThan(1.1);
    expect(Math.max(...volts)).toBeLessThan(3.9);
    expect(Math.max(...volts) - Math.min(...volts)).toBeGreaterThan(1.5);
  });

  it("a 7805 on a 9 V battery reads 512 on A0 through a 10k/10k divider", () => {
    const p = project(
      [
        { id: "bat", type: "battery-9v", props: {} },
        { id: "u1", type: "regulator-7805", props: {} },
        { id: "r1", type: "resistor", props: { resistance: 10000 } },
        { id: "r2", type: "resistor", props: { resistance: 10000 } },
      ],
      [
        "bat:+ u1:IN",
        "bat:- u1:GND",
        "u1:GND uno:GND.1",
        "u1:OUT r1:1",
        "r1:2 r2:1",
        "r2:2 uno:GND.2",
        "r1:2 uno:A0",
      ],
    );
    const { frames, serial } = run("analog_read", p);
    frames(40);
    const reads = serial().trim().split(/\s+/).map(Number).slice(-5);
    expect(reads.length).toBe(5);
    // 2.5 V · 1024 / 5 V = 512.
    for (const r of reads) expect(Math.abs(r - 512)).toBeLessThanOrEqual(3);
  });
});
