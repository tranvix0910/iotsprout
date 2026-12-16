import { describe, expect, it } from "vitest";
import {
  BATTERIES,
  BJTS,
  Circuit,
  DIODES,
  MOSFETS,
  OPAMPS,
  OPTOCOUPLERS,
  REGULATORS,
  Transient,
  battery,
  bjt,
  capacitor,
  diode,
  isource,
  mosfet,
  opamp,
  optocoupler,
  regulator,
  resistor,
  solveDc,
  vsource,
  waveform,
  type DiodeModel,
} from "./index";

/** 5 V → 1 kΩ → diode → ground; returns the forward drop and current. */
const forward = (model: DiodeModel, volts = 5, ohms = 1000) => {
  const c = new Circuit();
  c.add(vsource("V1", "in", "0", volts));
  c.add(resistor("R1", "in", "a", ohms));
  c.add(diode("D1", "a", "0", DIODES[model]));
  const r = solveDc(c);
  return { vf: r.v("a"), i: r.i("D1") };
};

describe("diodes", () => {
  it("1N4148 at about 4.3 mA drops near its 0.72 V @ 5 mA datasheet point", () => {
    const { vf, i } = forward("1N4148");
    expect(i).toBeCloseTo((5 - vf) / 1000, 9);
    expect(vf).toBeGreaterThan(0.65);
    expect(vf).toBeLessThan(0.75);
  });

  it("1N4007 stays under its 1.1 V maximum at 1 A", () => {
    const { vf, i } = forward("1N4007", 6, 5);
    expect(i).toBeGreaterThan(0.95);
    expect(vf).toBeLessThan(1.1);
    expect(vf).toBeGreaterThan(0.8);
  });

  it("Schottky 1N5817 and 1N5819 stay under their 0.45 V and 0.6 V maxima at 1 A", () => {
    const a = forward("1N5817", 6, 5.6);
    const b = forward("1N5819", 6, 5.4);
    expect(a.i).toBeGreaterThan(0.95);
    expect(b.i).toBeGreaterThan(0.95);
    expect(a.vf).toBeLessThan(0.45);
    expect(b.vf).toBeLessThan(0.6);
  });

  it("a Schottky drops less than a silicon diode at the same current", () => {
    expect(forward("1N5817").vf).toBeLessThan(forward("1N4148").vf - 0.2);
    expect(forward("generic").vf).toBeGreaterThan(0.55);
    expect(forward("generic").vf).toBeLessThan(0.75);
  });

  it("blocks in reverse: 5 V reverse through 1 kΩ leaks under 5 µA (1N4007 IR max)", () => {
    const c = new Circuit();
    c.add(vsource("V1", "in", "0", 5));
    c.add(resistor("R1", "in", "k", 1000));
    c.add(diode("D1", "0", "k", DIODES["1N4007"]));
    expect(Math.abs(solveDc(c).i("D1"))).toBeLessThan(5e-6);
  });

  it("half-wave rectifies 10 V peak 50 Hz into 1 kΩ: peak ≈ 10 − Vf, no negative half", () => {
    const c = new Circuit();
    c.add(vsource("V1", "ac", "0", waveform({ shape: "sine", frequency: 50, amplitude: 10 })));
    c.add(diode("D1", "ac", "out", DIODES["1N4007"]));
    c.add(resistor("RL", "out", "0", 1000));
    const sim = new Transient(c, { initial: "zero" });
    let max = -Infinity;
    let min = Infinity;
    for (let k = 0; k < 800; k++) {
      const v = sim.step(5e-5).v("out");
      max = Math.max(max, v);
      min = Math.min(min, v);
    }
    expect(max).toBeGreaterThan(9.1);
    expect(max).toBeLessThan(9.45);
    expect(min).toBeGreaterThan(-0.01);
  });

  it("with 100 µF smoothing the ripple is near I/(f·C) ≈ 1.8 V", () => {
    const c = new Circuit();
    c.add(vsource("V1", "ac", "0", waveform({ shape: "sine", frequency: 50, amplitude: 10 })));
    c.add(diode("D1", "ac", "out", DIODES["1N4007"]));
    c.add(resistor("RL", "out", "0", 1000));
    c.add(capacitor("C1", "out", "0", 100e-6, { polarized: true }));
    const sim = new Transient(c, { initial: "zero" });
    for (let k = 0; k < 2000; k++) sim.step(5e-5);
    let max = -Infinity;
    let min = Infinity;
    for (let k = 0; k < 400; k++) {
      const v = sim.step(5e-5).v("out");
      max = Math.max(max, v);
      min = Math.min(min, v);
    }
    expect(max - min).toBeGreaterThan(1.3);
    expect(max - min).toBeLessThan(2.2);
  });
});

