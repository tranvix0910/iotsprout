import { MECH_PARTS, primitive, volume } from "@iotsprout/robot";
import { describe, expect, it } from "vitest";
import {
  WATER_DENSITY,
  buoyancy,
  dragForce,
  insidePrimitive,
  rotationDrag,
  samplePoints,
  submergedFraction,
} from "./buoyancy";
import { finMeanThrust, finThrust } from "./fin";
import { foilCoefficients, foilForce } from "./foil";
import { thrusterBollard, thrusterCurrent, thrusterThrust } from "./thruster";

const T200 = MECH_PARTS["thruster-t200"]!.thruster!;
const KEEL = MECH_PARTS["keel-bulb"]!.foil!;
const FIN = MECH_PARTS["fin-tail"]!.fin!;
const deg = Math.PI / 180;

describe("buoyancy", () => {
  it("lifts by the weight of the water pushed away (Archimedes)", () => {
    // 1 L fully under water: 997 kg/m³ × 9.81 × 0.001 = 9.78 N.
    expect(buoyancy(0.001, 1)).toBeCloseTo(9.78, 2);
    expect(buoyancy(0.001, 0.5)).toBeCloseTo(4.89, 2);
  });

  it("submerged share grows linearly through a cell", () => {
    expect(submergedFraction(-0.02, 0.01)).toBe(0);
    expect(submergedFraction(0, 0.01)).toBeCloseTo(0.5);
    expect(submergedFraction(0.005, 0.01)).toBeCloseTo(0.75);
    expect(submergedFraction(0.5, 0.01)).toBe(1);
  });

  it("sample cells cover the volume of each shape and stay inside it", () => {
    for (const p of [
      primitive.parse({ shape: "box", size: [0.3, 0.1, 0.2] }),
      primitive.parse({ shape: "cylinder", radius: 0.05, height: 0.3 }),
      primitive.parse({ shape: "sphere", radius: 0.08 }),
      primitive.parse({ shape: "capsule", radius: 0.035, height: 0.53 }),
      MECH_PARTS["hull-mono-500"]!.geometry[0]!,
    ]) {
      const { points, cell } = samplePoints(p);
      for (const pt of points) expect(insidePrimitive(p, pt)).toBe(true);
      // The cells' own volume is close to the shape's: a grid of at most 6 cells per axis
      // resolves it to within about 35% (each cell then carries volume / cells exactly).
      const cells = points.length * cell[0] * cell[1] * cell[2];
      expect(cells / volume(p)).toBeGreaterThan(0.75);
      expect(cells / volume(p)).toBeLessThan(1.4);
    }
  });

  it("drag is linear when creeping and quadratic when fast, always against the motion", () => {
    // A 0.01 m² face at 1 m/s, C = 1: ½·997·1·0.01·(1 + 0.03)·1 = 5.13 N.
    expect(dragForce(1, 0.01, 1)).toBeCloseTo(-5.135, 2);
    expect(dragForce(-1, 0.01, 1)).toBeCloseTo(5.135, 2);
    // Doubling the speed nearly quadruples the drag.
    expect(dragForce(2, 0.01, 1) / dragForce(1, 0.01, 1)).toBeCloseTo((2 * 2.03) / 1.03, 6);
    // At 1 cm/s the linear term is three times the quadratic one.
    const slow = dragForce(0.01, 0.01, 1);
    expect(slow).toBeCloseTo(-0.5 * WATER_DENSITY * 0.01 * 0.04 * 0.01, 9);
    expect(rotationDrag(1, 0.25, 0.04, 0.07, 1)).toBeLessThan(0);
    expect(rotationDrag(-1, 0.25, 0.04, 0.07, 1)).toBeGreaterThan(0);
    // By hand, half sizes 0.25 × 0.04 × 0.07 m, C = 1, ω = 1 rad/s: each face sweeping the water
    // gives ρ·C·h·L⁴/64 with h = 0.14 m and L = 0.5 m or 0.08 m, so
    // k = 997·0.14·(0.5⁴ + 0.08⁴)/64 = 0.13640 N·m·s², and the linear part adds 0.03/0.25 = 0.12.
    expect(rotationDrag(1, 0.25, 0.04, 0.07, 1)).toBeCloseTo(-0.1364 * 1.12, 4);
    // At 2 rad/s: k·(2 + 0.12)·2.
    expect(rotationDrag(2, 0.25, 0.04, 0.07, 1)).toBeCloseTo(-0.1364 * 2.12 * 2, 4);
  });
});

