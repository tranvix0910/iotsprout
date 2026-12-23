import {
  cableClimber,
  exoArm,
  EXO,
  MECH_PARTS,
  prostheticHand,
  snakeRobot,
  sphereRobot,
  wallClimber,
} from "@iotsprout/robot";
import { beforeAll, describe, expect, it } from "vitest";
import { initPhysics } from "../rapier";
import { sensorPlugin } from "../sensors/bridge";
import { World, type WorldPlugin } from "../world";
import type { WorldSpecInput } from "../worldSpec";
import { frictionImpulse } from "./anisotropic";
import { cableGrip, cableStep } from "./cable";
import { dcMotorConstants } from "./dcMotor";
import { activationAt, muscleTorque } from "./humanArm";
import { fanPressure, pressureStep, suctionForce } from "./suction";

beforeAll(() => initPhysics());

const flat = (extra: Partial<WorldSpecInput> = {}): WorldSpecInput => ({
  version: 1,
  floor: { kind: "flat", size: [8, 8] },
  ...extra,
});
/** A wall face at x = 0.2 m and the climber standing on its tail against it. */
const wall = (): WorldSpecInput =>
  flat({
    walls: [{ from: [0.22, -1], to: [0.22, 1], height: 3, thickness: 0.04 }],
    spawn: { position: [0.2 - 0.0453 - 0.001, 0], heading: 0, pitch: 90 },
  });
const sg90 = (deg: number) => 544 + (deg / 180) * 1856;

describe("suction", () => {
  it("follows the fan laws: pressure grows with throttle squared", () => {
    expect(fanPressure(1200, 1)).toBe(1200);
    expect(fanPressure(1200, 0.5)).toBe(300);
    expect(fanPressure(1200, 0)).toBe(0);
    expect(fanPressure(1200, 2)).toBe(1200);
  });

  it("reaches the fan's pressure with a first-order lag", () => {
    let p = 0;
    for (let i = 0; i < 150; i++) p = pressureStep(p, 1200, 0.15, 0.001);
    // One time constant: 1 − 1/e of the way there.
    expect(p / 1200).toBeCloseTo(1 - Math.exp(-1), 6);
  });

  it("is Δp·A on a sealed skirt and fades out as the gap opens", () => {
    const a = Math.PI * 0.06 ** 2;
    expect(suctionForce(1200, a, 0, 0.01)).toBeCloseTo(1200 * a, 9);
    expect(suctionForce(1200, a, 0.005, 0.01)).toBeCloseTo(600 * a, 9);
    expect(suctionForce(1200, a, 0.02, 0.01)).toBe(0);
  });

  it("holds the X1 climber on the wall with the fan on and lets it fall with it off", () => {
    const run = (fan: number, drive: number) => {
      const w = new World(wallClimber(), wall());
      w.setInput("esc1", fan);
      w.setInput("l298n1:A", drive);
      w.setInput("l298n1:B", drive);
      w.run(3000);
      const r = { y: w.chassis.translation().y, cup: { ...w.suction.get("skirt")! } };
      w.free();
      return r;
    };
    const on = run(1, 0.6);
    // 11 N of suction on a 0.6 kg robot: the wheels grip and it climbs.
    expect(on.cup.force).toBeGreaterThan(10);
    expect(on.cup.gap).toBeLessThan(0.003);
    expect(on.y).toBeGreaterThan(0.5);
    // No fan: the wheels slide on the wall and the robot stays at the bottom.
    expect(run(0, 0.6).y).toBeLessThan(0.15);
    // A weak fan (40 % throttle, 16 % of the pressure) cannot press the wheels on hard enough.
    expect(run(0.4, 0.6).y).toBeLessThan(0.15);
  });
});