describe("Zener 1N4733 (5.1 V ± 5 % at 49 mA, 7 Ω)", () => {
  /** Reverse voltage across the Zener with `amps` forced into its cathode. */
  const vz = (amps: number) => {
    const c = new Circuit();
    c.add(isource("I1", "0", "z", amps));
    c.add(diode("DZ", "0", "z", DIODES["1N4733"]));
    return solveDc(c).v("z");
  };
  /** Small-signal impedance dV/dI around `amps`. */
  const impedance = (amps: number) => (vz(amps * 1.01) - vz(amps * 0.99)) / (amps * 0.02);

  it("has a sharp knee: 2 mA already holds within 10 % of VZ (datasheet ZZK ≤ 550 Ω at 1 mA)", () => {
    expect(vz(0.049)).toBeGreaterThan(4.85);
    expect(vz(0.049)).toBeLessThan(5.36);
    expect(vz(0.002)).toBeGreaterThan(5.1 * 0.9);
    expect(vz(0.002)).toBeLessThan(vz(0.049));
  });

  it("has ZZT ≤ 7 Ω at 49 mA and ZZK ≤ 550 Ω at 1 mA", () => {
    // The model is fitted to exactly ZZT at IZT; the secant over ±1 % reads within 0.05 Ω.
    expect(impedance(0.049)).toBeCloseTo(7, 1);
    expect(impedance(0.001)).toBeLessThanOrEqual(550);
  });

  const zener = (supply: number, load?: number) => {
    const c = new Circuit();
    c.add(vsource("V1", "in", "0", supply));
    c.add(resistor("R1", "in", "z", 220));
    c.add(diode("DZ", "0", "z", DIODES["1N4733"]));
    if (load) c.add(resistor("RL", "z", "0", load));
    return solveDc(c).v("z");
  };

  it("regulates 12 V through 220 Ω to 5.1 V within the 4.85–5.36 V tolerance", () => {
    expect(zener(12)).toBeGreaterThan(4.85);
    expect(zener(12)).toBeLessThan(5.36);
  });

  it("moves less than 0.3 V when the supply goes from 10 V to 15 V", () => {
    expect(Math.abs(zener(15) - zener(10))).toBeLessThan(0.3);
  });

  it("still regulates with a 1 kΩ load", () => {
    expect(zener(12, 1000)).toBeGreaterThan(4.8);
  });

  it("leaks at most 10 µA at 1 V reverse (datasheet IR)", () => {
    const c = new Circuit();
    c.add(vsource("V1", "z", "0", 1));
    c.add(diode("DZ", "0", "z", DIODES["1N4733"]));
    expect(Math.abs(solveDc(c).i("DZ"))).toBeLessThan(10e-6);
  });

  it("conducts forward like a silicon diode", () => {
    expect(forward("1N4733").vf).toBeLessThan(0.85);
  });
});

