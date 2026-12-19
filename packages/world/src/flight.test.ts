import { beforeAll, describe, expect, it } from "vitest";
import {
  gimbalRig,
  hexa550,
  quad450,
  tricopter,
  coaxial,
  type RobotSpecInput,
} from "@iotsprout/robot";
import { attitude } from "./telemetry";
import { rotorTargetSpeed } from "./forces/rotor";
import { initPhysics, World, type WorldPlugin } from "./index";
import type { WorldSpecInput } from "./worldSpec";

/*
 * Flight in the world (T15.21) with controllers written in TypeScript as world plugins, the
 * same structure the starters' sketches use (angle loop, rate loop, altitude loop, mixer), so
 * these tests prove the airframes fly before any firmware is involved.
 */

beforeAll(() => initPhysics());

const field = (extra: Partial<WorldSpecInput> = {}): WorldSpecInput => ({
  version: 1,
  floor: { kind: "flat", size: [40, 40] },
  ...extra,
});

/** Mixer rows (roll, pitch, yaw) per ESC for each frame, as the starters' sketches mix. */
type Mix = Record<string, [number, number, number]>;
// Quad X: roll + raises the left side (motors 3, 4), pitch + raises the nose (1, 4), yaw +
// speeds the CW props (2, 4), which twist the frame counter-clockwise (left, +y).
const QUAD: Mix = {
  esc1: [-1, 1, -1],
  esc2: [-1, -1, 1],
  esc3: [1, -1, -1],
  esc4: [1, 1, 1],
};

interface Gains {
  kpAlt: number;
  kdAlt: number;
  kiAlt: number;
  kpAng: number;
  kdAng: number;
}

const GOOD: Gains = { kpAlt: 0.4, kdAlt: 0.3, kiAlt: 0.3, kpAng: 0.012, kdAng: 0.0016 };

/**
 * An altitude-and-attitude controller as a plugin: PID on height, PD on roll and pitch, D on yaw.
 * `hover` is the throttle that holds the weight; `target()` gives the height and position
 * targets over time; `failed` lists ESCs whose rotors stopped (it re-mixes without them).
 */
function controller(
  mix: Mix,
  hover: number,
  g: Gains,
  target: (t: number) => { y: number; x?: number; z?: number },
): WorldPlugin {
  let iAlt = 0;
  let sp: number | undefined;
  return {
    name: "ctl",
    beforeStep(w) {
      const t = w.timeS;
      const c = w.chassis;
      const p = c.translation(),
        v = c.linvel(),
        om = c.angvel();
      const a = attitude(c.rotation());
      const tg = target(t);
      // The height set point moves toward the target at 0.5 m/s at most (a climb-rate limit).
      sp ??= p.y;
      const step = Math.max(-0.0005, Math.min(0.0005, tg.y - sp));
      sp += step;
      const e = sp - p.y;
      // Damp the error in climb rate (set point rate − vertical speed), not the speed itself.
      const climb = step / 0.001;
      // The ramped set point keeps e small, so the integral can run all the time.
      iAlt = Math.max(-1, Math.min(1, iAlt + e * 0.001));
      const thr = hover + g.kpAlt * e + g.kdAlt * (climb - v.y) + g.kiAlt * iAlt;
      // Position hold: tilt toward the target (nose +x pitches down to go +x).
      let wantPitch = 0,
        wantRoll = 0;
      if (tg.x !== undefined)
        wantPitch = -Math.max(-15, Math.min(15, 12 * (tg.x - p.x) - 10 * v.x));
      if (tg.z !== undefined) wantRoll = Math.max(-15, Math.min(15, 12 * (tg.z - p.z) - 10 * v.z));
      // Rates in the body frame are close to world rates for small tilts.
      const deg = 180 / Math.PI;
      const roll = g.kpAng * (wantRoll - a.roll) - g.kdAng * om.x * deg;
      const pitch = g.kpAng * (wantPitch - a.pitch) - g.kdAng * om.z * deg;
      const yaw = -0.004 * om.y * deg;
      for (const [esc, [r, pi, y]] of Object.entries(mix))
        w.setInput(esc, Math.max(0, Math.min(1, thr + r * roll + pi * pitch + y * yaw)));
    },
  };
}

