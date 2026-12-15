import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { AvrRunner } from "./AvrRunner";
import { loadHex } from "./hex";

// blink.hex is real arduino-cli output for test/fixtures/blink.ino (100 ms on, 100 ms off).
const hex = readFileSync(new URL("../../test/fixtures/blink.hex", import.meta.url), "utf8");

describe("Blink compiled by arduino-cli", () => {
  it("toggles D13 every 100 ms of simulated time", () => {
    const runner = new AvrRunner(loadHex(hex));
    const edges: { high: boolean; ms: number }[] = [];
    runner.onPinChange((port, pin, high) => {
      if (port === "B" && pin === 5) edges.push({ high, ms: (runner.cpu.cycles / 16e6) * 1000 });
    });

    runner.runFor(1000);

    expect(edges.length).toBeGreaterThanOrEqual(9);
    expect(edges[0].high).toBe(true);
    for (let i = 1; i < edges.length; i++) {
      expect(edges[i].high).toBe(!edges[i - 1].high);
      expect(edges[i].ms - edges[i - 1].ms).toBeGreaterThan(99);
      expect(edges[i].ms - edges[i - 1].ms).toBeLessThan(102);
    }
  });
});
