import { describe, expect, it } from "vitest";
import { LogicSim } from "./engine";
import { ICS, type IcName } from "./ics";
import type { Logic } from "./values";

// Pin numbers → names, typed in from the TI SN74HC datasheets (Pin Functions, D/N packages).
const QUAD_2IN = "1A 1B 1Y 2A 2B 2Y GND 3Y 3A 3B 4Y 4A 4B VCC"; // HC00, HC08, HC32, HC86
const PINOUTS: Record<IcName, string> = {
  "74HC00": QUAD_2IN,
  "74HC02": "1Y 1A 1B 2Y 2A 2B GND 3A 3B 3Y 4A 4B 4Y VCC",
  "74HC04": "1A 1Y 2A 2Y 3A 3Y GND 4Y 4A 5Y 5A 6Y 6A VCC",
  "74HC08": QUAD_2IN,
  "74HC14": "1A 1Y 2A 2Y 3A 3Y GND 4Y 4A 5Y 5A 6Y 6A VCC",
  "74HC32": QUAD_2IN,
  "74HC86": QUAD_2IN,
  "74HC595": "QB QC QD QE QF QG QH GND QH' SRCLR SRCLK RCLK OE SER QA VCC",
};

/** Add one chip with every pin on a net of the same name. */
function chip(name: IcName, vcc = 5) {
  const sim = new LogicSim({ vcc });
  const pins = Object.fromEntries(ICS[name].pins.map((p) => [p, p]));
  sim.add("u1", ICS[name].make(), pins);
  return sim;
}
const power = (sim: LogicSim) => (sim.drive("VCC", 1), sim.drive("GND", 0));

describe("DIP pinouts", () => {
  for (const name of Object.keys(PINOUTS) as IcName[])
    it(`${name} matches the datasheet`, () => {
      expect(ICS[name].pins.join(" ")).toBe(PINOUTS[name]);
    });
});

const gateChips: [IcName, number, (a: number, b: number) => number][] = [
  ["74HC00", 4, (a, b) => 1 - (a & b)],
  ["74HC02", 4, (a, b) => 1 - (a | b)],
  ["74HC08", 4, (a, b) => a & b],
  ["74HC32", 4, (a, b) => a | b],
  ["74HC86", 4, (a, b) => a ^ b],
];

describe("gate chips, every input combination of all gates at once", () => {
  for (const [name, n, fn] of gateChips)
    it(name, () => {
      const sim = chip(name);
      power(sim);
      for (let v = 0; v < 1 << (2 * n); v++) {
        for (let g = 0; g < n; g++) {
          sim.drive(`${g + 1}A`, ((v >> (2 * g)) & 1) as 0 | 1);
          sim.drive(`${g + 1}B`, ((v >> (2 * g + 1)) & 1) as 0 | 1);
        }
        sim.settle();
        for (let g = 0; g < n; g++)
          expect(sim.level(`${g + 1}Y`)).toBe(fn((v >> (2 * g)) & 1, (v >> (2 * g + 1)) & 1));
      }
    });

  for (const name of ["74HC04", "74HC14"] as const)
    it(`${name}, all 64 combinations of six inverters`, () => {
      const sim = chip(name);
      power(sim);
      for (let v = 0; v < 64; v++) {
        for (let g = 0; g < 6; g++) sim.drive(`${g + 1}A`, ((v >> g) & 1) as 0 | 1);
        sim.settle();
        for (let g = 0; g < 6; g++) expect(sim.level(`${g + 1}Y`)).toBe(1 - ((v >> g) & 1));
      }
    });
});

describe("power pins are required", () => {
  for (const name of Object.keys(PINOUTS) as IcName[])
    it(`${name} drives nothing without VCC high and GND low`, () => {
      const outputs = ICS[name].outputs;
      for (const [vcc, gnd] of [
        ["z", "z"],
        [1, "z"],
        ["z", 0],
        [0, 0],
      ] as [Logic, Logic][]) {
        const sim = chip(name);
        sim.drive("VCC", vcc);
        sim.drive("GND", gnd);
        sim.settle();
        for (const o of outputs) expect(sim.level(o)).toBe("z");
      }
    });
});

