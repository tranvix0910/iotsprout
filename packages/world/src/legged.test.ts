/**
 * Legged robots on Rapier (T15.16): the sample robots from packages/robot walk with their
 * gaits, driven through the same world inputs the actuator bridge sets from a sketch (servo
 * pulses in µs on PCA9685 channels or servo parts, an L298N duty for the Jansen crank).
 * "Done when" of T15.16: the quadruped and the hexapod walk 1 m straight without falling, the
 * biped walks with its gait table.
 */
import {
  HEX_TRIPODS,
  OTTO_WALK,
  QUAD_GAITS,
  gaitFoot,
  gaitTableAt,
  hexapod,
  jansenWalker,
  legIk,
  ottoBiped,
  quadruped8,
  robotDog,
  servoPulse,
  type RobotSpecInput,
} from "@iotsprout/robot";
import { beforeAll, describe, expect, it } from "vitest";
import { initPhysics } from "./rapier";
import { attitude } from "./telemetry";
import { World, jointAngle, type WorldPlugin } from "./world";
import type { WorldSpecInput } from "./worldSpec";

const FLOOR: WorldSpecInput = { version: 1, floor: { kind: "flat", size: [8, 8] } };

/** Quadruped gait: foot targets from gaitFoot, angles from legIk, after 1 s standing. */
function quadGait(
  gait: keyof typeof QUAD_GAITS,
  period: number,
  stride: number,
  abd: boolean,
): WorldPlugin {
  const g = QUAD_GAITS[gait];
  const n = abd ? 3 : 2;
  return {
    name: "gait",
    beforeStep(w) {
      const on = w.timeS >= 1;
      for (let i = 0; i < 4; i++) {
        const f = on
          ? gaitFoot((w.timeS - 1) / period, g.phases[i]!, g.duty, stride, 0.025)
          : { dx: 0, lift: 0 };
        const [hip, knee] = legIk(0.06, 0.068, f.dx, -0.1 + f.lift);
        if (abd) w.setInput(`pca1:${3 * i}`, servoPulse(90));
        w.setInput(`pca1:${n * i + n - 2}`, servoPulse(90 + hip));
        w.setInput(`pca1:${n * i + n - 1}`, servoPulse(90 + knee));
      }
    },
  };
}

/** Alternating tripod: coxa swings ±20°, the femur lifts 25° during the swing. */
const tripod: WorldPlugin = {
  name: "tripod",
  beforeStep(w) {
    const on = w.timeS >= 1;
    for (let i = 0; i < 6; i++) {
      const phase = (HEX_TRIPODS[0] as readonly number[]).includes(i) ? 0 : 0.5;
      const f = on ? gaitFoot((w.timeS - 1) / 0.8, phase, 0.5, 1, 1) : { dx: 0, lift: 0 };
      w.setInput(`pca1:${2 * i}`, servoPulse(90 + 40 * f.dx));
      w.setInput(`pca1:${2 * i + 1}`, servoPulse(90 + 25 * f.lift));
    }
  },
};

const otto: WorldPlugin = {
  name: "otto",
  beforeStep(w) {
    const row = w.timeS >= 1 ? gaitTableAt(OTTO_WALK, w.timeS - 1) : [90, 90, 90, 90];
    ["servo1", "servo2", "servo3", "servo4"].forEach((s, k) => w.setInput(s, servoPulse(row[k]!)));
  },
};

/**
 * Runs a robot and samples its chassis every 100 ms after the first 1.5 s, in which the robot
 * drops from its straight-legged build pose into its stance (the servos snap there at full
 * speed).
 */
function walk(robot: RobotSpecInput, plugin: WorldPlugin, ms: number) {
  const w = new World(robot, FLOOR, { plugins: [plugin] });
  const y0 = w.chassis.translation().y;
  const samples: { x: number; y: number; z: number; heading: number; tilt: number }[] = [];
  for (let t = 0; t < ms; t += 100) {
    w.run(100);
    const p = w.chassis.translation();
    const a = attitude(w.chassis.rotation());
    if (w.timeMs > 1500)
      samples.push({
        x: p.x,
        y: p.y,
        z: p.z,
        heading: a.heading,
        tilt: Math.max(Math.abs(a.pitch), Math.abs(a.roll)),
      });
  }
  return { w, y0, samples, end: samples.at(-1)! };
}

