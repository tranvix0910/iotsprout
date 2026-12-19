import { beforeAll, describe, expect, it } from "vitest";
import { kiwiDrive, mecanumCar, tank } from "@iotsprout/robot";
import { runHeadless } from "../lockstep";
import { headingOf } from "../math";
import { initPhysics } from "../rapier";
import type { InputEvent } from "../world";
import { mecanumVelocity, rollerAxis, rollerImpulse } from "./rollerWheel";
import { trackStep } from "./track";

beforeAll(() => initPhysics());

const at0 = (ids: string[], v: number[]): InputEvent[] =>
  ids.map((id, i) => ({ step: 0, id, value: v[i]! }));
const MEC = ["drv1:A", "drv1:B", "drv2:A", "drv2:B"]; // fl, fr, rl, rr
const KIWI = ["drv1:A", "drv1:B", "drv2:A"];
const TANK = ["l298n1:A", "l298n1:B"];
const flat = {
  version: 1 as const,
  floor: { kind: "flat" as const, size: [10, 10] as [number, number] },
};

describe("rollerWheel", () => {
  it("puts a mecanum roller at 45° between the axle and the rolling direction", () => {
    // Axle along −z (a left wheel), floor normal up: rolling direction f = a × n = +x.
    const r = rollerAxis({ x: 0, y: 0, z: -1 }, { x: 0, y: 1, z: 0 }, 45);
    expect(r.x).toBeCloseTo(Math.SQRT1_2, 9);
    expect(r.z).toBeCloseTo(-Math.SQRT1_2, 9);
    expect(r.y).toBeCloseTo(0, 9);
    // An omni wheel's roller runs along the rim: it grips only in the rolling direction.
    const o = rollerAxis({ x: 0, y: 0, z: -1 }, { x: 0, y: 1, z: 0 }, 90);
    expect(o.x).toBeCloseTo(1, 9);
    expect(o.z).toBeCloseTo(0, 9);
  });

  it("cancels slip along the roller only, inside the friction limit", () => {
    const r = { x: 1, y: 0, z: 0 };
    // 0.2 m/s slip along r, 0.3 across: only the 0.2 counts. k = 10 /kg → J = −0.02 N·s.
    expect(rollerImpulse({ x: 0.2, y: 0, z: 0.3 }, r, 10, 1, 1)).toBeCloseTo(-0.02, 12);
    expect(rollerImpulse({ x: 0, y: 0, z: 0.3 }, r, 10, 1, 1)).toBeCloseTo(0, 12);
    // Shared by two contacts, and capped at μ·N·dt.
    expect(rollerImpulse({ x: 0.2, y: 0, z: 0 }, r, 10, 2, 1)).toBeCloseTo(-0.01, 12);
    expect(rollerImpulse({ x: 0.2, y: 0, z: 0 }, r, 10, 1, 0.005)).toBe(-0.005);
    expect(rollerImpulse({ x: 0.2, y: 0, z: 0 }, r, 10, 1, 0)).toBe(0);
  });

  it("gives the textbook mecanum kinematics", () => {
    // r = 30 mm, lx = 75 mm, ly = 90 mm (the W5 sample).
    const k = (w: [number, number, number, number]) => mecanumVelocity(w, 0.03, 0.075, 0.09);
    expect(k([10, 10, 10, 10])).toEqual({ vx: 0.3, vy: 0, omega: 0 });
    const s = k([-10, 10, 10, -10]);
    expect(s.vx).toBe(0);
    expect(s.vy).toBeCloseTo(0.3, 12);
    expect(k([-10, 10, -10, 10]).omega).toBeCloseTo((0.03 * 40) / (4 * 0.165), 12);
  });
});

describe("W5 mecanum car in the world", () => {
  const run = (duty: number[]) =>
    runHeadless({ robot: mecanumCar(), world: flat, ms: 2000, inputs: at0(MEC, duty) });

  it("drives straight with all four wheels forward", async () => {
    const w = await run([0.5, 0.5, 0.5, 0.5]);
    const t = w.chassis.translation();
    expect(t.x).toBeGreaterThan(0.4);
    expect(Math.abs(t.z)).toBeLessThan(0.02);
    expect(Math.abs(headingOf(w.chassis.rotation()))).toBeLessThan(2);
    w.free();
  });

  it("strafes sideways without turning: front-left and rear-right back, the others forward", async () => {
    // Front-left and rear-right backward, front-right and rear-left forward: to the left (−z),
    // vy = r/4·(−fl + fr + rl − rr) > 0 in the textbook frame (y to the left).
    const w = await run([-0.5, 0.5, 0.5, -0.5]);
    const t = w.chassis.translation();
    expect(t.z).toBeLessThan(-0.4);
    expect(Math.abs(t.x)).toBeLessThan(0.03);
    expect(Math.abs(headingOf(w.chassis.rotation()))).toBeLessThan(2);
    // Reversed: to the right.
    const back = await run([0.5, -0.5, -0.5, 0.5]);
    expect(back.chassis.translation().z).toBeGreaterThan(0.4);
    w.free();
    back.free();
  });

  it("strafes as fast as it drives forward, as the kinematics predict", async () => {
    const f = await run([0.5, 0.5, 0.5, 0.5]);
    const s = await run([-0.5, 0.5, 0.5, -0.5]);
    const fx = f.chassis.translation().x,
      sz = -s.chassis.translation().z;
    expect(Math.abs(sz - fx) / fx).toBeLessThan(0.1);
    f.free();
    s.free();
  });

  it("drives a diagonal with only two wheels", async () => {
    // Front-right and rear-left forward: vx = vy, forward and to the left at 45°.
    const w = await run([0, 0.5, 0.5, 0]);
    const t = w.chassis.translation();
    expect(t.x).toBeGreaterThan(0.15);
    expect(Math.abs(-t.z - t.x) / t.x).toBeLessThan(0.15);
    w.free();
  });

  it("spins on the spot with the left side back and the right side forward", async () => {
    const w = await run([-0.5, 0.5, -0.5, 0.5]);
    expect(Math.abs(headingOf(w.chassis.rotation()))).toBeGreaterThan(45);
    expect(Math.hypot(w.chassis.translation().x, w.chassis.translation().z)).toBeLessThan(0.03);
    w.free();
  });

  it("stays put when the wheels are braked", async () => {
    const w = await run([0, 0, 0, 0]);
    expect(Math.hypot(w.chassis.translation().x, w.chassis.translation().z)).toBeLessThan(0.005);
    w.free();
  });
});

