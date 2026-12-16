import { describe, expect, it, vi } from "vitest";
import { collectPicoSerial, runPicoFixture } from "../rp2040/fixture";
import { Acep565 } from "./acep565";
import { type EpdHost, attachPicoSpi, picoEpdHost } from "./epaper";

vi.setConfig({ testTimeout: 60_000 });

function fakeHost() {
  const levels: Record<string, boolean> = { CS: false, DC: true };
  const timers: { at: number; fn: () => void }[] = [];
  const host: EpdHost & { now: number; advance(ms: number): void } = {
    now: 0,
    get millis() {
      return this.now;
    },
    level: (pin) => levels[pin],
    drive: (pin, high) => (levels[pin] = high),
    after(ms, fn) {
      timers.push({ at: this.now + ms, fn });
    },
    onPin: () => {},
    advance(ms) {
      this.now += ms;
      for (const t of timers.splice(0).sort((a, b) => a.at - b.at))
        if (t.at <= this.now) t.fn();
        else timers.push(t);
    },
  };
  const send = (epd: Acep565, cmd: number, ...data: number[]) => {
    levels.DC = false;
    epd.transfer(cmd);
    levels.DC = true;
    for (const d of data) epd.transfer(d);
  };
  return { host, levels, send };
}

describe("5.65in ACeP controller (Waveshare 5.65in e-Paper (F) specification)", () => {
  it("decodes the 3-bit pixel codes with DDX, two pixels per byte, high nibble first", () => {
    const { host, levels, send } = fakeHost();
    const epd = new Acep565(host, { cs: "CS", dc: "DC", busy: "BUSY" });
    send(epd, 0x04);
    host.advance(20);
    send(epd, 0x10, 0x01, 0x23, 0x45, 0x67);
    send(epd, 0x12);
    expect(levels.BUSY).toBe(false);
    host.advance(34_999);
    expect(levels.BUSY).toBe(false);
    host.advance(1);
    expect(levels.BUSY).toBe(true);
    const first8 = () => Array.from({ length: 8 }, (_, x) => epd.pixel(x, 0));
    // DDX = 1 (default) column of the table; code 7 is "clean", shown as white.
    expect(first8()).toEqual([
      "black",
      "white",
      "green",
      "blue",
      "red",
      "yellow",
      "orange",
      "white",
    ]);
    send(epd, 0x50, 0x27); // DDX = 0
    send(epd, 0x12);
    host.advance(35_000);
    expect(first8()).toEqual([
      "blue",
      "green",
      "white",
      "black",
      "white",
      "orange",
      "yellow",
      "red",
    ]);
  });

  it("the pixel after the end of a 600-pixel line starts the next line", () => {
    const { host, send } = fakeHost();
    const epd = new Acep565(host, { cs: "CS", dc: "DC" });
    send(epd, 0x04);
    host.advance(20);
    send(epd, 0x10, ...Array<number>(300).fill(0x11), 0x40);
    send(epd, 0x12);
    host.advance(35_000);
    expect(epd.pixel(599, 0)).toBe("white");
    expect(epd.pixel(0, 1)).toBe("red");
    expect(epd.pixel(1, 1)).toBe("black");
  });
});

describe("5.65in ACeP panel with Adafruit EPD on the Pico", () => {
  it("draws a bar of each of the seven colours", () => {
    const runner = runPicoFixture("epd_565_acep");
    const out = collectPicoSerial(runner);
    const epd = new Acep565(
      picoEpdHost(runner),
      { cs: "GP17", dc: "GP20", rst: "GP21", busy: "GP22" },
      0.01,
    );
    attachPicoSpi(runner, epd.transfer);
    for (let i = 0; i < 200 && !out().includes("done"); i++) runner.runFor(50);
    expect(out()).toMatch(/done \d+/);
    expect(Number(/done (\d+)/.exec(out())![1])).toBeGreaterThanOrEqual(350); // 35 s scaled
    // fillRect(10 + 30·c, 20, 20, 10, c) for ACEP_COLOR_BLACK (0) … ACEP_COLOR_ORANGE (6).
    const colors = ["black", "white", "green", "blue", "red", "yellow", "orange"];
    const counts: Record<string, number> = {};
    for (let y = 0; y < 448; y++)
      for (let x = 0; x < 600; x++) {
        const c = epd.pixel(x, y);
        counts[c] = (counts[c] ?? 0) + 1;
      }
    colors.forEach((c, i) => {
      expect(epd.pixel(10 + 30 * i, 20)).toBe(c);
      expect(epd.pixel(29 + 30 * i, 29)).toBe(c);
      if (c !== "white") expect(counts[c]).toBe(200);
    });
    expect(epd.pixel(9, 20)).toBe("white");
    expect(counts.white).toBe(600 * 448 - 6 * 200);
  });
});