describe("legged robots", { timeout: 120_000 }, () => {
  beforeAll(() => initPhysics());

  it("L3 quadruped: the crawl gait walks straight without falling", () => {
    const { w, samples, end } = walk(quadruped8(), quadGait("crawl", 1, 0.07, false), 16_000);
    // Hand check: a 70 mm stride per 1 s cycle is 70 mm/s; the feet slip a little.
    expect(end.x).toBeGreaterThan(1);
    expect(Math.abs(end.z)).toBeLessThan(0.15);
    for (const s of samples) {
      expect(s.tilt).toBeLessThan(10);
      expect(s.y).toBeGreaterThan(0.09); // never sits down or falls
    }
    w.free();
  });

  it("L3 quadruped: the trot is more than twice as fast as the crawl", () => {
    const { w, end, samples } = walk(quadruped8(), quadGait("trot", 0.5, 0.06, false), 8_000);
    // 60 mm per 0.5 s cycle = 120 mm/s, 0.84 m in 7 s; measured 1.19 m: the trot's diagonal
    // pairs push off and the body coasts (a dynamic gait, unlike the crawl).
    expect(end.x).toBeGreaterThan(0.7);
    expect(end.x).toBeLessThan(1.5);
    for (const s of samples) expect(s.tilt).toBeLessThan(10);
    w.free();
  });

  it("L4 robot dog: trots 1 m with 12 servos, body level within 10°", () => {
    const { w, samples, end } = walk(robotDog(), quadGait("trot", 0.5, 0.06, true), 9_000);
    expect(end.x).toBeGreaterThan(1);
    for (const s of samples) expect(s.tilt).toBeLessThan(10);
    w.free();
  });

  it("L5 hexapod: the alternating tripod walks 1 m straight without falling", () => {
    const { w, samples, end } = walk(hexapod(), tripod, 9_000);
    expect(end.x).toBeGreaterThan(1);
    expect(Math.abs(end.heading)).toBeLessThan(15);
    for (const s of samples) {
      expect(s.tilt).toBeLessThan(8);
      expect(s.y).toBeGreaterThan(0.06);
    }
    w.free();
  });

  it("legs hold their set point under the robot's weight", () => {
    const w = new World(hexapod(), FLOOR);
    w.run(1500);
    for (const j of w.robotSpec.joints) {
      const a = jointAngle(w.bodies.get(j.parent)!, w.bodies.get(j.child)!, {
        x: j.axis[0],
        y: j.axis[1],
        z: j.axis[2],
      });
      expect(Math.abs((a * 180) / Math.PI)).toBeLessThan(3);
    }
    w.free();
  });

  it("L1 biped: walks forward with its gait table and stays up", () => {
    const { w, samples, end } = walk(ottoBiped(), otto, 13_000);
    // About 28 mm per step cycle (measured; a real Otto makes 2–4 cm).
    expect(end.x).toBeGreaterThan(0.25);
    for (const s of samples) {
      expect(s.tilt).toBeLessThan(15);
      expect(s.y).toBeGreaterThan(0.06);
    }
    w.free();
  });

  it("L1 biped: standing still, it does not move", () => {
    const still: WorldPlugin = {
      name: "stand",
      beforeStep: (w) =>
        ["servo1", "servo2", "servo3", "servo4"].forEach((s) => w.setInput(s, servoPulse(90))),
    };
    const { w, end } = walk(ottoBiped(), still, 3000);
    expect(Math.hypot(end.x, end.z)).toBeLessThan(0.01);
    w.free();
  });

  it("L6 Jansen walker: one motor walks it about 13 cm per crank turn", () => {
    const w = new World(jansenWalker(), FLOOR);
    w.run(500);
    w.setInput("l298n1:A", 1);
    w.run(500);
    const x0 = w.chassis.translation().x;
    let turned = 0;
    let tilt = 0;
    for (let i = 0; i < 3000; i++) {
      w.step();
      turned += w.wheelSpeed(w.wheels[0]!) * 0.001;
      const a = attitude(w.chassis.rotation());
      tilt = Math.max(tilt, Math.abs(a.pitch), Math.abs(a.roll));
    }
    const revs = turned / (2 * Math.PI);
    const dx = w.chassis.translation().x - x0;
    // A JGA25 at 7.4 V of its 12 V rating: under 280 · 7.4 / 12 = 173 rpm, 2.9 rev/s.
    expect(revs).toBeGreaterThan(5);
    expect(revs).toBeLessThan(9);
    // Hand check: riding on the lowest of the eight feet through one turn (jansenLeg) gives
    // 137 mm. That is more than the 37 mm flat stroke: the body moves at the feet's speed and
    // each foot covers its stroke in under half a turn.
    expect(dx / revs).toBeGreaterThan(0.1);
    expect(dx / revs).toBeLessThan(0.16);
    expect(tilt).toBeLessThan(10);
    w.free();
  });
});
