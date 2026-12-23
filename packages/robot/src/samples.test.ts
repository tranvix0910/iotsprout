import { describe, expect, it } from "vitest";
import { performance, quadX250, robotMass, twoDofArm, twoWheelCar } from "./index";

/*
 * Hand calculations for the three sample robots. Each part's own centre of mass is worked out
 * from its primitives' volumes (mass shared by volume × weight, see geometry.ts) with plain
 * arithmetic here, then placed where the sample puts it. Nothing below calls the mass code.
 */

const PI = Math.PI;
const G = 9.80665;
/** Weighted mean of [weight, value] pairs. */
const mean = (pairs: [number, number][]) =>
  pairs.reduce((s, [w, v]) => s + w * v, 0) / pairs.reduce((s, [w]) => s + w, 0);

describe("2WD car (W1)", () => {
  // plate 80 g, 2 × TT motor 29 g, caster 20 g, 4 × AA pack 110 g, Uno 25 g, 2 × wheel 30 g.
  const mass = 0.08 + 2 * 0.029 + 0.02 + 0.11 + 0.025 + 2 * 0.03; // 0.353 kg

  // TT motor: gearbox box 37 × 22.5 × 18.8 mm at the origin, motor can (r 9.5, l 25 mm) at
  // x = −31 mm; the shaft is massless. Its CoM is along x only.
  const box = 0.037 * 0.0225 * 0.0188;
  const can = PI * 0.0095 ** 2 * 0.025;
  const motorX = mean([
    [box, 0],
    [can, -0.031],
  ]); // −9.66 mm

  // Caster: top plate (30 × 3 × 30 mm) at y 20.5, two standoffs (r 2.5, h 25) at y 6.5,
  // a housing (r 11, h 12) at y −12, a ball (r 8) at y −14; placed at y −23.3 mm.
  const casterY =
    -0.0233 +
    mean([
      [0.03 * 0.003 * 0.03, 0.0205],
      [2 * PI * 0.0025 ** 2 * 0.025, 0.0065],
      [PI * 0.011 ** 2 * 0.012, -0.012],
      [(4 / 3) * PI * 0.008 ** 3, -0.014],
    ]);

  it("mass, centre of mass", () => {
    const m = robotMass(twoWheelCar());
    expect(m.mass).toBeCloseTo(mass, 9);
    // x: plate 0, motors at 40 mm + their CoM offset, caster −75, pack −45, Uno 30, wheels 51.5.
    const x =
      (2 * 0.029 * (0.04 + motorX) +
        0.02 * -0.075 +
        0.11 * -0.045 +
        0.025 * 0.03 +
        2 * 0.03 * 0.0515) /
      mass;
    // y: plate 0, motors and wheels on the axle at −12.8 mm, pack 9 mm, Uno board centre 7.5 mm.
    const y =
      (2 * 0.029 * -0.0128 + 0.02 * casterY + 0.11 * 0.009 + 0.025 * 0.0075 + 2 * 0.03 * -0.0128) /
      mass;
    expect(m.com[0]).toBeCloseTo(x, 9); // −2.41 mm
    expect(m.com[1]).toBeCloseTo(y, 9); // −2.39 mm
    expect(m.com[2]).toBeCloseTo(0, 12); // left-right symmetric
  });

  it("thrust-to-weight and run time", () => {
    const p = performance(twoWheelCar());
    expect(p.thrustToWeight).toBe(0); // no rotors
    // Two TT motors at a third of 1.5 A stall, plus Uno 50 mA: 1.05 A from 2000 mAh × 80%.
    expect(p.current).toBeCloseTo(2 * 0.5 + 0.05, 9);
    expect(p.minutes).toBeCloseTo(((2 * 0.8) / 1.05) * 60, 6); // 91.4 min
    expect(p.volts).toBeCloseTo(6, 9);
  });
});

