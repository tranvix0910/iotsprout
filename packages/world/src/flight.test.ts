import { beforeAll, describe, expect, it } from "vitest";
import {
  gimbalRig,
  hexa550,
  quad450,
  tricopter,
  coaxial,
  blimp,
  type RobotSpecInput,
} from "@iotsprout/robot";
import { attitude } from "./telemetry";
import { rotorTargetSpeed } from "./forces/rotor";
import { initPhysics, rotate, World, type WorldPlugin } from "./index";
import { createSession } from "./session";
import { sensorPlugin } from "./sensors/bridge";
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

  it("a rotor on a jointed mount twists the frame only as much as the gyro sees", () => {
    // Regression: the coax's lower rotor hangs on a two-joint gimbal; its reaction torque used
    // to go to the rotor's own body, and Rapier's joint correction then turned the hovering
    // frame's heading by 12° in 8 s with no rotation rate a gyro could measure.
    let integrated = 0;
    const gyro: WorldPlugin = {
      name: "gyro",
      afterStep(w) {
        integrated += bodyRates(w).y / 1000;
      },
    };
    const w = new World(coaxial(), field(), { plugins: [coaxController(1), gyro] });
    w.run(8000);
    expect(Math.abs(attitude(w.chassis.rotation()).heading - integrated)).toBeLessThan(0.5);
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

  it("D5: the tricopter hovers and turns 90° by tilting its tail rotor", () => {
    const r = fly(
      tricopter(),
      field(),
      triController((t) => (t > 7 ? 90 : 0)),
      16_000,
    );
    const heading = attitude(r.w.chassis.rotation()).heading;
    expect(Math.abs(heading - 90)).toBeLessThan(5);
    expect(Math.min(...r.ys.slice(5000))).toBeGreaterThan(0.85);
    expect(Math.max(...r.tilts.slice(1000))).toBeLessThan(10);
    r.w.free();
  });

  it("D5: with the tail servo the wrong way round, the yaw loop spins it instead of holding", () => {
    const r = fly(
      tricopter(),
      field(),
      triController(() => 0, -1),
      8000,
    );
    // Positive feedback: every heading error grows, and the tilt hits its limit.
    expect(Math.abs((r.w.chassis.angvel().y * 180) / Math.PI)).toBeGreaterThan(30);
    r.w.free();
  });

  it("D7: the coaxial drone hovers at 1 m on its gimballed lower rotor, holding its heading", () => {
    const r = fly(coaxial(), field(), coaxController(1), 14_000);
    const hold = r.ys.slice(6000);
    expect(Math.min(...hold)).toBeGreaterThan(0.9);
    expect(Math.max(...hold)).toBeLessThan(1.1);
    expect(Math.max(...r.tilts.slice(1000))).toBeLessThan(8);
    expect(Math.abs(attitude(r.w.chassis.rotation()).heading)).toBeLessThan(5);
    r.w.free();
  });

  it("D7: tilting the gimbal against the lean (the obvious sign) flips the coax", () => {
    const r = fly(coaxial(), field(), coaxController(-1), 6000);
    expect(Math.max(...r.tilts)).toBeGreaterThan(45);
    r.w.free();
  });

  it("D7: running the two rotors at different speeds turns it to a new heading", () => {
    const r = fly(coaxial(), field(), coaxController(1, 90), 14_000);
    expect(Math.abs(attitude(r.w.chassis.rotation()).heading - 90)).toBeLessThan(5);
    r.w.free();
  });

  it("D2: the blimp floats near neutral, climbs on tilted-up thrust and cruises forward", () => {
    const w = new World(blimp(), field());
    const y0 = w.chassis.translation().y;
    // Motors off: 3 g heavy, so it stays on the floor.
    w.run(2000);
    expect(w.chassis.translation().y).toBeCloseTo(y0, 2);
    // Envelope lift shows in the force overlay: (1.225 − 0.169) · 9.81 · 0.13 = 1.347 N.
    expect(w.forces.get("envelope")!.force.y).toBeCloseTo(1.347, 2);
    // Thrust tube up (servo 90°): it climbs gently.
    w.setInput("servo1", 1472);
    for (const e of ["esc1", "esc2"]) w.setInput(e, 0.5);
    w.run(3000);
    expect(w.chassis.translation().y).toBeGreaterThan(y0 + 0.3);
    // Tube tilted 45° forward: it climbs and pushes along +x at once, at a walking pace.
    w.setInput("servo1", pulse(45));
    const x0 = w.chassis.translation().x;
    w.run(5000);
    expect(w.chassis.translation().x - x0).toBeGreaterThan(1.5);
    expect(w.chassis.linvel().x).toBeLessThan(1.2);
    const a = attitude(w.chassis.rotation());
    expect(Math.max(Math.abs(a.pitch), Math.abs(a.roll))).toBeLessThan(20);
    w.free();
  });

  it("D2: the blimp steers by differential thrust, and rights itself after a push", () => {
    const w = new World(blimp(), field());
    w.setInput("servo1", pulse(45));
    w.setInput("esc1", 0.6);
    w.setInput("esc2", 0.3);
    w.run(3000);
    // More push on the left (−z) turns it right: the heading rate is negative.
    expect((w.chassis.angvel().y * 180) / Math.PI).toBeLessThan(-10);
    for (const e of ["esc1", "esc2"]) w.setInput(e, 0);
    // A roll push: the low gondola brings it back (pendulum stability).
    w.chassis.setAngvel({ x: 1.5, y: 0, z: 0 }, true);
    w.run(8000);
    expect(Math.abs(attitude(w.chassis.rotation()).roll)).toBeLessThan(5);
    w.free();
  });
});

