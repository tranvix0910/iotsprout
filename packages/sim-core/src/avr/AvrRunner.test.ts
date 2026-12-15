import { describe, expect, it } from "vitest";
import { AvrRunner } from "./AvrRunner";
import { loadHex } from "./hex";

// Hand-assembled: sbi DDRB,5 ; loop: sbi PINB,5 (toggle PB5) ; rjmp loop
const TOGGLE_PB5_HEX = [":06000000259A1D9AFECFB7", ":00000001FF"].join("\n");

describe("AvrRunner", () => {
  it("reports PB5 (Arduino pin 13) toggling", () => {
    const runner = new AvrRunner(loadHex(TOGGLE_PB5_HEX));
    const changes: boolean[] = [];
    runner.onPinChange((port, pin, high) => {
      if (port === "B" && pin === 5) changes.push(high);
    });
    runner.runFor(0.01);
    expect(changes.length).toBeGreaterThanOrEqual(3);
    expect(changes.slice(0, 3)).toEqual([true, false, true]);
  });

  it("rejects malformed HEX", () => {
    expect(() => loadHex("garbage")).toThrow(/Invalid HEX/);
  });
});
