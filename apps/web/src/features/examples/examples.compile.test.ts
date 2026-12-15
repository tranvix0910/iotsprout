/**
 * Compiles every starter example with the real compiler service and runs it in the simulator
 * with its circuit, checking what the learner should see. Needs COMPILER_URL (see
 * docs/SETUP.md); skipped without it.
 */
import type { Project } from "@iotsprout/circuit";
import { SimulationHost, type FromWorker } from "@iotsprout/sim-core";
import { beforeAll, describe, expect, it } from "vitest";
import { inputCommands, liveFrame, PinTracker, type LiveFrame } from "../canvas/live";
import { exampleById, EXAMPLES } from "./examples";

const URL_ = process.env.COMPILER_URL;
const hexes = new Map<string, string>();

/** Runs firmware against a circuit the way the playground does, on a fake 16 ms clock. */
function simulate(hex: string, getProject: () => Project) {
  const tracker = new PinTracker();
  let t = 0;
  let serial = "";
  const queue: (() => void)[] = [];
  let last: LiveFrame | undefined;
  const host: SimulationHost = new SimulationHost(
    (m: FromWorker) => {
      if (m.type === "serial") serial += m.text;
      if (m.type === "error") throw new Error(m.message);
      if (m.type === "modes") tracker.setModes(m);
      if (m.type !== "pins") return;
      tracker.apply(m.changes, m.ms);
      const frame = liveFrame(getProject(), tracker);
      for (const cmd of inputCommands(last?.resolution, frame.resolution)) host.handle(cmd);
      last = frame;
    },
    { now: () => t, schedule: (fn) => queue.push(fn), budgetMs: 1e9 },
  );
  host.handle({ type: "load", hex });
  return {
    /** Advances by about `ms` simulated milliseconds and returns the latest frame. */
    run(ms: number) {
      for (let i = 0; i < Math.ceil(ms / 16); i++) {
        t += 16;
        queue.shift()?.();
      }
      return last!;
    },
    get serial() {
      return serial;
    },
    send: (text: string) => host.handle({ type: "serialIn", text }),
    tracker,
  };
}

const project = (id: string) => structuredClone(exampleById(id)!.project);
const sim = (id: string, p = project(id)) => simulate(hexes.get(id)!, () => p);

// Each test simulates several seconds of the board, which takes longer than that on slow CI.
describe.skipIf(!URL_)("starter examples compile and run", { timeout: 60_000 }, () => {
  beforeAll(async () => {
    await Promise.all(
      EXAMPLES.map(async (e) => {
        const res = await fetch(new URL("/compile", URL_), {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ code: e.project.code }),
        });
        const body = (await res.json()) as { ok: boolean; hex?: string; log: string };
        if (!body.ok || !body.hex) throw new Error(`${e.id} failed to compile:\n${body.log}`);
        hexes.set(e.id, body.hex);
      }),
    );
  }, 180_000);

  it("Blink turns the LED on and off once a second", () => {
    const s = sim("blink");
    expect(s.run(500).props.led1?.value).toBe(true);
    expect(s.run(1000).props.led1?.value).toBe(false);
    expect(s.run(1000).props.led1?.value).toBe(true);
  });

  it("Button lights the LED only while pressed", () => {
    const p = project("button");
    const s = sim("button", p);
    expect(s.run(100).props.led1?.value).toBe(false);
    p.parts = p.parts.map((x) =>
      x.id === "btn1" ? { ...x, props: { ...x.props, pressed: true } } : x,
    );
    expect(s.run(100).props.led1?.value).toBe(true);
  });

  it("Fade lights the LED with a PWM duty that rises and falls", () => {
    const s = sim("fade");
    const widths: number[] = [];
    for (let i = 0; i < 30; i++) {
      const f = s.run(100);
      const w = s.tracker.pulseWidth("D9");
      if (w !== undefined && f.props.led1?.value) widths.push(w);
    }
    // ~490 Hz PWM: a ~2 ms period, so the HIGH pulse runs from near 0 to near 2 ms.
    expect(Math.min(...widths)).toBeLessThan(0.6);
    expect(Math.max(...widths)).toBeGreaterThan(1.4);
  });

  it("Serial prints a greeting and a counter, and echoes input", () => {
    const s = sim("serial");
    s.run(1200);
    expect(s.serial).toContain("Hello from IoTSprout!");
    expect(s.serial).toMatch(/count = 0\r\ncount = 1\r\n/);
    s.send("hi\n");
    s.run(1500);
    expect(s.serial).toContain("You sent: hi");
  });

  it("Potentiometer prints the knob position", () => {
    const p = project("potentiometer");
    const s = sim("potentiometer", p);
    s.run(300);
    const last = () => Number(s.serial.trim().split(/\r?\n/).at(-1));
    expect(Math.abs(last() - 512)).toBeLessThan(25);
    p.parts = p.parts.map((x) => (x.id === "pot1" ? { ...x, props: { value: 100 } } : x));
    s.run(300);
    expect(Math.abs(last() - 100)).toBeLessThan(25);
  });

  it("Servo sweeps across its range", () => {
    const s = sim("servo");
    const angles: number[] = [];
    for (let i = 0; i < 50; i++) {
      const a = s.run(100).props.servo1?.angle;
      if (typeof a === "number") angles.push(a);
    }
    expect(Math.min(...angles)).toBeLessThan(20);
    expect(Math.max(...angles)).toBeGreaterThan(160);
  });

  it("Buzzer melody plays several different notes", () => {
    const s = sim("melody");
    const notes = new Set<number>();
    for (let i = 0; i < 60; i++) {
      const hz = s.run(100).tones.bz1;
      if (hz) notes.add(Math.round(hz / 10) * 10);
    }
    // C4, G4, A4, F4, E4, D4 (rounded to 10 Hz)
    expect(notes.size).toBeGreaterThanOrEqual(5);
    for (const hz of [260, 390, 440]) expect(notes).toContain(hz);
  });

  it("Traffic light shows green, then yellow, then red, one at a time", () => {
    const s = sim("traffic-light");
    const lit = () => {
      const f = s.run(0);
      return ["led1", "led2", "led3"].filter((id) => f.props[id]?.value);
    };
    s.run(1500);
    expect(lit()).toEqual(["led3"]); // green on pin 11
    s.run(2000);
    expect(lit()).toEqual(["led2"]); // yellow on pin 12
    s.run(1000);
    expect(lit()).toEqual(["led1"]); // red on pin 13
  });
});