describe("74HC14 Schmitt inputs", () => {
  it("switches at VT+ rising and VT- falling, typical values at 4.5 V", () => {
    const sim = chip("74HC14", 4.5);
    power(sim);
    const trace: [number, Logic][] = [];
    const ramp = [0, 1, 1.5, 2, 2.4, 2.6, 3, 4.5, 3, 2, 1.7, 1.5, 0];
    for (const v of ramp) {
      sim.driveVolts("1A", v);
      sim.settle();
      trace.push([v, sim.level("1Y")]);
    }
    // Rising: output (inverted) falls between 2.4 and 2.6 V. Falling: rises between 1.7 and 1.5 V.
    expect(trace.map(([, l]) => l)).toEqual([1, 1, 1, 1, 1, 0, 0, 0, 0, 0, 0, 1, 1]);
  });

  it("a plain 74HC04 input between VIL and VIH gives an unknown output", () => {
    const sim = chip("74HC04", 4.5);
    power(sim);
    sim.driveVolts("1A", 2.5);
    sim.settle();
    expect(sim.level("1Y")).toBe("x");
  });
});

describe("74HC595 (SN74HC595 function table)", () => {
  const Q = ["QA", "QB", "QC", "QD", "QE", "QF", "QG", "QH"];
  function ready() {
    const sim = chip("74HC595");
    power(sim);
    for (const [p, v] of [
      ["SER", 0],
      ["SRCLK", 0],
      ["RCLK", 0],
      ["SRCLR", 1],
      ["OE", 0],
    ] as const)
      sim.drive(p, v);
    sim.settle();
    return sim;
  }
  const pulse = (sim: LogicSim, pin: string) => {
    sim.drive(pin, 1);
    sim.settle();
    sim.drive(pin, 0);
    sim.settle();
  };
  const shiftIn = (sim: LogicSim, bits: (0 | 1)[]) => {
    for (const b of bits) {
      sim.drive("SER", b);
      sim.settle();
      pulse(sim, "SRCLK");
    }
  };
  const outputs = (sim: LogicSim) => Q.map((q) => sim.level(q));

  it("shifts into QA first and shows the data only after RCLK rises", () => {
    const sim = ready();
    // First bit shifted ends up at QH after eight clocks.
    shiftIn(sim, [1, 0, 1, 1, 0, 0, 0, 1]);
    expect(outputs(sim)).toEqual([0, 0, 0, 0, 0, 0, 0, 0]);
    pulse(sim, "RCLK");
    expect(outputs(sim)).toEqual([1, 0, 0, 0, 1, 1, 0, 1]);
  });

  it("QH' follows the last shift stage, not the storage register", () => {
    const sim = ready();
    shiftIn(sim, [1, 0, 0, 0, 0, 0, 0]);
    expect(sim.level("QH'")).toBe(0);
    shiftIn(sim, [0]);
    expect(sim.level("QH'")).toBe(1);
    expect(sim.level("QH")).toBe(0); // storage not clocked yet
  });

  it("OE high disables QA–QH but not QH'", () => {
    const sim = ready();
    shiftIn(sim, [1, 1, 1, 1, 1, 1, 1, 1]);
    pulse(sim, "RCLK");
    sim.drive("OE", 1);
    sim.settle();
    expect(outputs(sim)).toEqual(Q.map(() => "z"));
    expect(sim.level("QH'")).toBe(1);
    sim.drive("OE", 0);
    sim.settle();
    expect(outputs(sim)).toEqual(Q.map(() => 1));
  });

  it("SRCLR low clears the shift register at once but leaves the storage register", () => {
    const sim = ready();
    shiftIn(sim, [1, 1, 1, 1, 1, 1, 1, 1]);
    pulse(sim, "RCLK");
    sim.drive("SRCLR", 0);
    sim.settle();
    expect(sim.level("QH'")).toBe(0);
    expect(outputs(sim)).toEqual(Q.map(() => 1));
    pulse(sim, "SRCLK"); // ignored while cleared
    sim.drive("SER", 1);
    pulse(sim, "SRCLK");
    pulse(sim, "RCLK");
    expect(outputs(sim)).toEqual(Q.map(() => 0));
  });

  it("with both clocks rising together, storage gets the data from before the shift", () => {
    const sim = ready();
    shiftIn(sim, [1]);
    sim.drive("SER", 0);
    sim.settle();
    sim.drive("SRCLK", 1);
    sim.drive("RCLK", 1);
    sim.settle();
    expect(outputs(sim)).toEqual([1, 0, 0, 0, 0, 0, 0, 0]);
  });

  it("SRCLK going 0 → x → 1 shifts once", () => {
    const sim = ready();
    shiftIn(sim, [1]);
    sim.drive("SER", 0);
    sim.settle();
    sim.drive("SRCLK", "x");
    sim.settle();
    sim.drive("SRCLK", 1);
    sim.settle();
    sim.drive("SRCLK", 0);
    sim.settle();
    pulse(sim, "RCLK");
    // One shift of 0 after the 1: QA = 0, QB = 1.
    expect(outputs(sim)).toEqual([0, 1, 0, 0, 0, 0, 0, 0]);
  });

  it("a shift edge while SRCLR is unknown merges the shifted data with a clear", () => {
    const sim = ready();
    sim.drive("SER", 1);
    sim.drive("SRCLR", "x");
    sim.settle();
    pulse(sim, "SRCLK");
    sim.drive("SRCLR", 1);
    sim.settle();
    pulse(sim, "RCLK");
    // Shifted: QA = 1, others 0. Cleared: all 0. Only QA differs.
    expect(outputs(sim)).toEqual(["x", 0, 0, 0, 0, 0, 0, 0]);
  });

  it("SRCLR low while SRCLK is unknown is not undone when the clock resolves", () => {
    const sim = ready();
    shiftIn(sim, [1]); // QA stage = 1
    sim.drive("SER", 0);
    sim.settle();
    sim.drive("SRCLK", "x");
    sim.settle();
    sim.drive("SRCLR", 0);
    sim.settle();
    sim.drive("SRCLR", 1);
    sim.settle();
    sim.drive("SRCLK", 1); // one edge after the clear: shifts a 0 into an empty register
    sim.settle();
    sim.drive("SRCLK", 0);
    sim.settle();
    pulse(sim, "RCLK");
    expect(outputs(sim)).toEqual([0, 0, 0, 0, 0, 0, 0, 0]);
  });

  it("SER that changes while SRCLK is unknown merges both values into QA", () => {
    const sim = ready();
    sim.drive("SER", 1);
    sim.settle();
    sim.drive("SRCLK", "x");
    sim.settle();
    sim.drive("SER", 0);
    sim.settle();
    sim.drive("SRCLK", 1);
    sim.settle();
    sim.drive("SRCLK", 0);
    sim.settle();
    pulse(sim, "RCLK");
    expect(outputs(sim)).toEqual(["x", 0, 0, 0, 0, 0, 0, 0]);
  });

  it("two chips cascade through QH' into SER", () => {
    const sim = new LogicSim();
    const shared = ["VCC", "GND", "SRCLK", "RCLK", "SRCLR", "OE"];
    for (const id of ["u1", "u2"]) {
      const pins = Object.fromEntries(
        ICS["74HC595"].pins.map((p) => [p, shared.includes(p) ? p : `${id}.${p}`]),
      );
      if (id === "u2") pins.SER = "u1.QH'"; // the cascade wire
      sim.add(id, ICS["74HC595"].make(), pins);
    }
    power(sim);
    for (const [p, v] of [
      ["u1.SER", 0],
      ["SRCLK", 0],
      ["RCLK", 0],
      ["SRCLR", 1],
      ["OE", 0],
    ] as const)
      sim.drive(p, v);
    sim.settle();
    const bits = [1, 1, 0, 0, 1, 0, 1, 0, 0, 0, 0, 1, 1, 1, 0, 1] as const;
    for (const b of bits) {
      sim.drive("u1.SER", b);
      sim.settle();
      pulse(sim, "SRCLK");
    }
    pulse(sim, "RCLK");
    // The first 8 bits moved on into u2: u2.QH holds bit 0, u1.QH holds bit 8, u1.QA bit 15.
    expect(Q.map((q) => sim.level(`u2.${q}`))).toEqual([0, 1, 0, 1, 0, 0, 1, 1]);
    expect(Q.map((q) => sim.level(`u1.${q}`))).toEqual([1, 0, 1, 1, 1, 0, 0, 0]);
  });
});