/** Body-frame rotation rate of the chassis, deg/s. */
function bodyRates(w: World) {
  const q = w.chassis.rotation();
  const om = rotate({ x: -q.x, y: -q.y, z: -q.z, w: q.w }, w.chassis.angvel());
  const k = 180 / Math.PI;
  return { x: om.x * k, y: om.y * k, z: om.z * k };
}

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
const wrap = (d: number) => ((((d + 180) % 360) + 360) % 360) - 180;
/** A Servo.h pulse for an angle (0–180°) on the 544–2400 µs range. */
const pulse = (deg: number) => 544 + (clamp(deg, 0, 180) * 1856) / 180;

/** Altitude PID shared by the D5 and D7 controllers: climbs to 1 m at 0.5 m/s. */
function altitudeHold(hover: number) {
  let sp: number | undefined;
  let i = 0;
  return (w: World) => {
    const y = w.chassis.translation().y;
    sp ??= y;
    sp += clamp(1 - sp, -0.0005, 0.0005);
    const e = sp - y;
    i = clamp(i + e * 0.001, -1, 1);
    return hover + 0.4 * e - 0.3 * w.chassis.linvel().y + 0.3 * i;
  };
}

/**
 * D5: roll and pitch on the three motors, yaw on the tail servo (heading → rate → tilt, with
 * an integral that learns the tilt that cancels the three props' unbalanced twist).
 * `servoSign` −1 mounts the servo the wrong way round.
 */
function triController(heading: (t: number) => number, servoSign = 1): WorldPlugin {
  const alt = altitudeHold(0.45);
  let iYaw = 0;
  return {
    name: "tri",
    beforeStep(w) {
      const a = attitude(w.chassis.rotation());
      const om = bodyRates(w);
      const thr = alt(w);
      const roll = 0.012 * -a.roll - 0.0016 * om.x;
      const pitch = 0.012 * -a.pitch - 0.0016 * om.z;
      const re = clamp(1.5 * wrap(heading(w.timeS) - a.heading), -30, 30) - om.y;
      iYaw = clamp(iYaw + re * 0.001, -50, 50);
      const tilt = clamp(0.3 * re + 0.5 * iYaw, -25, 25);
      // Front left, front right, tail (the tail is 1.3× as far from the centre as the front
      // pair is ahead of it, so it carries a little more).
      w.setInput("esc1", thr + roll + 0.6 * pitch);
      w.setInput("esc2", thr - roll + 0.6 * pitch);
      w.setInput("esc3", 1.11 * thr - pitch);
      w.setInput("servo1", pulse(90 + servoSign * tilt));
    },
  };
}

/**
 * D7: height on the sum of the two rotors, heading on their difference, roll and pitch by
 * tilting the lower rotor. The lower rotor is under the centre of mass, so to bring a lean back
 * the gimbal tilts *with* the lean (`sign` 1); −1 is the intuitive but wrong way. After 6 s it
 * turns to `heading`.
 */
function coaxController(sign: number, heading = 0): WorldPlugin {
  const alt = altitudeHold(0.5);
  let iYaw = 0;
  return {
    name: "coax",
    beforeStep(w) {
      const a = attitude(w.chassis.rotation());
      const om = bodyRates(w);
      const thr = alt(w);
      const want = w.timeS > 6 ? heading : 0;
      const re = clamp(2 * wrap(want - a.heading), -30, 30) - om.y;
      iYaw = clamp(iYaw + re * 0.001, -20, 20);
      const u = clamp(0.004 * re + 0.004 * iYaw, -0.15, 0.15);
      w.setInput("esc1", thr - u);
      w.setInput("esc2", thr + u);
      w.setInput("servo1", pulse(90 + sign * clamp(0.6 * a.roll + 0.35 * om.x, -20, 20)));
      w.setInput("servo2", pulse(90 + sign * clamp(0.6 * a.pitch + 0.35 * om.z, -20, 20)));
    },
  };
}

describe("gusts and replay", () => {
  it("replays a gusty flight with an IMU attached to the live trajectory hash", async () => {
    // Sensor noise draws from world.rng; gusts must not, or replay (no sensors) drifts.
    const imu = { accelX: 0, accelY: 0, accelZ: 0, rotationX: 0, rotationY: 0, rotationZ: 0 };
    const throttle: WorldPlugin = {
      name: "fixed-throttle",
      beforeStep(w) {
        if (w.steps === 0) for (const e of ["esc1", "esc2", "esc3", "esc4"]) w.setInput(e, 0.5);
      },
    };
    const s = createSession(
      { robot: quad450(), world: field({ wind: { velocity: [1, 0, 0], gust: 1 } }), seed: 3 },
      [throttle, sensorPlugin((p) => (p === "imu1" ? imu : undefined))],
    );
    for (let i = 0; i < 1500; i++) s.step();
    expect(imu.accelX).not.toBe(0);
    const r = await s.replay();
    expect(r.replayHash).toBe(r.liveHash);
    s.free();
  });
});
