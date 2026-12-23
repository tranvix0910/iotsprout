import { describe, expect, it } from "vitest";
import { TT_MOTOR } from "@iotsprout/robot";
import { Battery, cellOcv } from "./battery";
import { dcMotor, dcMotorConstants, dcMotorDrive, supplyCurrent } from "./dcMotor";
import { SG90, servoSpeed, servoTarget, slew } from "./servo";
import { NEMA17, stepAngle, stepperSync } from "./stepper";

describe("dcMotor", () => {
  // TT motor at 6 V: 200 rpm = 20.944 rad/s, 0.8 kgf·cm = 0.078453 N·m, 1.5 A stall.
  const c = dcMotorConstants(TT_MOTOR);

  it("derives k_e, k_t and R from the datasheet", () => {
    expect(c.ke).toBeCloseTo(6 / 20.944, 4); // 0.28648 V·s/rad
    expect(c.kt).toBeCloseTo(0.078453 / 1.5, 5); // 0.052302 N·m/A
    expect(c.resistance).toBeCloseTo(4, 6); // 6 V / 1.5 A
  });

  it("gives stall torque at rest and zero torque at no-load speed", () => {
    expect(dcMotor(c, 6, 0).torque).toBeCloseTo(0.078453, 5);
    expect(dcMotor(c, 6, 0).current).toBeCloseTo(1.5, 6);
    expect(dcMotor(c, 6, 20.944).torque).toBeCloseTo(0, 4);
    // Half way along the line at half speed; half voltage halves both ends.
    expect(dcMotor(c, 6, 10.472).torque).toBeCloseTo(0.039227, 5);
    expect(dcMotor(c, 3, 0).torque).toBeCloseTo(0.039227, 5);
    expect(dcMotor(c, -6, 0).torque).toBeCloseTo(-0.078453, 5);
  });

  it("matches the viscous form b·(ω₀ − ω) used by the joint motor", () => {
    const d = dcMotorDrive(c, 4.5);
    expect(d.target).toBeCloseTo(15.708, 3); // 0.75 × 20.944
    for (const w of [0, 5, 15, 25])
      expect(d.damping * (d.target - w)).toBeCloseTo(dcMotor(c, 4.5, w).torque, 9);
  });

  it("draws duty × winding current from the supply under PWM, nothing when braking", () => {
    // Free-running at duty 0.5 on 6 V: ω = 10.472 rad/s, I_w = 0 (ideal motor), supply 0.
    expect(supplyCurrent(dcMotor(c, 3, 10.472).current, 0.5)).toBeCloseTo(0, 4);
    // Half free speed at duty 0.5: I_w = (3 − 0.28648 × 5.236) / 4 = 0.375 A, supply 0.1875 A.
    expect(supplyCurrent(dcMotor(c, 3, 5.236).current, 0.5)).toBeCloseTo(0.1875, 4);
    // Stall at duty 0.5: I_w = 3 / 4 = 0.75 A, supply 0.375 A (power 6 × 0.375 = 3 × 0.75).
    expect(supplyCurrent(dcMotor(c, 3, 0).current, 0.5)).toBeCloseTo(0.375, 9);
    expect(supplyCurrent(dcMotor(c, -3, 0).current, -0.5)).toBeCloseTo(0.375, 9);
    // Brake at duty 0 while coasting: the winding current circulates in the bridge.
    expect(Math.abs(dcMotor(c, 0, 5.9).current)).toBeGreaterThan(0.4);
    expect(supplyCurrent(dcMotor(c, 0, 5.9).current, 0)).toBe(0);
    // Driven faster than the voltage allows (regeneration) is not drawn either.
    expect(supplyCurrent(dcMotor(c, 3, 15).current, 0.5)).toBe(0);
  });
});

describe("servo", () => {
  it("maps pulse width to angle linearly and clamps", () => {
    expect(servoTarget(SG90, 544)).toBe(0);
    expect(servoTarget(SG90, 1472)).toBeCloseTo(90, 6);
    expect(servoTarget(SG90, 2400)).toBe(180);
    expect(servoTarget(SG90, 3000)).toBe(180);
    expect(servoTarget(SG90, 100)).toBe(0);
  });

  it("slews at the datasheet speed (SG90: 60° in 0.1 s)", () => {
    expect(servoSpeed(SG90)).toBe(600);
    let a = 0;
    for (let i = 0; i < 100; i++) a = slew(a, 90, 600, 0.001);
    expect(a).toBeCloseTo(60, 6);
    for (let i = 0; i < 100; i++) a = slew(a, 90, 600, 0.001);
    expect(a).toBe(90);
  });
});

describe("stepper", () => {
  const a = stepAngle(NEMA17); // 1.8°

  it("has 1.8° steps for a 200-step motor", () => {
    expect((a * 180) / Math.PI).toBeCloseTo(1.8, 9);
  });

  it("keeps sync within two steps and slips one electrical cycle beyond", () => {
    expect(stepperSync(NEMA17, 100, 0, 99 * a)).toBe(0);
    expect(stepperSync(NEMA17, 100, 0, 98.1 * a)).toBe(0);
    // Rotor held back 3 steps: it falls into the pole 4 steps behind.
    expect(stepperSync(NEMA17, 100, 0, 97 * a)).toBe(-4);
    expect(stepperSync(NEMA17, 100, -4, 96 * a)).toBe(-4);
    expect(stepperSync(NEMA17, 100, 0, 91 * a)).toBe(-8);
  });
});

describe("battery", () => {
  it("interpolates the open-circuit curve", () => {
    expect(cellOcv("liion", 1)).toBe(4.2);
    expect(cellOcv("liion", 0)).toBe(3.0);
    expect(cellOcv("liion", 0.35)).toBeCloseTo(3.675, 6);
    expect(cellOcv("nimh", 2)).toBe(1.4);
  });

  it("sags with current and drains by coulomb counting", () => {
    // 2S Li-ion, 2000 mAh, 0.2 Ω: 8.4 V open, 8.0 V at 2 A.
    const b = new Battery({
      chemistry: "liion",
      cells: 2,
      capacity: 2000,
      internalResistance: 0.2,
    });
    expect(b.openCircuit).toBeCloseTo(8.4, 9);
    expect(b.voltage(2)).toBeCloseTo(8.0, 9);
    // 2 A for 360 s is 200 mAh: 10% of the charge.
    for (let i = 0; i < 360; i++) b.drain(2, 1);
    expect(b.soc).toBeCloseTo(0.9, 9);
    expect(b.openCircuit).toBeCloseTo(2 * 4.05, 9);
    b.drain(-5, 1);
    expect(b.current).toBe(0);
  });

  it("reads 0 V when empty", () => {
    const b = new Battery({
      chemistry: "lipo",
      cells: 1,
      capacity: 1,
      internalResistance: 0,
      charge: 0,
    });
    expect(b.voltage()).toBe(0);
  });
});