describe("W6 kiwi drive in the world", () => {
  it("spins on the spot with all three wheels forward", async () => {
    const w = await runHeadless({
      robot: kiwiDrive(),
      world: flat,
      ms: 1000,
      inputs: at0(KIWI, [0.5, 0.5, 0.5]),
    });
    // Counter-clockwise from above: the heading grows.
    expect(headingOf(w.chassis.rotation())).toBeGreaterThan(30);
    expect(Math.hypot(w.chassis.translation().x, w.chassis.translation().z)).toBeLessThan(0.03);
    w.free();
  });

  it("drives forward with wheel 1 still and wheels 2 and 3 opposite", async () => {
    // Wheel 2 at 120° and wheel 3 at 240°: v_i = −sin(θ_i)·vx..., so +, − gives +x.
    const w = await runHeadless({
      robot: kiwiDrive(),
      world: flat,
      ms: 2000,
      inputs: at0(KIWI, [0, -0.5, 0.5]),
    });
    const t = w.chassis.translation();
    expect(t.x).toBeGreaterThan(0.3);
    expect(Math.abs(t.z)).toBeLessThan(0.03);
    expect(Math.abs(headingOf(w.chassis.rotation()))).toBeLessThan(3);
    w.free();
  });
});

describe("track", () => {
  it("solves belt and ground together: a free belt reaches u₀, a held one stalls", () => {
    // No contacts: the belt spins up towards u₀ = 0.1 m/s.
    let b = { speed: 0, mass: 0.1 };
    for (let i = 0; i < 2000; i++)
      b = { ...b, speed: trackStep(b, { c: 5, u0: 0.1 }, [], 0.001).speed };
    expect(b.speed).toBeCloseTo(0.1, 6);
    // A contact that cannot move (k tiny: a heavy vehicle on full grip) holds the belt.
    const held = trackStep(
      { speed: 0, mass: 0.1 },
      { c: 5, u0: 0.1 },
      [{ vf: 0, k: 1e-6, limit: 10 }],
      0.001,
    );
    expect(Math.abs(held.speed)).toBeLessThan(1e-4);
    // With a small friction limit the belt slips and keeps most of its speed.
    const slip = trackStep(
      { speed: 0.1, mass: 0.1 },
      { c: 5, u0: 0.1 },
      [{ vf: 0, k: 1e-6, limit: 1e-5 }],
      0.001,
    );
    expect(slip.speed).toBeGreaterThan(0.099);
    expect(slip.impulses[0]).toBeCloseTo(1e-5, 12);
  });
});

describe("W7 tank in the world", () => {
  it("drives straight at about the belt speed", async () => {
    const w = await runHeadless({
      robot: tank(),
      world: flat,
      ms: 2000,
      inputs: at0(TANK, [0.5, 0.5]),
    });
    const t = w.chassis.translation();
    expect(t.x).toBeGreaterThan(0.3);
    expect(Math.abs(t.z)).toBeLessThan(0.02);
    w.free();
  });

  it("turns on the spot, slower than it would with no side friction", async () => {
    const w = await runHeadless({
      robot: tank(),
      world: flat,
      ms: 2000,
      inputs: at0(TANK, [-0.5, 0.5]),
    });
    expect(headingOf(w.chassis.rotation())).toBeGreaterThan(45);
    expect(Math.hypot(w.chassis.translation().x, w.chassis.translation().z)).toBeLessThan(0.03);
    w.free();
  });

  it("climbs a 15° ramp", async () => {
    // 0.75 m long, 0.2 m high: atan(0.2 / 0.75) = 14.9°. Its far end is a drop, so watch the top.
    let top = 0;
    const w = await runHeadless({
      robot: tank(),
      world: {
        ...flat,
        ramps: [{ position: [0.7, 0], length: 0.75, width: 0.4, height: 0.2 }],
      },
      ms: 3000,
      inputs: at0(TANK, [0.8, 0.8]),
      onStep: (w) => void (top = Math.max(top, w.chassis.translation().y)),
    });
    expect(top).toBeGreaterThan(0.18);
    w.free();
  });
});