describe("cable", () => {
  const n20 = dcMotorConstants(MECH_PARTS["motor-n20"]!.motor!);
  const p = { wheels: 2, radius: 0.015, grip: cableGrip(2, 0.9, 20), mass: 0.25, gravity: 9.81 };

  it("grips with n·μ·N", () => {
    expect(cableGrip(2, 0.9, 20)).toBeCloseTo(36, 9);
  });

  it("rolls without slipping when the grip is enough, and holds the weight at rest", () => {
    // At rest with the motor off: the cable carries the robot's weight.
    const r = cableStep(n20, 0, 0, 0, p);
    expect(r.slipping).toBe(false);
    expect(r.force).toBeGreaterThan(0);
    expect(r.force).toBeLessThan(p.mass * p.gravity);
    // Full power: the wheels pull it up, and the rim and the robot move together.
    let w = 0,
      v = 0;
    for (let i = 0; i < 2000; i++) {
      const s = cableStep(n20, 6, w, v, p);
      w = s.omega;
      v += ((s.force - p.mass * p.gravity) / p.mass) * 0.001;
    }
    expect(v).toBeCloseTo(w * p.radius, 2);
    expect(v).toBeGreaterThan(0.3);
  });

  it("slips when the load needs more than the clamp's grip", () => {
    const r = cableStep(n20, 0, 0, -0.5, { ...p, grip: 0.5 });
    expect(r.slipping).toBe(true);
    expect(Math.abs(r.force)).toBeCloseTo(0.5, 9);
  });

  it("climbs the X2 cable with the motors on and creeps down with them off", () => {
    const w = new World(cableClimber(), flat());
    const y0 = w.chassis.translation().y;
    w.setInput("l298n1:A", 1);
    w.run(1500);
    const up = w.chassis.translation().y;
    expect(up - y0).toBeGreaterThan(0.6);
    expect(w.cables.get("clamp")!.slipping).toBe(false);
    // The robot only moves along the cable.
    expect(Math.abs(w.chassis.translation().x)).toBeLessThan(1e-3);
    w.setInput("l298n1:A", 0);
    w.run(2000);
    // The motors back-drive slowly through their gearboxes.
    expect(w.chassis.translation().y).toBeLessThan(up);
    w.free();
  });
});

describe("anisotropic friction", () => {
  it("stops slip along one direction, inside its own limit", () => {
    const d = { x: 0, y: 0, z: 1 };
    expect(frictionImpulse({ x: 1, y: 0, z: 0.2 }, d, 10, 1, 1)).toBeCloseTo(-0.02, 12);
    expect(frictionImpulse({ x: 1, y: 0, z: 0 }, d, 10, 1, 1)).toBeCloseTo(0, 12);
    expect(frictionImpulse({ x: 0, y: 0, z: 0.2 }, d, 10, 1, 0.005)).toBe(-0.005);
  });

  it("lets a segment slide lengthwise and holds it sideways", () => {
    // Push one snake (no servo drive) along its body and across it with the same impulse.
    const push = (dir: { x: number; z: number }) => {
      const w = new World(snakeRobot(), flat());
      w.run(200);
      for (const b of w.robotBodies) b.applyImpulse({ x: dir.x * 0.1, y: 0, z: dir.z * 0.1 }, true);
      const a = w.chassis.translation();
      w.run(1000);
      const b = w.chassis.translation();
      w.free();
      return Math.hypot(b.x - a.x, b.z - a.z);
    };
    expect(push({ x: 1, z: 0 })).toBeGreaterThan(3 * push({ x: 0, z: 1 }));
  });

  it("turns the X4 serpentine wave into forward motion", () => {
    const run = (amp: number, lag: number) => {
      const w = new World(snakeRobot(), flat());
      const gait: WorldPlugin = {
        name: "gait",
        beforeStep(w) {
          if (w.steps % 20) return;
          const t = w.steps / 1000;
          for (let i = 0; i < 7; i++)
            w.setInput(`pca1:${i}`, sg90(90 + amp * Math.sin(2 * Math.PI * 0.8 * t - i * lag)));
        },
      };
      w.addPlugin(gait);
      w.run(8000);
      const x = w.chassis.translation().x;
      w.free();
      return x;
    };
    expect(run(30, 0.9)).toBeGreaterThan(0.6);
    // Every joint in phase: the body flaps, but no wave travels, so it hardly moves.
    expect(Math.abs(run(30, 0))).toBeLessThan(0.15);
    // The wave running toward the head pushes the snake backward.
    expect(run(30, -0.9)).toBeLessThan(-0.3);
  });
});

