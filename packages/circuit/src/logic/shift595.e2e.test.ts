import { readFileSync } from "node:fs";
import { AvrRunner, CLOCK_HZ, loadHex, type ArduinoPin } from "@iotsprout/sim-core";
import { describe, expect, it } from "vitest";
import { LogicSim } from "./engine";
import { ICS } from "./ics";

const Q = ["QA", "QB", "QC", "QD", "QE", "QF", "QG", "QH"];

/** Bits 0..7 of a byte, i.e. the expected QA..QH of a chip that holds it after MSB-first shifting. */
const bitsOf = (byte: number) => Array.from({ length: 8 }, (_, i) => (byte >> i) & 1);

describe("two cascaded 74HC595 driven by real shiftOut firmware", () => {
  it("show the two 16-bit values the sketch sends, low byte in the first chip", () => {
    const hex = readFileSync(
      new URL("../../../sim-core/test/fixtures/shift595.hex", import.meta.url),
      "utf8",
    );
    const runner = new AvrRunner(loadHex(hex));
    const sim = new LogicSim();
    const shared = ["VCC", "GND", "SRCLK", "RCLK", "SRCLR", "OE"];
    for (const id of ["u1", "u2"]) {
      const pins = Object.fromEntries(
        ICS["74HC595"].pins.map((p) => [p, shared.includes(p) ? p : `${id}.${p}`]),
      );
      if (id === "u2") pins.SER = "u1.QH'";
      sim.add(id, ICS["74HC595"].make(), pins);
    }
    // Board wiring: 5V → VCC and SRCLR, GND → GND and OE, D11 → SER, D12 → SRCLK, D8 → RCLK.
    sim.drive("VCC", 1);
    sim.drive("SRCLR", 1);
    sim.drive("GND", 0);
    sim.drive("OE", 0);
    const board: [ArduinoPin, string][] = [
      ["D11", "u1.SER"],
      ["D12", "SRCLK"],
      ["D8", "RCLK"],
    ];
    const ns = () => (runner.cpu.cycles * 1e9) / CLOCK_HZ;
    let edges = 0;
    const sync = () => {
      const t = ns();
      sim.run(t);
      for (const [pin, net] of board)
        sim.drive(net, runner.isOutput(pin) ? (runner.readPin(pin) ? 1 : 0) : "z", t);
    };
    sync();
    runner.onArduinoPin((pin) => {
      if (!board.some(([p]) => p === pin)) return;
      edges++;
      sync();
    });

    const read = (id: string) => Q.map((q) => sim.level(`${id}.${q}`));
    runner.runFor(10);
    sync();
    sim.settle();
    expect(read("u1")).toEqual(bitsOf(0x81));
    expect(read("u2")).toEqual(bitsOf(0x3c));

    runner.runFor(30);
    sync();
    sim.settle();
    expect(read("u1")).toEqual(bitsOf(0xf0));
    expect(read("u2")).toEqual(bitsOf(0xa5));
    // 2 values × 16 bits: at least 64 clock edges reached the chips.
    expect(edges).toBeGreaterThanOrEqual(64);
  });
});