describe("250 mm X quad (D3)", () => {
  // frame 120 g, 4 × 2205 motor 28 g, 4 × 5045 prop 4 g, 4S pack 190 g, 4-in-1 ESC 12 g.
  const mass = 0.12 + 4 * 0.028 + 4 * 0.004 + 0.19 + 0.012; // 0.45 kg

  it("mass and centre of mass", () => {
    const m = robotMass(quadX250());
    expect(m.mass).toBeCloseTo(mass, 9);
    // 2205: bell (r 13.5, h 16 mm) centred 8 mm up, shaft (r 2.5, h 6.4, weight 0.05) at 19.2;
    // mounted 2 mm above the frame centre plane.
    const motorY =
      0.002 +
      mean([
        [PI * 0.0135 ** 2 * 0.016, 0.008],
        [0.05 * PI * 0.0025 ** 2 * 0.0064, 0.0192],
      ]);
    // The prop snaps on the motor's prop point (2 + 16 × 1.4 = 24.4 mm) by its hub point 3 mm
    // below its centre: prop centre at 27.4 mm. Pack centre at 19.5 mm. The ESC is flipped
    // upside down at −7.5 mm, so its board centre is at −7.5 − 6 = −13.5 mm.
    const y = (4 * 0.028 * motorY + 4 * 0.004 * 0.0274 + 0.19 * 0.0195 + 0.012 * -0.0135) / mass;
    expect(m.com[1]).toBeCloseTo(y, 9); // 11.3 mm
    expect(m.com[0]).toBeCloseTo(0, 12);
    expect(m.com[2]).toBeCloseTo(0, 12);
  });

  it("thrust-to-weight and flight time", () => {
    const p = performance(quadX250());
    // Full throttle: n = 2300 KV × 14.8 V × 0.8 / 60 = 453.9 rev/s; D = 0.127 m.
    const n = (2300 * 14.8 * 0.8) / 60;
    const d = 5 * 0.0254;
    // Shaft power C_P ρ n³ D⁵ = 189 W, so 16 A at 14.8 V × 0.8: under the 25 A limit.
    expect((0.05 * 1.225 * n ** 3 * d ** 5) / (14.8 * 0.8)).toBeLessThan(25);
    const thrust = 4 * 0.11 * 1.225 * n ** 2 * d ** 4; // 4 × 7.22 N
    expect(p.maxThrust).toBeCloseTo(thrust, 6);
    expect(p.thrustToWeight).toBeCloseTo(thrust / (mass * G), 6); // 6.5
    // Hover: each rotor lifts W/4 = 1.103 N; ideal power T^1.5/√(2ρA) = 6.58 W, over a figure
    // of merit 0.6 and motor efficiency 0.8 at 14.8 V: 0.926 A each, plus the ESC's 50 mA.
    const area = (PI * d * d) / 4;
    const each = (mass * G) / 4;
    const amps = (4 * each ** 1.5) / Math.sqrt(2 * 1.225 * area) / (0.6 * 0.8 * 14.8) + 0.05;
    expect(p.current).toBeCloseTo(amps, 6); // 3.75 A
    expect(p.minutes).toBeCloseTo(((1.5 * 0.8) / amps) * 60, 4); // 19.2 min
    expect(p.mode).toBe("hover");
  });
});

describe("2-DOF arm (R2)", () => {
  // base 150 g, MG996R 55 g, 120 mm link 14 g, SG90 9 g, 80 mm link 9 g.
  const mass = 0.15 + 0.055 + 0.014 + 0.009 + 0.009; // 0.237 kg

  /** CoM of a servo part: case box, mounting ears (weight 0.2), output boss (weight 0.1). */
  function servoCom([lx, ly, lz]: [number, number, number]): [number, number] {
    const body = lx * ly * lz;
    const ears = 0.2 * (lx * 1.4) * 0.0025 * lz;
    const boss = 0.1 * PI * (lz * 0.3) ** 2 * (ly * 0.12);
    const total = body + ears + boss;
    return [(boss * lx * 0.25) / total, (ears * ly * 0.25 + boss * (ly / 2 + ly * 0.06)) / total];
  }

  it("mass and centre of mass", () => {
    const m = robotMass(twoDofArm());
    expect(m.mass).toBeCloseTo(mass, 9);
    // Base: a disc (r 50, h 20 mm) at 0 and a bearing ring (r 35, h 6, weight 0.3) at 13 mm.
    const baseY = mean([
      [PI * 0.05 ** 2 * 0.02, 0],
      [0.3 * PI * 0.035 ** 2 * 0.006, 0.013],
    ]);
    const [mgx, mgy] = servoCom([0.0407, 0.0378, 0.0197]);
    const [sgx, sgy] = servoCom([0.0228, 0.0225, 0.0122]);
    const shoulder = [0.010175, 0.058336, 0];
    const elbow = [shoulder[0]! + 0.0057, shoulder[1]! + 0.12, 0.009 + 0.01395];
    // The upper link turns 90° about z: its 0…120 mm length runs up y, centre 60 mm up.
    // The SG90 turns 90° about x: its y offset moves to z.
    const parts: [number, [number, number, number]][] = [
      [0.15, [0, baseY, 0]],
      [0.055, [mgx, 0.0349 + mgy, 0]],
      [0.014, [shoulder[0]!, shoulder[1]! + 0.06, 0]],
      [0.009, [shoulder[0]! + sgx, shoulder[1]! + 0.12, 0.009 + sgy]],
      [0.009, [elbow[0]! + 0.04, elbow[1]!, elbow[2]!]],
    ];
    for (const i of [0, 1, 2])
      expect(m.com[i], `axis ${i}`).toBeCloseTo(
        parts.reduce((s, [w, p]) => s + w * p[i]!, 0) / mass,
        9,
      );
  });

  it("thrust-to-weight and run time", () => {
    const p = performance(twoDofArm());
    expect(p.thrustToWeight).toBe(0);
    // Two servos at 0.25 A each plus their 10 mA idle: 0.52 A from 2000 mAh × 80%.
    expect(p.current).toBeCloseTo(0.52, 9);
    expect(p.minutes).toBeCloseTo((1.6 / 0.52) * 60, 6);
  });
});
