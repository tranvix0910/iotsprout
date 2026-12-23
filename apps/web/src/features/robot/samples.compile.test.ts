/**
 * The sample robot project runs end to end: the compiled sketch drives the 2WD car through the
 * L298N and actuator bridge, the HC-SR04 reads the walls through the sensor bridge, and the car
 * turns away before it touches one. Needs COMPILER_URL (docs/SETUP.md); skipped without it.
 */
import { modelBindings } from "@iotsprout/circuit";
import { SimulationHost, type FromWorker, type PhysicsTelemetry } from "@iotsprout/sim-core";
import { actuatorBridge, physicsFactory, sensorBridge } from "@iotsprout/world";
import { describe, expect, it } from "vitest";
import { ROBOT_EXAMPLES } from "./samples";

const URL_ = process.env.COMPILER_URL;

async function compile(code: string) {
  const res = await fetch(new URL("/compile", URL_), {
    method: "POST",
    headers: { "content-type": "application/json", connection: "close" },
    body: JSON.stringify({ code, board: "arduino:avr:uno" }),
  });
  const body = (await res.json()) as { ok: boolean; hex?: string; log: string };
  expect(body.ok, body.log).toBe(true);
  return body;
}

/** Runs a sample project for `ms` of simulated time; returns every telemetry frame. */
async function runSample(id: string, ms: number) {
  const { project } = ROBOT_EXAMPLES.find((e) => e.id === id)!;
  const body = await compile(project.code);
  let t = 0;
  const queue: (() => void)[] = [];
  const frames: PhysicsTelemetry[] = [];
  let serial = "";
  const host = new SimulationHost(
    (m: FromWorker) => {
      if (m.type === "error") throw new Error(m.message);
      if (m.type === "serial") serial += m.text;
      if (m.type === "poses" && m.telemetry) frames.push(m.telemetry);
    },
    { now: () => t, schedule: (fn) => queue.push(fn), budgetMs: 1e9 },
    physicsFactory([actuatorBridge(), sensorBridge]),
  );
  host.handle({ type: "load", hex: body.hex, board: "uno", models: modelBindings(project) });
  host.handle({ type: "robot", robot: project.robot, world: project.world, seed: 1 });
  await host.robotReady;
  for (let i = 0; i < ms / 16; i++) {
    t += 16;
    queue.shift()?.();
  }
  /** The last frame at or before simulated time `s` seconds. */
  const at = (s: number) => frames.filter((f) => f.step <= s * 1000).at(-1)!;
  return { frames, serial, at };
}

