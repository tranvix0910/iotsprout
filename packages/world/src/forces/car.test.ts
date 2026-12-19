import { ACKERMANN_CAR, ackermannCar, carWithTrailer, raceCar, robotMass } from "@iotsprout/robot";
import { beforeAll, describe, expect, it } from "vitest";
import { headingOf } from "../math";
import { initPhysics } from "../rapier";
import { World, jointAngle } from "../world";
import { ackermannAngle, bicycleStep, steeringForRadius, turningRadius } from "./steering";
import { strutForce } from "./suspension";
import { RC_TIRE, combinedSlip, magicFormula, peakSlip, tireFriction } from "./tire";

beforeAll(() => initPhysics());

const D = Math.PI / 180;
/** Servo.h pulse for a servo angle (544–2400 µs over 180°). */
const pulse = (deg: number) => 544 + (deg / 180) * 1856;
const flat = (size = 40) => ({
  version: 1 as const,
  floor: { kind: "flat" as const, size: [size, size] as [number, number] },
});

describe("steering geometry (hand calculations)", () => {
  it("gives the inner wheel the larger angle, both on one turning centre", () => {
    // L = 0.18 m, δ = 20°: R = 0.18 / tan 20° = 0.4945 m. Left turn: the left wheel (z = −0.09)
    // is inner at R − 0.09 = 0.4045 m: atan(0.18 / 0.4045) = 23.99°; the right one at 0.5845 m:
    // atan(0.18 / 0.5845) = 17.12°.
    expect(turningRadius(20, 0.18)).toBeCloseTo(0.4945, 4);
    expect(ackermannAngle(20, 0.18, -0.09)).toBeCloseTo(23.99, 2);
    expect(ackermannAngle(20, 0.18, 0.09)).toBeCloseTo(17.12, 2);
    // A right turn mirrors it.
    expect(ackermannAngle(-20, 0.18, 0.09)).toBeCloseTo(-23.99, 2);
    expect(ackermannAngle(0, 0.18, 0.09)).toBe(0);
  });

  it("clamps the steering angle and inverts the radius", () => {
    expect(ackermannAngle(50, 0.18, 0, 30)).toBeCloseTo(30, 9);
    expect(steeringForRadius(turningRadius(17, 0.25), 0.25)).toBeCloseTo(17, 9);
    expect(turningRadius(0, 0.18)).toBe(Infinity);
  });

  it("the bicycle model drives a circle of R = L / tan δ", () => {
    let s = { x: 0, z: 0, heading: 0 };
    const R = turningRadius(15, 0.2);
    // A quarter circle at 0.5 m/s takes (π/2)·R / 0.5 s.
    const steps = Math.round(((Math.PI / 2) * R) / 0.5 / 0.001);
    for (let i = 0; i < steps; i++) s = bicycleStep(s, 0.5, 15, 0.2, 0.001);
    // Left turn from heading 0 along +x: the centre is at (0, −R); a quarter turn ends at (R, −R).
    expect(s.heading).toBeCloseTo(Math.PI / 2, 2);
    expect(s.x).toBeCloseTo(R, 2);
    expect(s.z).toBeCloseTo(-R, 2);
  });
});

describe("tyre model (simplified Pacejka)", () => {
  it("peaks at the slip the formula predicts and falls past it", () => {
    // tan(π / 2.6) / 12 = 2.6368 / 12 = 0.2197; D·sin(1.3·π/2) = 0.891·D as σ → ∞.
    expect(peakSlip()).toBeCloseTo(0.2197, 4);
    expect(magicFormula(peakSlip(), 1)).toBeCloseTo(1, 9);
    expect(magicFormula(1e6, 1)).toBeCloseTo(Math.sin(1.3 * (Math.PI / 2)), 4);
    expect(magicFormula(0.5, 1.1)).toBeLessThan(1.1);
    // Symmetric in the slip's sign.
    expect(magicFormula(-0.4, 1)).toBe(magicFormula(0.4, 1));
  });

  it("grips at the peak until it breaks loose", () => {
    expect(tireFriction(0.1, 1.1)).toBe(1.1);
    expect(tireFriction(peakSlip(RC_TIRE), 1)).toBe(1);
    expect(tireFriction(1, 1)).toBeCloseTo(magicFormula(1, 1), 12);
    expect(tireFriction(1, 1)).toBeLessThan(0.95);
  });

  it("combined slip is sliding speed over travel speed, never dividing by zero", () => {
    expect(combinedSlip([0.3, 0.4], [5, 0])).toBeCloseTo(0.1, 12);
    // Standing still: the travel speed counts as 0.3 m/s.
    expect(combinedSlip([0.03, 0], [0, 0])).toBeCloseTo(0.1, 12);
  });
});

describe("suspension strut", () => {
  it("is a linear spring plus a viscous damper", () => {
    // 400 N/m compressed 5 mm (x = −0.005) and closing at 0.1 m/s: 2 N + 0.6 N pushing apart.
    expect(strutForce(400, 6, -0.005, -0.1)).toBeCloseTo(2.6, 12);
    expect(strutForce(400, 6, 0.01, 0)).toBeCloseTo(-4, 12);
    expect(strutForce(400, 6, 0, 0)).toBeCloseTo(0, 12);
  });
});

