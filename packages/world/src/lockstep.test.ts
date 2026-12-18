import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { SimulationHost, type FromWorker, type ToWorker } from "@iotsprout/sim-core";
import { physicsFactory, type BridgeFactory } from "./physicsFactory";
import { POSE_STRIDE } from "./world";
import { twoWheelCar } from "@iotsprout/robot";

const fixture = (path: string) => new URL(`../../sim-core/test/fixtures/${path}`, import.meta.url);

/**
 * A stand-in actuator bridge until T15.2: both motors at full duty while the LED pin (D13 on
 * the Uno, GP25 on the Pico) is HIGH. Blink toggles it every 100 ms.
 */
const ledDrive =
  (pin: string): BridgeFactory =>
  (engine) => {
    let high = false;
    engine.onPin((p, h) => void (p === pin && (high = h)));
    return [
      {
        name: "led-drive",
        beforeStep: (w) => {
          w.setInput("left", high ? 1 : 0);
          w.setInput("right", high ? 1 : 0);
        },
      },
    ];
  };

async function run(load: ToWorker, pin: string) {
  const sent: FromWorker[] = [];
  let t = 0;
  const queue: (() => void)[] = [];
  const host = new SimulationHost(
    (m) => sent.push(m),
    { now: () => t, schedule: (fn) => queue.push(fn) },
    physicsFactory([ledDrive(pin)]),
  );
  host.handle(load);
  host.handle({ type: "robot", robot: twoWheelCar(), world: { version: 1 } });
  await host.robotReady;
  // 63 frames of 16 ms, 7 ms short of a whole millisecond count on purpose: lockstep only
  // runs whole ms and carries the rest.
  for (let i = 0; i < 63; i++) {
    t += 15.9;
    queue.shift()?.();
  }
  return sent;
}

describe("Lockstep in SimulationHost", () => {
  for (const [board, load, pin] of [
    ["uno", { type: "load", hex: readFileSync(fixture("blink.hex"), "utf8") }, "D13"],
    [
      "rp2040",
      {
        type: "load",
        board: "rp2040",
        bin: readFileSync(fixture("pico/blink.bin")).toString("base64"),
      },
      "D25",
    ],
  ] as const) {
    it(`steps physics 1 ms per CPU ms and streams poses (${board})`, async () => {
      const sent = await run(load as ToWorker, pin);
      const world = sent.find((m) => m.type === "world");
      expect(world).toMatchObject({ bodies: [{ id: "chassis" }, { id: "left" }, { id: "right" }] });
      const poses = sent.filter((m) => m.type === "poses");
      expect(poses.length).toBeGreaterThan(30);
      const last = poses.at(-1)!;
      expect(last.poses).toBeInstanceOf(Float32Array);
      expect(last.poses.length).toBe(3 * POSE_STRIDE);
      // ~1 s of Blink: driving half the time, so the car moved forward.
      expect(last.poses[0]).toBeGreaterThan(0.1);
    });
  }

  it("gives the same trajectory on every run, whatever the frame timing", async () => {
    const hex = readFileSync(fixture("blink.hex"), "utf8");
    const a = await run({ type: "load", hex }, "D13");
    const b = await run({ type: "load", hex }, "D13");
    const at = (s: FromWorker[], ms: number) =>
      s.find((m): m is Extract<FromWorker, { type: "poses" }> => m.type === "poses" && m.ms >= ms)!;
    expect(Array.from(at(a, 800).poses)).toEqual(Array.from(at(b, at(a, 800).ms).poses));
  });

  it("refuses robots without a physics factory and rejects bad specs", async () => {
    const sent: FromWorker[] = [];
    const plain = new SimulationHost((m) => sent.push(m), { schedule: () => {} });
    plain.handle({ type: "robot", robot: {}, world: {} });
    expect(sent.at(-1)).toMatchObject({
      type: "error",
      message: "This simulator has no 3D sandbox",
    });

    const host = new SimulationHost((m) => sent.push(m), { schedule: () => {} }, physicsFactory());
    host.handle({ type: "load", hex: readFileSync(fixture("blink.hex"), "utf8") });
    host.handle({
      type: "robot",
      robot: { version: 1, chassis: { size: [-1, 1, 1], mass: 1 } },
      world: { version: 1 },
    });
    await host.robotReady;
    expect(sent.at(-1)).toMatchObject({ type: "error" });
  });
});