describe.skipIf(!URL_)("sample robot projects", { timeout: 120_000 }, () => {
  it("the mecanum car drives forward, then strafes left without turning", async () => {
    const { at, serial } = await runSample("robot-mecanum", 3200);
    expect(serial).toContain("strafe left");
    const a = at(1.5),
      b = at(3);
    expect(a.position[0]).toBeGreaterThan(0.25); // forward
    expect(Math.abs(a.position[2])).toBeLessThan(0.03);
    // Strafing left is −z in the world; x barely changes and the heading stays put.
    expect(b.position[2] - a.position[2]).toBeLessThan(-0.25);
    expect(Math.abs(b.position[0] - a.position[0])).toBeLessThan(0.06);
    expect(Math.abs(b.heading)).toBeLessThan(3);
  });

  it("the kiwi drive drives forward, then spins on the spot", async () => {
    const { at } = await runSample("robot-kiwi", 3600);
    const a = at(2),
      b = at(3.5);
    expect(a.position[0]).toBeGreaterThan(0.2);
    expect(Math.abs(a.heading)).toBeLessThan(5);
    expect(Math.abs(b.heading - a.heading)).toBeGreaterThan(30);
    // It slides a little while the wheels change from driving to spinning.
    expect(Math.hypot(b.position[0] - a.position[0], b.position[2] - a.position[2])).toBeLessThan(
      0.2,
    );
  });

  it("the tank turns on the spot, then climbs the ramp", async () => {
    const { at, frames, serial } = await runSample("robot-tank", 6500);
    expect(serial).toContain("turn on the spot");
    // One full turn in 3 s: it passes the half turn and comes back to face the ramp.
    expect(Math.abs(at(1.6).heading)).toBeGreaterThan(120);
    expect(Math.abs(at(3).heading)).toBeLessThan(30);
    expect(Math.hypot(at(3).position[0], at(3).position[2])).toBeLessThan(0.05);
    const top = Math.max(...frames.map((f) => f.position[1]));
    expect(top).toBeGreaterThan(0.15);
  });

  it("the cart-pole holds its rod upright for 20 s and stays between the walls", async () => {
    const { frames, serial } = await runSample("robot-cartpole", 20_000);
    expect(frames.at(-1)!.step).toBeGreaterThan(19_000);
    // The sketch prints the rod angle it reads from the pivot encoder.
    const angles = [...serial.matchAll(/angle (-?[\d.]+)/g)].map((m) => Math.abs(Number(m[1])));
    expect(angles.length).toBeGreaterThan(50);
    expect(Math.max(...angles)).toBeLessThan(10);
    expect(Math.max(...frames.map((f) => Math.abs(f.position[0])))).toBeLessThan(1.3);
  }, 300_000);

  it("the balancing robot stands for 30 s within 10° and stays near its spot", async () => {
    const { frames } = await runSample("robot-balance", 30_000);
    expect(frames.at(-1)!.step).toBeGreaterThan(29_000);
    const late = frames.filter((f) => f.step > 500);
    expect(Math.max(...late.map((f) => Math.abs(f.pitch)))).toBeLessThan(10);
    expect(Math.max(...late.map((f) => Math.hypot(f.position[0], f.position[2])))).toBeLessThan(
      0.5,
    );
  }, 300_000);

  it("the bicycle rides 5 m upright by steering into its fall", async () => {
    const { frames, serial } = await runSample("robot-bicycle", 10_000);
    expect(frames.at(-1)!.step).toBeGreaterThan(9000);
    const late = frames.filter((f) => f.step > 500);
    // Upright: the skids would hold it at about 15° if it fell.
    expect(Math.max(...late.map((f) => Math.abs(f.roll)))).toBeLessThan(8);
    expect(frames.at(-1)!.position[0]).toBeGreaterThan(2);
    expect(Math.abs(frames.at(-1)!.position[2])).toBeLessThan(1.5);
    expect(serial).toContain("roll ");
  }, 300_000);

  it("the ballbot stands on its ball for 10 s and stays near its spot", async () => {
    const { frames } = await runSample("robot-ballbot", 10_000);
    expect(frames.at(-1)!.step).toBeGreaterThan(9000);
    const late = frames.filter((f) => f.step > 300);
    expect(
      Math.max(...late.map((f) => Math.max(Math.abs(f.pitch), Math.abs(f.roll)))),
    ).toBeLessThan(10);
    expect(Math.min(...late.map((f) => f.position[1]))).toBeGreaterThan(0.2); // still on the ball
    expect(Math.max(...late.map((f) => Math.hypot(f.position[0], f.position[2])))).toBeLessThan(1);
  }, 300_000);

  it("the ball-on-plate table rolls the ball to the centre and holds it", async () => {
    const { serial } = await runSample("robot-ball-plate", 10_000);
    // The sketch prints the ball's position it reads from the touch panel, in mm.
    const pos = [...serial.matchAll(/x (-?[\d.]+) y (-?[\d.]+)/g)].map((m) => [
      Number(m[1]),
      Number(m[2]),
    ]);
    expect(pos.length).toBeGreaterThan(30);
    expect(Math.hypot(...pos[0]!)).toBeGreaterThan(40); // it starts 64 mm off the centre
    for (const p of pos.slice(-10)) expect(Math.hypot(...p)).toBeLessThan(15);
  }, 300_000);

  it("the obstacle avoider drives, sees the wall and turns before touching it", async () => {
    const { project } = ROBOT_EXAMPLES[0]!;
    const body = await compile(project.code);

    let t = 0;
    const queue: (() => void)[] = [];
    const frames: PhysicsTelemetry[] = [];
    let serial = "";
    const host = new SimulationHost(
      (m: FromWorker) => {
        if (m.type === "error") throw new Error(m.message);
        if (m.type === "serial") serial += m.text;
        if (m.type === "poses" && m.telemetry) frames.push(m.telemetry);
      },
      { now: () => t, schedule: (fn) => queue.push(fn), budgetMs: 1e9 },
      physicsFactory([actuatorBridge(), sensorBridge]),
    );
    host.handle({ type: "load", hex: body.hex, board: "uno", models: modelBindings(project) });
    host.handle({ type: "robot", robot: project.robot, world: project.world, seed: 1 });
    await host.robotReady;
    for (let i = 0; i < 10_000 / 16; i++) {
      t += 16;
      queue.shift()?.();
    }
    const last = frames.at(-1)!;
    expect(last.step).toBeGreaterThan(9000);
    // It moved, it turned, and it never left the 2 m room (walls at ±1 m).
    const xs = frames.map((f) => f.position[0]);
    expect(Math.max(...xs) - Math.min(...xs)).toBeGreaterThan(0.5);
    const headings = new Set(frames.map((f) => Math.round(f.heading / 30)));
    expect(headings.size).toBeGreaterThan(3);
    for (const f of frames) {
      expect(Math.abs(f.position[0])).toBeLessThan(0.98);
      expect(Math.abs(f.position[2])).toBeLessThan(0.98);
    }
    // The sketch printed sonar readings that went below the 25 cm threshold at least once.
    const cm = serial.trim().split(/\r?\n/).map(Number);
    expect(Math.min(...cm)).toBeLessThan(25);
    expect(last.inputs["l298n1:A"]).toBeDefined();
  });

  it("the RC car follows the transmitter's channels through the receiver's PPM", async () => {
    const { project } = ROBOT_EXAMPLES.find((e) => e.id === "robot-rc-car")!;
    const body = await compile(project.code);
    let t = 0;
    const queue: (() => void)[] = [];
    let last: PhysicsTelemetry | undefined;
    let serial = "";
    const host = new SimulationHost(
      (m: FromWorker) => {
        if (m.type === "error") throw new Error(m.message);
        if (m.type === "serial") serial += m.text;
        if (m.type === "poses" && m.telemetry) last = m.telemetry;
      },
      { now: () => t, schedule: (fn) => queue.push(fn), budgetMs: 1e9 },
      physicsFactory([actuatorBridge(), sensorBridge]),
    );
    host.handle({ type: "load", hex: body.hex, board: "uno", models: modelBindings(project) });
    host.handle({ type: "robot", robot: project.robot, world: project.world, seed: 1 });
    await host.robotReady;
    const runMs = (ms: number) => {
      for (let i = 0; i < ms / 16; i++) {
        t += 16;
        queue.shift()?.();
      }
      return last!;
    };
    // The same messages the Transmitter sends (channelMicros: sticks centred).
    const sticks = (roll: number, pitch: number) => {
      host.handle({ type: "input", part: "rx1", name: "ch1", value: roll });
      host.handle({ type: "input", part: "rx1", name: "ch2", value: pitch });
    };
    sticks(1500, 1500);
    const rest = runMs(1000);
    expect(serial).toMatch(/ch1 1[45]\d\d ch2 1[45]\d\d/);
    // Pitch forward: both wheels forward, the car leaves its spawn at x = -0.5 heading +x.
    sticks(1500, 2000);
    const fwd = runMs(500); // short: the room is 2 m wide
    expect(serial).toMatch(/ch2 (199\d|200\d)/);
    expect(fwd.position[0] - rest.position[0]).toBeGreaterThan(0.1);
    // Hand check: a TT motor's 200 rpm at 6 V on a 65 mm wheel is 0.68 m/s (0.70 at 6.2 V).
    expect(fwd.velocity[0]).toBeGreaterThan(0.55);
    expect(fwd.velocity[0]).toBeLessThan(0.8);
    // Roll right with no pitch: the wheels turn opposite ways, the car spins in place.
    sticks(2000, 1500);
    const coasted = runMs(300); // it first coasts out of the forward run
    // Sum the heading change in 48 ms steps (well under half a turn each) so a wrap past
    // ±180° cannot hide or fake the spin.
    let turned = 0;
    let prev = coasted.heading;
    for (let k = 0; k < 20; k++) {
      const h = runMs(48).heading;
      turned += ((h - prev + 540) % 360) - 180;
      prev = h;
    }
    const spun = last!;
    // Hand check: ±0.7 m/s on a 0.15 m track is 9.3 rad/s (535°/s) without slip; roll right
    // turns clockwise seen from above, which lowers the heading.
    expect(turned).toBeLessThan(-250);
    expect(turned).toBeGreaterThan(-600);
    expect(
      Math.hypot(spun.position[0] - coasted.position[0], spun.position[2] - coasted.position[2]),
    ).toBeLessThan(0.15);
  });
});