describe("W3 Ackermann car in Rapier", () => {
  it("mass is the sum of its parts", () => {
    // Chassis 300 g, SG90 9 g, JGA25 90 g, 2S 18650 110 g, Uno 25 g, L298N 26 g, two knuckles
    // 2 × 8 g, four shocks 4 × 12 g, four 65 mm RC tyres 4 × 30 g = 744 g.
    expect(robotMass(ackermannCar()).mass).toBeCloseTo(0.744, 9);
  });

  it("sits on its springs: each corner sags m·g / (4k) at rest", async () => {
    const w = new World(ackermannCar(), flat());
    w.run(1500);
    // Each strut carries about a quarter of the sprung mass (everything but the wheels and
    // struts, ~0.58 kg): 0.58·9.81 / 4 / 400 = 3.6 mm, measured from the 12 mm travel's middle.
    for (const c of ["fl", "fr", "rl", "rr"]) {
      const strut = w.bodies.get(`${c}-strut`)!.translation().y;
      const sag = strut - w.chassis.translation().y - -0.008;
      expect(sag).toBeGreaterThan(0.002);
      expect(sag).toBeLessThan(0.006);
    }
    // At rest the chassis is level.
    expect(Math.abs(w.chassis.linvel().y)).toBeLessThan(0.01);
    w.free();
  });

  it("drives straight with the servo centred and steers both knuckles by Ackermann", async () => {
    const w = new World(ackermannCar(), flat());
    w.setInput("servo1", pulse(90));
    w.setInput("l298n1:A", 0.6);
    w.run(3000);
    const t = w.chassis.translation();
    expect(t.x).toBeGreaterThan(0.6);
    expect(Math.abs(t.z)).toBeLessThan(0.02);
    expect(Math.abs(headingOf(w.chassis.rotation()))).toBeLessThan(2);
    w.free();

    const s = new World(ackermannCar(), flat());
    s.setInput("servo1", pulse(110)); // 20° left
    s.run(1500);
    const knuckle = (c: string) =>
      jointAngle(s.chassis, s.bodies.get(`${c}-knuckle`)!, { x: 0, y: 1, z: 0 }) / D;
    expect(knuckle("fl")).toBeCloseTo(ackermannAngle(20, 0.18, -0.09), 0);
    expect(knuckle("fr")).toBeCloseTo(ackermannAngle(20, 0.18, 0.09), 0);
    s.free();
  });

  it("turns on the bicycle model's circle within 15%", async () => {
    for (const delta of [10, 20]) {
      const w = new World(ackermannCar(), flat());
      w.setInput("servo1", pulse(90 + delta));
      w.setInput("l298n1:A", 0.8);
      w.run(3000);
      // Curvature from yaw rate over speed, averaged over 2 s.
      let k = 0;
      for (let i = 0; i < 2000; i++) {
        w.step();
        const v = w.chassis.linvel();
        k += w.chassis.angvel().y / Math.hypot(v.x, v.z) / 2000;
      }
      // The contact solver lets the tyres creep sideways a little, like a real tyre's slip
      // angle, so the car understeers: measured 6–14% wider than the kinematic circle.
      const R = turningRadius(delta, ACKERMANN_CAR.wheelbase);
      expect(1 / k).toBeGreaterThan(R * 0.98);
      expect(1 / k).toBeLessThan(R * 1.15);
      // The differential lets the inner rear wheel turn slower than the outer one.
      const inner = w.wheels.find((x) => x.id === "rl")!,
        outer = w.wheels.find((x) => x.id === "rr")!;
      expect(w.wheelSpeed(inner)).toBeLessThan(w.wheelSpeed(outer));
      w.free();
    }
  });

  it("the trailer follows the car on its hitch", async () => {
    const w = new World(carWithTrailer(), flat());
    w.setInput("servo1", pulse(90));
    w.setInput("l298n1:A", 0.6);
    w.run(3000);
    const car = w.chassis.translation(),
      trailer = w.bodies.get("trailer")!.translation();
    expect(car.x).toBeGreaterThan(0.6);
    // Still behind the car, on its centre line, about hitch + bed length back.
    expect(car.x - trailer.x).toBeCloseTo(0.305, 1);
    expect(Math.abs(trailer.z)).toBeLessThan(0.02);
    w.free();
  });
});

describe("W4 race car: the tyres slide at the limit", () => {
  it("holds the bicycle radius slowly and runs wide once the tyres saturate", async () => {
    const radius = async (duty: number) => {
      const w = new World(raceCar(), flat(200));
      w.setInput("servo1", pulse(110));
      w.setInput("esc1", duty);
      w.run(3000);
      let k = 0,
        slip = 0;
      for (let i = 0; i < 2000; i++) {
        w.step();
        const v = w.chassis.linvel();
        k += w.chassis.angvel().y / Math.hypot(v.x, v.z) / 2000;
        slip = Math.max(slip, ...w.tires.map((t) => t.slip));
      }
      const v = w.chassis.linvel();
      const lateralG = (Math.hypot(v.x, v.z) ** 2 * k) / 9.81;
      w.free();
      return { R: 1 / k, slip, lateralG };
    };
    const R = turningRadius(20, 0.32);
    const slow = await radius(0.2);
    expect(Math.abs(slow.R - R) / R).toBeLessThan(0.1);
    expect(slow.slip).toBeLessThan(peakSlip());
    const fast = await radius(0.8);
    // Lateral acceleration cannot exceed μ·g (1.1 tyre × 0.8 floor = 0.88): the car slides wide.
    expect(fast.R).toBeGreaterThan(2 * R);
    expect(fast.slip).toBeGreaterThan(peakSlip());
    expect(fast.lateralG).toBeLessThan(0.9);
  });
});
