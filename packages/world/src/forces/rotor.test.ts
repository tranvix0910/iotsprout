import { describe, expect, it } from "vitest";
import { mechPart } from "@iotsprout/robot";
import { Rng } from "../rng";
import {
  groundEffect,
  rotorConstants,
  rotorCurrent,
  rotorSpeedStep,
  rotorTargetSpeed,
  rotorThrust,
  rotorTorque,
  rotorTau,
} from "./rotor";
import { bodyDrag, Gusts } from "./wind";

const m2212 = mechPart("motor-2212").brushless!;
const p1045 = mechPart("prop-1045").prop!;
const c = rotorConstants(m2212, p1045);

describe("rotor", () => {
  it("derives k_T and k_Q from C_T and C_P", () => {
    // D = 0.254 m: k_T = 0.11 · 1.225 · 0.254⁴ / (2π)² = 1.4207e-5 N·s².
    expect(c.kT).toBeCloseTo((0.11 * 1.225 * 0.254 ** 4) / (4 * Math.PI ** 2), 12);
    expect(c.kT).toBeCloseTo(1.4207e-5, 8);
    expect(c.kQ).toBeCloseTo((0.045 * 1.225 * 0.254 ** 5) / (8 * Math.PI ** 3), 12);
    expect(c.kv).toBeCloseTo((920 * 2 * Math.PI) / 60, 9);
  });

  it("gives the static thrust of the textbook formula T = C_T ρ n² D⁴", () => {
    // 6000 rpm = 100 rev/s: T = 0.11 · 1.225 · 100² · 0.254⁴ = 5.609 N (572 gf).
    const w = 100 * 2 * Math.PI;
    expect(rotorThrust(c, w)).toBeCloseTo(0.11 * 1.225 * 1e4 * 0.254 ** 4, 6);
    expect(rotorThrust(c, w)).toBeCloseTo(5.609, 2);
    // Q · ω is the shaft power C_P ρ n³ D⁵.
    expect(rotorTorque(c, w) * w).toBeCloseTo(0.045 * 1.225 * 1e6 * 0.254 ** 5, 6);
    expect(rotorThrust(c, 0)).toBe(0);
    expect(rotorThrust(c, -5)).toBe(0);
  });

  it("thrust grows with the square of speed", () => {
    expect(rotorThrust(c, 600) / rotorThrust(c, 300)).toBeCloseTo(4, 9);
  });

  it("loses thrust in a climb and reaches zero at the pitch speed", () => {
    const w = 600;
    const n = w / (2 * Math.PI);
    const pitchSpeed = n * p1045.pitch; // J = J₀
    expect(rotorThrust(c, w, pitchSpeed / 2)).toBeCloseTo(rotorThrust(c, w) / 2, 9);
    expect(rotorThrust(c, w, pitchSpeed)).toBe(0);
    expect(rotorThrust(c, w, 2 * pitchSpeed)).toBe(0);
    // Descending adds thrust, capped at 1.5×.
    expect(rotorThrust(c, w, -pitchSpeed / 4)).toBeCloseTo(1.25 * rotorThrust(c, w), 9);
    expect(rotorThrust(c, w, -10 * pitchSpeed)).toBeCloseTo(1.5 * rotorThrust(c, w), 9);
  });

  it("has ground effect within about one diameter (Cheeseman-Bennett)", () => {
    const R = 0.127;
    // z = R: 1 / (1 − 1/16) = 1.0667.
    expect(groundEffect(R, R)).toBeCloseTo(16 / 15, 9);
    // z = 2R (one diameter): 1 / (1 − 1/64) = 1.016.
    expect(groundEffect(R, 2 * R)).toBeCloseTo(64 / 63, 9);
    expect(groundEffect(R, 10)).toBeCloseTo(1, 4);
    // Capped at z = R/2: 1 / (1 − 1/4).
    expect(groundEffect(R, 0)).toBeCloseTo(4 / 3, 9);
    expect(rotorThrust(c, 600, 0, R)).toBeCloseTo((16 / 15) * rotorThrust(c, 600), 9);
  });

  it("lags the throttle with the motor time constant", () => {
    // 10" prop: τ = 0.02 + 0.118 · 0.254 = 50 ms.
    expect(c.tau).toBeCloseTo(0.05, 3);
    expect(rotorTau(0.127)).toBeCloseTo(0.035, 3);
    const target = rotorTargetSpeed(c, 0.5, 11.1);
    // 0.5 · 96.3 rad/s/V · 11.1 V · 0.8 = 427.9 rad/s.
    expect(target).toBeCloseTo(0.5 * c.kv * 11.1 * 0.8, 9);
    let w = 0;
    const steps = Math.round(c.tau / 0.001);
    for (let i = 0; i < steps; i++) w = rotorSpeedStep(c, w, target, 0.001);
    // After one time constant: 1 − 1/e = 63%.
    expect(w / target).toBeCloseTo(1 - Math.exp((-steps * 0.001) / c.tau), 9);
    expect(w / target).toBeGreaterThan(0.62);
    expect(w / target).toBeLessThan(0.64);
    expect(rotorTargetSpeed(c, 2, 11.1)).toBe(rotorTargetSpeed(c, 1, 11.1));
    expect(rotorTargetSpeed(c, -1, 11.1)).toBe(0);
  });

  it("draws current P / (η V) from the battery", () => {
    const w = 600;
    expect(rotorCurrent(c, w, 11.1)).toBeCloseTo((rotorTorque(c, w) * w) / (0.8 * 11.1), 9);
    expect(rotorCurrent(c, w, 0)).toBe(0);
  });

  it("weakens as the battery sags", () => {
    const fresh = rotorThrust(c, rotorTargetSpeed(c, 0.5, 12.6));
    const flat = rotorThrust(c, rotorTargetSpeed(c, 0.5, 10.5));
    expect(flat / fresh).toBeCloseTo((10.5 / 12.6) ** 2, 9);
  });
});

describe("wind", () => {
  it("draws seeded gusts with the given standard deviation", () => {
    const run = (seed: number) => {
      const g = new Gusts(2, new Rng(seed));
      const xs: number[] = [];
      for (let i = 0; i < 200_000; i++) xs.push(g.step(0.001).x);
      return xs;
    };
    const a = run(7);
    expect(run(7)).toEqual(a);
    expect(run(8)[1000]).not.toBe(a[1000]);
    // 200 s of a 2 s process: the sample spread is within 15% of σ.
    const mean = a.reduce((s, x) => s + x, 0) / a.length;
    const sd = Math.sqrt(a.reduce((s, x) => s + (x - mean) ** 2, 0) / a.length);
    expect(sd).toBeGreaterThan(1.7);
    expect(sd).toBeLessThan(2.3);
    // Correlated over the time constant: 1 ms apart they barely change.
    expect(Math.abs(a[5000]! - a[5001]!)).toBeLessThan(0.2);
  });

  it("has no gusts at σ = 0", () => {
    const g = new Gusts(0, new Rng(1));
    expect(g.step(0.001)).toEqual({ x: 0, y: 0, z: 0 });
  });

  it("drags with ½ ρ C_d A v|v|", () => {
    // 5 m/s on 0.02 m²: 0.5 · 1.225 · 1 · 0.02 · 25 = 0.30625 N, against the motion.
    const d = bodyDrag({ x: 5, y: -5, z: 0 }, { x: 0.02, y: 0.04, z: 0.01 });
    expect(d.x).toBeCloseTo(0.30625, 9);
    expect(d.y).toBeCloseTo(-0.6125, 9);
    expect(d.z).toBe(0);
  });
});