describe("BJTs", () => {
  /** Low-side NPN switch: 5 V → Rc → collector; base from `vb` through Rb. */
  const npn = (model: keyof typeof BJTS, vb: number, rb: number, rc: number, vcc = 5) => {
    const c = new Circuit();
    c.add(vsource("VCC", "vcc", "0", vcc));
    c.add(vsource("VB", "drive", "0", vb));
    c.add(resistor("RB", "drive", "b", rb));
    c.add(resistor("RC", "vcc", "c", rc));
    c.add(bjt("Q1", "c", "b", "0", BJTS[model]));
    const r = solveDc(c);
    return { vce: r.v("c"), ic: r.i("RC"), ib: r.i("RB") };
  };

  it("2N2222 saturates: 4.3 mA base, 22 mA load, VCE(sat) under 0.3 V", () => {
    expect(npn("2N2222", 5, 1000, 220).vce).toBeLessThan(0.3);
  });

  it("2N2222 is off with 0 V on the base", () => {
    const off = npn("2N2222", 0, 1000, 220);
    expect(off.ic).toBeLessThan(1e-6);
    expect(off.vce).toBeGreaterThan(4.99);
  });

  it.each([
    ["2N2222", 100, 300],
    ["BC547", 110, 800],
  ] as const)("%s in the active region has Ic/Ib inside its hFE range %i–%i", (model, lo, hi) => {
    const { ic, ib } = npn(model, 5, 1e6, 1000);
    expect(ic / ib).toBeGreaterThan(lo);
    expect(ic / ib).toBeLessThan(hi);
    expect(npn(model, 5, 1e6, 1000).vce).toBeGreaterThan(0.5);
  });

  it("2N3055 at about 1 A has Ic/Ib inside hFE 20–70", () => {
    const { ic, ib, vce } = npn("2N3055", 12, 560, 4, 12);
    expect(vce).toBeGreaterThan(1);
    expect(ic / ib).toBeGreaterThan(20);
    expect(ic / ib).toBeLessThan(70);
  });

  it.each(["2N3906", "BC557"] as const)(
    "%s as a high-side switch drops under 0.25 V and is off with the base high",
    (model) => {
      const run = (vb: number) => {
        const c = new Circuit();
        c.add(vsource("VCC", "vcc", "0", 5));
        c.add(vsource("VB", "drive", "0", vb));
        c.add(resistor("RB", "drive", "b", 4700));
        c.add(resistor("RL", "c", "0", 1000));
        c.add(bjt("Q1", "c", "b", "vcc", BJTS[model]));
        return solveDc(c);
      };
      const on = run(0);
      expect(5 - on.v("c")).toBeLessThan(0.25);
      expect(run(5).i("RL")).toBeLessThan(1e-6);
    },
  );
});

describe("MOSFETs", () => {
  const lowSide = (model: keyof typeof MOSFETS, vgs: number, vdd: number, load: number) => {
    const c = new Circuit();
    c.add(vsource("VDD", "vdd", "0", vdd));
    c.add(vsource("VG", "g", "0", vgs));
    c.add(resistor("RL", "vdd", "d", load));
    c.add(mosfet("M1", "d", "g", "0", MOSFETS[model]));
    const r = solveDc(c);
    return { vds: r.v("d"), id: r.i("RL") };
  };

  it("2N7000 switches a 50 mA load from a 5 V pin with VDS under 0.3 V", () => {
    expect(lowSide("2N7000", 5, 5, 100).vds).toBeLessThan(0.3);
  });

  it("2N7000 is off at VGS = 0 (IDSS at most 1 µA)", () => {
    expect(lowSide("2N7000", 0, 5, 100).id).toBeLessThan(1e-6);
  });

  it("IRF540 at VGS = 10 V carries about 12 A with RDS(on) ≤ 77 mΩ", () => {
    const { vds, id } = lowSide("IRF540", 10, 12, 1);
    expect(vds / id).toBeLessThan(0.077);
    expect(id).toBeGreaterThan(10);
  });

  it.each([
    ["IRF9540", 0.2],
    ["FQP27P06", 0.07],
  ] as const)("%s as a high-side switch at VGS = −12 V stays under %f Ω", (model, rds) => {
    const run = (vg: number) => {
      const c = new Circuit();
      c.add(vsource("VDD", "vdd", "0", 12));
      c.add(vsource("VG", "g", "0", vg));
      c.add(resistor("RL", "d", "0", 10));
      c.add(mosfet("M1", "d", "g", "vdd", MOSFETS[model]));
      return solveDc(c);
    };
    const on = run(0);
    expect((12 - on.v("d")) / on.i("RL")).toBeLessThan(rds);
    expect(run(12).i("RL")).toBeLessThan(1e-6);
  });
});

