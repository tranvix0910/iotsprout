import { describe, expect, it } from "vitest";
import {
  ATMEGA328P,
  Circuit,
  Transient,
  capacitor,
  mcuPin,
  readAdc,
  readDigital,
  resistor,
  solveDc,
  vsource,
} from "./index";

describe("microcontroller pins (ATmega328P at 5 V)", () => {
  it("a HIGH output into 250 Ω (20 mA) stays above the 4.2 V VOH minimum", () => {
    const c = new Circuit();
    c.add(mcuPin("D13", "pin", { mode: "output", level: 1 }));
    c.add(resistor("RL", "pin", "0", 250));
    const v = solveDc(c).v("pin");
    expect(v).toBeGreaterThan(4.2);
    expect(v).toBeLessThan(5);
  });

  it("a LOW output sinking 20 mA stays below the 0.9 V VOL maximum", () => {
    const c = new Circuit();
    c.add(vsource("V5", "vcc", "0", 5));
    c.add(resistor("RL", "vcc", "pin", 250));
    c.add(mcuPin("D13", "pin", { mode: "output", level: 0 }));
    const v = solveDc(c).v("pin");
    expect(v).toBeLessThan(0.9);
    expect(v).toBeGreaterThan(0);
  });

  it("an unloaded HIGH output reads exactly VCC", () => {
    const c = new Circuit();
    c.add(mcuPin("D2", "pin", { mode: "output", level: 1 }));
    c.add(resistor("RL", "pin", "0", 1e12));
    expect(solveDc(c).v("pin")).toBeCloseTo(5, 6);
  });

  it("INPUT_PULLUP reads 5 V open and 0 V with a button to ground", () => {
    const open = new Circuit();
    open.add(mcuPin("D2", "pin", { mode: "input-pullup" }));
    expect(solveDc(open).v("pin")).toBeCloseTo(5, 3);
    expect(solveDc(open).floating).toEqual([]);

    const pressed = new Circuit();
    pressed.add(mcuPin("D2", "pin", { mode: "input-pullup" }));
    pressed.add(resistor("SW", "pin", "0", 0.05));
    expect(solveDc(pressed).v("pin")).toBeLessThan(0.001);
  });

  it("the pull-up and a 10 kΩ pull-down form a divider inside the 20–50 kΩ pull-up range", () => {
    const c = new Circuit();
    c.add(mcuPin("D2", "pin", { mode: "input-pullup" }));
    c.add(resistor("RD", "pin", "0", 10e3));
    const v = solveDc(c).v("pin");
    expect(v).toBeGreaterThan((5 * 10e3) / 60e3);
    expect(v).toBeLessThan((5 * 10e3) / 30e3);
  });

  it("a high-impedance input does not load a 100 kΩ divider", () => {
    const c = new Circuit();
    c.add(vsource("V5", "vcc", "0", 5));
    c.add(resistor("R1", "vcc", "pin", 100e3));
    c.add(resistor("R2", "pin", "0", 100e3));
    c.add(mcuPin("A0", "pin", { mode: "input" }));
    expect(solveDc(c).v("pin")).toBeCloseTo(2.5, 3);
  });

  it("a high-impedance input with nothing attached is reported floating, not an error", () => {
    const c = new Circuit();
    c.add(mcuPin("D7", "pin", { mode: "input" }));
    expect(solveDc(c).floating).toEqual(["pin"]);
  });

  it("switching a pin between steps changes the circuit (RC driven by a pin)", () => {
    const c = new Circuit();
    const pin = c.add(mcuPin("D9", "pin", { mode: "output", level: 0 }));
    c.add(resistor("R1", "pin", "cap", 10e3));
    c.add(capacitor("C1", "cap", "0", 1e-6));
    const sim = new Transient(c);
    expect(sim.step(1e-4).v("cap")).toBeCloseTo(0, 6);
    pin.setDrive({ mode: "output", level: 1 });
    let v = 0;
    for (let k = 0; k < 100; k++) v = sim.step(1e-4).v("cap");
    // τ = (10 kΩ + rOut) · 1 µF ≈ 10 ms; after 10 ms the cap is at about 63 %.
    expect(v).toBeGreaterThan(5 * 0.6);
    expect(v).toBeLessThan(5 * 0.66);
  });
});

describe("reading pins back", () => {
  it("uses VIL = 0.3·VCC and VIH = 0.6·VCC with hysteresis in between", () => {
    expect(readDigital(1.49, ATMEGA328P)).toBe(0);
    expect(readDigital(3.01, ATMEGA328P)).toBe(1);
    expect(readDigital(2.2, ATMEGA328P, 1)).toBe(1);
    expect(readDigital(2.2, ATMEGA328P, 0)).toBe(0);
    expect(readDigital(2.2, ATMEGA328P)).toBe(0);
  });

  it("converts with ADC = Vin·1024/VREF, clamped to 0–1023", () => {
    expect(readAdc(0, ATMEGA328P)).toBe(0);
    expect(readAdc(2.5, ATMEGA328P)).toBe(512);
    expect(readAdc(1, ATMEGA328P)).toBe(204);
    expect(readAdc(5, ATMEGA328P)).toBe(1023);
    expect(readAdc(7, ATMEGA328P)).toBe(1023);
    expect(readAdc(-1, ATMEGA328P)).toBe(0);
  });
});
