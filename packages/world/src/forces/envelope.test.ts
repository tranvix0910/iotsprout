import { beforeAll, describe, expect, it } from "vitest";
import { mechPart, robotMass, ROBOT_SPEC_VERSION, type RobotSpecInput } from "@iotsprout/robot";
import { initPhysics, World } from "../index";
import { envelopeLift, envelopeTurnDamping, ENVELOPE_CN } from "./envelope";

const bag = mechPart("envelope-blimp").envelope!;

beforeAll(() => initPhysics());

describe("envelope", () => {
  it("lifts (ρ_air − ρ_gas)·g·V", () => {
    // Helium at sea level lifts 1.056 kg per m³: 0.13 m³ lifts 137 g.
    expect(envelopeLift(bag) / 9.81).toBeCloseTo(0.1373, 3);
    expect(envelopeLift({ ...bag, volume: 1 }, 9.81, 1.225) / 9.81).toBeCloseTo(1.056, 3);
    // A bag of air lifts nothing; a heavier gas pulls down.
    expect(envelopeLift({ ...bag, gasDensity: 1.225 })).toBe(0);
    expect(envelopeLift({ ...bag, gasDensity: 1.8 })).toBeLessThan(0);
    // On the Moon (no air) it would lift nothing either.
    expect(envelopeLift({ ...bag, gasDensity: 0 }, 1.62, 0)).toBe(0);
  });

  it("damps turning with the slender-body cross-flow integral ρ C_n D L⁴ ω|ω| / 64", () => {
    const w = 0.5;
    const k = (1.225 * ENVELOPE_CN * bag.diameter * bag.length ** 4) / 64;
    expect(envelopeTurnDamping(bag, w)).toBeCloseTo(-k * w * w, 12);
    // Against the motion, and quadratic: twice the rate, four times the torque.
    expect(envelopeTurnDamping(bag, -w)).toBeCloseTo(k * w * w, 12);
    expect(envelopeTurnDamping(bag, 2 * w) / envelopeTurnDamping(bag, w)).toBeCloseTo(4, 9);
    // A numerical integral of ½ρC_n D (ωx)²·x over both halves of the hull agrees.
    let num = 0;
    const n = 2000,
      dx = bag.length / n;
    for (let i = 0; i < n; i++) {
      const x = -bag.length / 2 + (i + 0.5) * dx;
      num += 0.5 * 1.225 * ENVELOPE_CN * bag.diameter * (w * x) ** 2 * Math.abs(x) * dx;
    }
    expect(-envelopeTurnDamping(bag, w)).toBeCloseTo(num, 6);
  });

  it("a balloon that is lighter than its lift rises, one that is heavier stays down", () => {
    const balloon = (payload: number): RobotSpecInput => ({
      version: ROBOT_SPEC_VERSION,
      bodies: [
        {
          id: "b",
          parts: [{ id: "envelope", part: "envelope-blimp" }],
          custom: [
            {
              shape: "box" as const,
              size: [0.02, 0.02, 0.02],
              at: [0, -0.22, 0],
              mass: payload,
            },
          ],
        },
      ],
    });
    const field = {
      version: 1 as const,
      floor: { kind: "flat" as const, size: [10, 10] as [number, number] },
    };
    // 90 g skin + 30 g payload = 120 g < 137 g of lift.
    expect(robotMass(balloon(0.03)).mass).toBeCloseTo(0.12, 6);
    const up = new World(balloon(0.03), field);
    const y0 = up.chassis.translation().y;
    up.run(3000);
    expect(up.chassis.translation().y).toBeGreaterThan(y0 + 0.3);
    // It rises at a terminal speed set by the body drag, under 1 m/s for 17 g of net lift.
    expect(up.chassis.linvel().y).toBeLessThan(1);
    expect(up.chassis.linvel().y).toBeGreaterThan(0.1);
    up.free();
    const down = new World(balloon(0.06), field);
    down.run(3000);
    expect(down.chassis.translation().y).toBeCloseTo(y0, 2);
    down.free();
  });
});