describe("op-amps", () => {
  /** Inverting amplifier, gain −Rf/Rin, on a split supply. */
  const inverting = (model: keyof typeof OPAMPS, vin: number, rails: number, gain: number) => {
    const c = new Circuit();
    c.add(vsource("VP", "vp", "0", rails));
    c.add(vsource("VN", "vn", "0", -rails));
    c.add(vsource("VI", "in", "0", vin));
    c.add(resistor("RIN", "in", "minus", 10e3));
    c.add(resistor("RF", "minus", "out", gain * 10e3));
    c.add(resistor("RL", "out", "0", 10e3));
    c.add(
      opamp("U1", { plus: "0", minus: "minus", out: "out", vPos: "vp", vNeg: "vn" }, OPAMPS[model]),
    );
    return solveDc(c).v("out");
  };

  /** Non-inverting amplifier, gain 1 + Rf/Rg, on a single supply. */
  const nonInverting = (model: keyof typeof OPAMPS, vin: number, vcc: number, gain: number) => {
    const c = new Circuit();
    c.add(vsource("VCC", "vcc", "0", vcc));
    c.add(vsource("VI", "in", "0", vin));
    c.add(resistor("RG", "minus", "0", 10e3));
    c.add(resistor("RF", "minus", "out", (gain - 1) * 10e3));
    c.add(resistor("RL", "out", "0", 10e3));
    c.add(
      opamp(
        "U1",
        { plus: "in", minus: "minus", out: "out", vPos: "vcc", vNeg: "0" },
        OPAMPS[model],
      ),
    );
    return solveDc(c).v("out");
  };

  it("LM741 inverting ×10: 0.5 V in gives −5 V", () => {
    expect(inverting("LM741", 0.5, 15, 10)).toBeCloseTo(-5, 2);
  });

  it("LM741 clips 2 V × −10 at ±15 V between −14.5 V and −12 V (datasheet swing ±12 min, ±14 typ)", () => {
    const v = inverting("LM741", 2, 15, 10);
    expect(v).toBeGreaterThan(-14.5);
    expect(v).toBeLessThan(-12);
    expect(inverting("LM741", -2, 15, 10)).toBeGreaterThan(12);
  });

  it("TL072 clips at ±15 V between 12 V and 14 V (datasheet ±13.5 typ at 10 kΩ)", () => {
    const v = inverting("TL072", -2, 15, 10);
    expect(v).toBeGreaterThan(12);
    expect(v).toBeLessThan(14);
  });

  it.each(["LM358", "LM324"] as const)(
    "%s non-inverting ×2 on 5 V: 1 V → 2 V, 2 V clips near VCC − 1.5 V, 0 V stays near ground",
    (model) => {
      expect(nonInverting(model, 1, 5, 2)).toBeCloseTo(2, 2);
      const high = nonInverting(model, 2, 5, 2);
      expect(high).toBeGreaterThan(3.2);
      expect(high).toBeLessThan(3.8);
      expect(nonInverting(model, 0, 5, 2)).toBeLessThan(0.03);
    },
  );

  it("the ideal op-amp clips exactly at its rails", () => {
    expect(nonInverting("ideal", 1, 5, 2)).toBeCloseTo(2, 4);
    expect(nonInverting("ideal", 4, 5, 2)).toBeCloseTo(5, 2);
    expect(inverting("ideal", 2, 9, 10)).toBeCloseTo(-9, 2);
  });

  it("an op-amp with no supply puts out nothing", () => {
    expect(Math.abs(nonInverting("LM358", 1, 0, 2))).toBeLessThan(0.05);
  });
});