describe("thruster", () => {
  it("gives its datasheet bollard thrust at full command, less in reverse", () => {
    expect(thrusterBollard(T200, 1)).toBeCloseTo(5.25 * 9.80665, 6);
    expect(thrusterBollard(T200, -1)).toBeCloseTo(-4.1 * 9.80665, 6);
    // Thrust goes with speed squared, so half command is a quarter.
    expect(thrusterBollard(T200, 0.5)).toBeCloseTo((5.25 * 9.80665) / 4, 6);
    expect(thrusterBollard(T200, 2)).toBe(thrusterBollard(T200, 1));
  });

  it("pushes less as it moves through the water, nothing at its pitch speed", () => {
    const t0 = thrusterThrust(T200, 1, 0);
    expect(thrusterThrust(T200, 1, 1.75)).toBeCloseTo(t0 / 2, 6);
    expect(thrusterThrust(T200, 1, 3.5)).toBe(0);
    expect(thrusterThrust(T200, 1, 5)).toBe(0);
    // Water coming from behind (going astern while pushing ahead) does not add thrust.
    expect(thrusterThrust(T200, 1, -1)).toBe(t0);
    // In reverse the "forward" water speed is the other way.
    expect(thrusterThrust(T200, -1, -1.75)).toBeCloseTo(thrusterBollard(T200, -1) / 2, 6);
  });

  it("draws current with the cube of the command", () => {
    expect(thrusterCurrent(T200, 1)).toBe(24);
    expect(thrusterCurrent(T200, -0.5)).toBe(3);
  });
});

describe("foil", () => {
  it("lift slope follows lifting-line theory before the stall", () => {
    const a = (2 * Math.PI * KEEL.aspectRatio) / (KEEL.aspectRatio + 2);
    expect(foilCoefficients(KEEL, 5 * deg).cl).toBeCloseTo(a * 5 * deg, 9);
    expect(foilCoefficients(KEEL, -5 * deg).cl).toBeCloseTo(-a * 5 * deg, 9);
    expect(foilCoefficients(KEEL, 0).cd).toBeCloseTo(KEEL.cd0, 9);
  });

  it("stalls into flat-plate flow with no jump", () => {
    const at = (d: number) => foilCoefficients(KEEL, d * deg);
    // Past stall + blend it is a flat plate: C_L = 1.1 sin 2α, C_D = C_D0 + 1.8 sin²α.
    expect(at(45).cl).toBeCloseTo(1.1, 6);
    expect(at(90).cd).toBeCloseTo(KEEL.cd0 + 1.8, 6);
    // The steepest change is in the blend after the stall: about 0.15 per degree.
    for (let d = 0; d < 60; d += 0.5) expect(Math.abs(at(d + 0.5).cl - at(d).cl)).toBeLessThan(0.1);
    // Flow from behind behaves like the mirrored foil.
    expect(at(175).cl).toBeCloseTo(-at(5).cl, 9);
  });

  it("lift is across the flow and drag along it", () => {
    // Water from dead ahead (along −chord) at 1 m/s with a little sideways component.
    const { fc, fn, alpha } = foilForce(KEEL, -1, -0.05, WATER_DENSITY);
    expect(alpha).toBeLessThan(0);
    // The water arrives from a little to one side (−normal), as when a keel slips sideways:
    // the side force points the same way, back against the slip, and is much bigger than drag.
    expect(fn).toBeLessThan(0);
    expect(Math.abs(fn)).toBeGreaterThan(5 * Math.abs(fc));
    expect(foilForce(KEEL, 0, 0, WATER_DENSITY)).toEqual({ fc: 0, fn: 0, alpha: 0 });
  });
});

describe("fin", () => {
  it("mean thrust grows with the square of amplitude and of frequency", () => {
    const base = finMeanThrust(FIN, 30 * deg, 2, WATER_DENSITY);
    expect(finMeanThrust(FIN, 60 * deg, 2, WATER_DENSITY)).toBeCloseTo(4 * base, 9);
    expect(finMeanThrust(FIN, 30 * deg, 4, WATER_DENSITY)).toBeCloseTo(4 * base, 9);
    // ¼·997·0.003·(2π·2·0.524·0.05)² ≈ 0.08 N for the catalog fin at 2 Hz, ±30°.
    expect(base).toBeCloseTo(0.0812, 3);
  });

  it("pushes nothing once the fish swims as fast as the fin sweeps", () => {
    expect(finThrust(FIN, 0.3, 0, WATER_DENSITY)).toBeGreaterThan(0);
    expect(finThrust(FIN, -0.3, 0, WATER_DENSITY)).toBe(finThrust(FIN, 0.3, 0, WATER_DENSITY));
    expect(finThrust(FIN, 0.3, 0.3, WATER_DENSITY)).toBe(0);
  });
});
