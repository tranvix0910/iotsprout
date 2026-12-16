import { describe, expect, it } from "vitest";
import {
  BJTS,
  Circuit,
  DIODES,
  OPAMPS,
  Transient,
  bjt,
  capacitor,
  diode,
  mcuPin,
  opamp,
  resistor,
  vsource,
  waveform,
} from "./index";

/**
 * A circuit about the size of a busy lesson: a PWM pin into a 10-stage RC ladder, a buffer,
 * a transistor driving an LED, and a rectifier. 20 unknowns (18 nodes, 2 source currents).
 */
const lessonCircuit = () => {
  const c = new Circuit();
  const pwm = c.add(mcuPin("D9", "pwm", { mode: "output", level: 1 }));
  c.add(vsource("VCC", "vcc", "0", 5));
  let prev = "pwm";
  for (let k = 0; k < 10; k++) {
    c.add(resistor(`R${k}`, prev, `n${k}`, 1000));
    c.add(capacitor(`C${k}`, `n${k}`, "0", 1e-7));
    prev = `n${k}`;
  }
  c.add(
    opamp("U1", { plus: prev, minus: "buf", out: "buf", vPos: "vcc", vNeg: "0" }, OPAMPS.LM358),
  );
  c.add(resistor("RB", "buf", "b", 4700));
  c.add(bjt("Q1", "led", "b", "0", BJTS["2N2222"]));
  c.add(resistor("RLED", "vcc", "la", 220));
  c.add(diode("LED", "la", "led", DIODES.generic));
  c.add(vsource("AC", "ac", "0", waveform({ shape: "sine", frequency: 50, amplitude: 9 })));
  c.add(diode("D1", "ac", "dc", DIODES["1N4007"]));
  c.add(capacitor("CF", "dc", "0", 100e-6, { polarized: true }));
  c.add(resistor("RL", "dc", "0", 1000));
  return { c, pwm };
};

describe("speed", () => {
  it("steps a 20-unknown circuit with a toggling pin fast enough for a Web Worker", () => {
    const { c, pwm } = lessonCircuit();
    const sim = new Transient(c, { initial: "zero" });
    const steps = 5000;
    const start = performance.now();
    for (let k = 0; k < steps; k++) {
      if (k % 20 === 0) pwm.setDrive({ mode: "output", level: (k / 20) % 2 ? 0 : 1 });
      sim.step(2e-5);
    }
    const perStepUs = ((performance.now() - start) / steps) * 1000;
    console.log(`analog step: ${perStepUs.toFixed(1)} µs for ${sim.size} unknowns`);
    expect(sim.size).toBe(20);
    // Generous bound so slow CI passes; the measured figure is recorded in docs/TASKS.md.
    expect(perStepUs).toBeLessThan(1000);
  });
});