describe("regulators", () => {
  const fixed = (model: "7805" | "7812" | "7905", vin: number, load: number) => {
    const c = new Circuit();
    c.add(vsource("VIN", "in", "0", vin));
    c.add(regulator("U1", { input: "in", ref: "0", output: "out" }, REGULATORS[model]));
    c.add(resistor("RL", "out", "0", load));
    return solveDc(c);
  };

  it("7805 with 9 V in and 100 mA out gives 5 V within 4.8–5.2 V", () => {
    const v = fixed("7805", 9, 50).v("out");
    expect(v).toBeGreaterThan(4.8);
    expect(v).toBeLessThan(5.2);
  });

  it("7805 in dropout follows the input about 2 V below (6 V in → about 4 V)", () => {
    const v = fixed("7805", 6, 50).v("out");
    expect(v).toBeGreaterThan(3.8);
    expect(v).toBeLessThan(4.2);
  });

  it("7805 draws its load current plus about 5 mA quiescent from the input", () => {
    const r = fixed("7805", 9, 50);
    const iin = r.i("VIN");
    expect(iin - r.i("RL")).toBeGreaterThan(0.003);
    expect(iin - r.i("RL")).toBeLessThan(0.008);
  });

  it("7805 with no input gives no output", () => {
    expect(fixed("7805", 0, 50).v("out")).toBeLessThan(0.05);
  });

  it("7812 with 15 V in gives 12 V within 11.5–12.5 V", () => {
    const v = fixed("7812", 15, 120).v("out");
    expect(v).toBeGreaterThan(11.5);
    expect(v).toBeLessThan(12.5);
  });

  it("7905 with −9 V in gives −5 V within −5.2 to −4.8 V", () => {
    const v = fixed("7905", -9, 50).v("out");
    expect(v).toBeLessThan(-4.8);
    expect(v).toBeGreaterThan(-5.2);
  });

  it("LM317 with 240 Ω / 720 Ω gives 1.25·(1 + 720/240) + 50 µA·720 ≈ 5.04 V", () => {
    const c = new Circuit();
    c.add(vsource("VIN", "in", "0", 12));
    c.add(regulator("U1", { input: "in", ref: "adj", output: "out" }, REGULATORS.LM317));
    c.add(resistor("R1", "out", "adj", 240));
    c.add(resistor("R2", "adj", "0", 720));
    // ±0.5 mV: IADJ alone adds 36 mV, so a missing or wrong ADJ current fails this.
    expect(solveDc(c).v("out")).toBeCloseTo(1.25 * 4 + 50e-6 * 720, 3);
  });

  it("7805 powered off with 5 V held on its output neither sinks into IN nor draws quiescent current", () => {
    const c = new Circuit();
    c.add(vsource("VIN", "in", "0", 0));
    c.add(regulator("U1", { input: "in", ref: "0", output: "out" }, REGULATORS["7805"]));
    c.add(vsource("VOUT", "out", "0", 5));
    const r = solveDc(c);
    expect(Math.abs(r.i("VIN"))).toBeLessThan(1e-6);
    expect(r.i("U1")).toBeGreaterThan(-1e-6);
  });

  it("7805 with its output above the set point (5.5 V from a supply) does not sink current", () => {
    const c = new Circuit();
    c.add(vsource("VIN", "in", "0", 9));
    c.add(regulator("U1", { input: "in", ref: "0", output: "out" }, REGULATORS["7805"]));
    c.add(vsource("VOUT", "out", "0", 5.5));
    expect(solveDc(c).i("U1")).toBeGreaterThan(-1e-6);
  });
});