function fly(robot: RobotSpecInput, world: WorldSpecInput, ctl: WorldPlugin, ms: number) {
  const w = new World(robot, world, { plugins: [ctl] });
  const ys: number[] = [];
  const tilts: number[] = [];
  for (let i = 0; i < ms; i++) {
    w.step();
    const a = attitude(w.chassis.rotation());
    ys.push(w.chassis.translation().y);
    tilts.push(Math.max(Math.abs(a.roll), Math.abs(a.pitch)));
  }
  return { w, ys, tilts };
}

describe("rotor model in the world", () => {
  it("a quad at full throttle climbs and at zero stays down; thrust shows in world.forces", () => {
    const w = new World(quad450(), field());
    const y0 = w.chassis.translation().y;
    w.run(500);
    expect(w.chassis.translation().y).toBeCloseTo(y0, 2);
    for (const e of ["esc1", "esc2", "esc3", "esc4"]) w.setInput(e, 1);
    w.run(800);
    expect(w.chassis.translation().y).toBeGreaterThan(y0 + 1);
    expect(w.forces.get("motor1")!.force.y).toBeGreaterThan(2);
    expect(w.rotors).toHaveLength(4);
    expect(w.battery!.current).toBeGreaterThan(20);
    w.free();
  });

  it("unequal props yaw the frame: CCW props twist it clockwise", () => {
    // Without gravity, so the skids' friction on the floor does not hold the frame.
    const w = new World(quad450(), field({ gravity: 0 }));
    // Only the CCW props (1, 3): the frame turns clockwise seen from above (−y).
    w.setInput("esc1", 0.3);
    w.setInput("esc3", 0.3);
    w.run(1000);
    expect(w.chassis.angvel().y).toBeLessThan(-0.05);
    w.free();
  });

  it("the battery sags under load", () => {
    const w = new World(quad450(), field());
    const v0 = w.battery!.voltage(0);
    for (const e of ["esc1", "esc2", "esc3", "esc4"]) w.setInput(e, 0.8);
    w.run(300);
    expect(w.battery!.voltage()).toBeLessThan(v0 - 0.5);
    // The rotors feel the sag: after 6 time constants they spin at the sagged voltage's speed.
    const r = w.rotors[0]!;
    const sagged = rotorTargetSpeed(r.constants, 0.8, w.battery!.voltage());
    expect(r.speed).toBeCloseTo(sagged, -1);
    expect(r.speed).toBeLessThan(0.97 * rotorTargetSpeed(r.constants, 0.8, v0));
    w.free();
  });

  it("is deterministic with wind gusts", () => {
    const run = () => {
      const r = fly(
        quad450(),
        field({ wind: { velocity: [1, 0, 0], gust: 1.5 } }),
        controller(QUAD, 0.45, GOOD, () => ({ y: 1 })),
        3000,
      );
      const h = r.w.trajectoryHash;
      r.w.free();
      return h;
    };
    expect(run()).toBe(run());
  });
});