describe("pendulum drive (X3)", () => {
  it("rolls the shell the way the pendulum swings, and stays inside it", () => {
    const run = (d: number) => {
      const w = new World(sphereRobot(), flat());
      w.setInput("l298n1:A", d);
      w.run(2000);
      const t = w.chassis.translation();
      const p = w.bodies.get("pendulum")!.translation();
      w.free();
      return { x: t.x, inside: Math.hypot(p.x - t.x, p.y - t.y, p.z - t.z) };
    };
    const f = run(0.5);
    expect(f.x).toBeGreaterThan(0.5);
    expect(f.inside).toBeLessThan(0.01);
    expect(run(-0.5).x).toBeLessThan(-0.5);
    expect(Math.abs(run(0).x)).toBeLessThan(0.01);
  });
});

describe("humanArm", () => {
  const script = {
    loop: false,
    script: [
      { ms: 1000, level: 0, rampMs: 0 },
      { ms: 1000, level: 1, rampMs: 500 },
      { ms: 1000, level: 0.2, rampMs: 0 },
    ],
  };

  it("ramps activation through the script and holds the last level", () => {
    expect(activationAt(script, 500)).toBeCloseTo(0, 9);
    expect(activationAt(script, 1250)).toBeCloseTo(0.5, 9);
    expect(activationAt(script, 1600)).toBeCloseTo(1, 9);
    expect(activationAt(script, 2500)).toBeCloseTo(0.2, 9);
    expect(activationAt(script, 9000)).toBeCloseTo(0.2, 9);
    // A looping script starts over: 1.25 s into the second round is halfway up the ramp again.
    expect(activationAt({ ...script, loop: true }, 3000 + 1250)).toBeCloseTo(0.5, 9);
  });

  it("gives torque a·τmax minus passive damping", () => {
    expect(muscleTorque(0.5, 6, 0.2, 0)).toBe(3);
    expect(muscleTorque(1, 6, 0.2, 5)).toBe(5);
    expect(muscleTorque(2, 6, 0, 0)).toBe(6);
  });

  it("cannot lift the X5 load level alone; with the servo's help the arm gets there", () => {
    const run = (servoDeg: number) => {
      const w = new World(exoArm(), flat());
      // A DS3218 is 270°: 544–2400 µs for 0–270°, 135° hanging down.
      w.setInput("servo1", 544 + (servoDeg / 270) * 1856);
      w.run(6000);
      const m = { ...w.muscles.get("biceps")! };
      const q = w.bodies.get("forearm")!.rotation();
      w.free();
      return { m, deg: (2 * Math.atan2(q.z, q.w) * 180) / Math.PI };
    };
    const lift = run(225);
    expect(lift.m.activation).toBe(1);
    expect(lift.m.torque).toBeGreaterThan(EXO.maxTorque * 0.9);
    // Level forearm: gravity's torque about the elbow is ≈ 7.7 N·m, more than the biceps' 6.5.
    expect(Math.abs(lift.m.load)).toBeGreaterThan(EXO.maxTorque);
    expect(lift.deg).toBeGreaterThan(75);
    // The servo held at "down" fights the muscle, and the arm stays low.
    expect(run(135).deg).toBeLessThan(45);
  });
});

describe("EMG and FSR mounts", () => {
  it("feed the hand's devices from the muscle and the fingertip contact", () => {
    const dev: Record<string, Record<string, number>> = {
      emg1: { activation: 0 },
      fsr1: { force: 0 },
    };
    const w = new World(
      prostheticHand(),
      flat({
        movables: [
          {
            id: "ball",
            shape: "sphere",
            radius: 0.025,
            position: [0.02, 0.226, 0],
            mass: 0.05,
            color: "#e67e22",
            friction: 0.8,
          },
        ],
      }),
      { plugins: [sensorPlugin((p) => dev[p])] },
    );
    w.run(500);
    expect(dev.emg1!.activation).toBeCloseTo(0.05, 6);
    expect(dev.fsr1!.force).toBe(0);
    for (let i = 1; i <= 5; i++) w.setInput(`servo${i}`, sg90(180));
    w.run(1500);
    expect(dev.emg1!.activation).toBeCloseTo(0.8, 6);
    // The index finger presses on the ball.
    expect(dev.fsr1!.force).toBeGreaterThan(1);
    w.free();
  });
});