describe("optocouplers", () => {
  const opto = (model: keyof typeof OPTOCOUPLERS, vled: number, rload: number) => {
    const c = new Circuit();
    c.add(vsource("VLED", "drive", "0", vled));
    c.add(resistor("RLED", "drive", "a", 390));
    c.add(vsource("VCC", "vcc", "0", 10));
    c.add(resistor("RL", "vcc", "c", rload));
    c.add(
      optocoupler(
        "U1",
        { anode: "a", cathode: "0", collector: "c", emitter: "0" },
        OPTOCOUPLERS[model],
      ),
    );
    const r = solveDc(c);
    return { ifwd: r.i("RLED"), ic: r.i("RL"), vce: r.v("c"), vf: r.v("a") };
  };

  it.each([
    ["4N25", 0.2, 1.5],
    ["PC817", 0.5, 6],
  ] as const)("%s transfers Ic/If inside its CTR range (%f–%f) at 10 mA", (model, lo, hi) => {
    const { ifwd, ic, vce, vf } = opto(model, 5, 100);
    expect(ifwd).toBeGreaterThan(0.008);
    expect(vf).toBeGreaterThan(1);
    expect(vf).toBeLessThan(1.5);
    expect(vce).toBeGreaterThan(1);
    expect(ic / ifwd).toBeGreaterThan(lo);
    expect(ic / ifwd).toBeLessThan(hi);
  });

  it.each(["4N25", "PC817"] as const)(
    "%s saturates into 10 kΩ under 0.5 V and is off with no LED current",
    (model) => {
      expect(opto(model, 5, 10e3).vce).toBeLessThan(0.5);
      expect(opto(model, 0, 10e3).ic).toBeLessThan(1e-7);
    },
  );
});

describe("sources", () => {
  it.each([
    ["9V", 9],
    ["AA", 1.5],
    ["CR2032", 3],
  ] as const)(
    "%s battery reads %f V open and sags under load by its internal resistance",
    (model, volts) => {
      const run = (load: number) => {
        const c = new Circuit();
        c.add(battery("B1", "p", "0", BATTERIES[model]));
        c.add(resistor("RL", "p", "0", load));
        return solveDc(c).v("p");
      };
      expect(run(1e9)).toBeCloseTo(volts, 4);
      const load = 100;
      const expected = (volts * load) / (load + BATTERIES[model].resistance);
      expect(run(load)).toBeCloseTo(expected, 6);
      expect(run(load)).toBeLessThan(volts);
    },
  );

  it("the signal generator makes sine, square and triangle with offset", () => {
    const sine = waveform({ shape: "sine", frequency: 1000, amplitude: 2, offset: 1 });
    const square = waveform({ shape: "square", frequency: 1000, amplitude: 2 });
    const tri = waveform({ shape: "triangle", frequency: 1000, amplitude: 2 });
    expect(sine(0)).toBeCloseTo(1, 9);
    expect(sine(0.25e-3)).toBeCloseTo(3, 9);
    expect(square(0.1e-3)).toBe(2);
    expect(square(0.6e-3)).toBe(-2);
    expect(tri(0)).toBeCloseTo(0, 9);
    expect(tri(0.25e-3)).toBeCloseTo(2, 9);
    expect(tri(0.75e-3)).toBeCloseTo(-2, 9);
  });
});

describe("warnings", () => {
  it("warns when an electrolytic capacitor is reverse biased", () => {
    const run = (volts: number) => {
      const c = new Circuit();
      c.add(vsource("V1", "a", "0", volts));
      c.add(resistor("R1", "a", "0", 1000));
      c.add(capacitor("C1", "a", "0", 100e-6, { polarized: true }));
      return new Transient(c).step(1e-4).warnings;
    };
    expect(run(5)).toEqual([]);
    expect(run(-5)).toEqual([expect.objectContaining({ code: "reverse-polarity", element: "C1" })]);
  });

  it("does not warn for a ceramic capacitor in reverse", () => {
    const c = new Circuit();
    c.add(vsource("V1", "a", "0", -5));
    c.add(resistor("R1", "a", "0", 1000));
    c.add(capacitor("C1", "a", "0", 100e-9));
    expect(solveDc(c).warnings).toEqual([]);
  });
});