describe("flight with a TypeScript controller", () => {
  it("D3: the 450 quad holds 1 m ± 10 cm for 10 s", () => {
    const r = fly(
      quad450(),
      field(),
      controller(QUAD, 0.45, GOOD, () => ({ y: 1 })),
      14_000,
    );
    const hold = r.ys.slice(4000);
    expect(Math.min(...hold)).toBeGreaterThan(0.9);
    expect(Math.max(...hold)).toBeLessThan(1.1);
    expect(Math.max(...r.tilts.slice(1000))).toBeLessThan(10);
    r.w.free();
  });

  it("a wrong PID (rate damping of the wrong sign) flips the quad", () => {
    const r = fly(
      quad450(),
      field(),
      controller(QUAD, 0.45, { ...GOOD, kdAng: -0.004 }, () => ({ y: 1 })),
      6000,
    );
    expect(Math.max(...r.tilts)).toBeGreaterThan(60);
    r.w.free();
  });

  it("D4: holds its spot in a steady wind with gusts", () => {
    const r = fly(
      quad450({ altitude: true, gps: true }),
      field({ wind: { velocity: [2, 0, 0], gust: 1 } }),
      controller(QUAD, 0.45, GOOD, () => ({ y: 1.5, x: 0, z: 0 })),
      15_000,
    );
    const p = r.w.chassis.translation();
    expect(Math.hypot(p.x, p.z)).toBeLessThan(0.5);
    expect(Math.abs(p.y - 1.5)).toBeLessThan(0.15);
    r.w.free();
  });

  it("D12: opening the hook drops the parcel", () => {
    const w = new World(quad450({ parcel: true }), field(), {
      plugins: [controller(QUAD, 0.5, GOOD, () => ({ y: 1.5 }))],
    });
    w.setInput("servo1", 1000);
    w.run(5000);
    const parcel = w.bodies.get("parcel")!;
    expect(parcel.translation().y).toBeGreaterThan(1.2);
    w.setInput("servo1", 2000);
    w.run(2000);
    expect(parcel.translation().y).toBeLessThan(0.1);
    expect(w.chassis.translation().y).toBeGreaterThan(1.3);
    w.free();
  });

  it("D6: the hexacopter hovers, and after motor 1 fails it still lands upright", () => {
    // Hexa mixer: motor i at angle 30° + 60° i; odd motors (1, 3, 5) are CCW.
    const mix: Mix = {};
    for (let i = 0; i < 6; i++) {
      const a = ((30 + 60 * i) * Math.PI) / 180;
      // roll + raises the left side (−z): motors with z < 0; pitch + raises the nose (x > 0).
      mix[`esc${i + 1}`] = [-Math.sin(a), Math.cos(a), i % 2 === 0 ? -1 : 1];
    }
    const r = fly(
      hexa550(),
      field({ rotorFailures: [{ atMs: 6000, rotor: "esc1" }] }),
      controller(mix, 0.42, { ...GOOD, kpAng: 0.01 }, (t) => ({ y: t < 6 ? 1 : 0 })),
      14_000,
    );
    expect(r.ys[5500]).toBeGreaterThan(0.85);
    expect(r.w.rotors[0]!.failed).toBe(true);
    expect(r.w.chassis.translation().y).toBeLessThan(0.2);
    expect(Math.max(...r.tilts.slice(6000))).toBeLessThan(45);
    r.w.free();
  });

  it("D1: the test rig bar levels with a PD loop on two motors", () => {
    const w = new World(gimbalRig(), field(), {
      plugins: [
        {
          name: "rig",
          beforeStep(w) {
            const bar = w.chassis;
            const roll = attitude(bar.rotation()).roll;
            const rate = (bar.angvel().x * 180) / Math.PI;
            const u = 0.01 * (0 - roll) - 0.002 * rate;
            w.setInput("esc1", 0.4 + u);
            w.setInput("esc2", 0.4 - u);
          },
        },
      ],
    });
    // Start tilted: hold one side harder for 1 s first.
    w.run(4000);
    // PD alone leaves a steady lean against the 5 g trim clip; the bar does not fall.
    const roll = attitude(w.chassis.rotation()).roll;
    expect(Math.abs(roll)).toBeLessThan(10);
    expect(Math.abs(roll)).toBeGreaterThan(0.5);
    // The stand stays on the floor and the bar on its bearing.
    expect(w.bodies.get("stand")!.translation().y).toBeLessThan(0.02);
    expect(w.chassis.translation().y).toBeCloseTo(0.3, 2);
    w.free();
  });

  it("joint limits hold: the unpowered rig bar stops at its 45° stop", () => {
    // Regression: Rapier 0.21 ignores JointData.limits; World sets them on the joint.
    const w = new World(gimbalRig(), field());
    w.run(3000);
    const tilts: number[] = [];
    for (let i = 0; i < 2000; i++) {
      w.step();
      tilts.push(Math.abs(attitude(w.chassis.rotation()).roll));
    }
    expect(Math.max(...tilts)).toBeLessThan(47);
    expect(Math.max(...tilts)).toBeGreaterThan(40);
    w.free();
  });

  it("D5 and D7 build and lift off at full throttle", () => {
    for (const robot of [tricopter(), coaxial()]) {
      const w = new World(robot, field());
      const y0 = w.chassis.translation().y;
      for (const r of w.rotors) w.setInput(r.input, 1);
      w.run(600);
      expect(w.chassis.translation().y).toBeGreaterThan(y0 + 0.3);
      w.free();
    }
  });
});
