import { describe, expect, it, vi } from "vitest";
import { collectPicoSerial, runPicoFixture } from "../rp2040/fixture";
import { type EpdHost, attachPicoSpi, picoEpdHost } from "./epaper";
import { Uc8179 } from "./uc8179";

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
  const send = (epd: Uc8179, cmd: number, ...data: number[]) => {
    levels.DC = false;
    epd.transfer(cmd);
    levels.DC = true;
    for (const d of data) epd.transfer(d);
  };
  return { host, levels, send };
}

/** First eight sources of gate line `g` as b/w letters. */
const row = (epd: Uc8179, g = 0) =>
  Array.from({ length: 8 }, (_, s) => epd.colorAt(s, g)[0]).join("");

describe("UC8179 controller (Waveshare 7.5in V2 specification)", () => {
  it("needs PON, holds BUSY_N LOW for 4 s, and decodes NEW data with DDX", () => {
    const { host, levels, send } = fakeHost();
    const epd = new Uc8179(host, { cs: "CS", dc: "DC", busy: "BUSY" });
    expect(levels.BUSY).toBe(true); // BUSY_N idle HIGH
    send(epd, 0x00, 0x1f); // KW mode, UD = 1 (G0 first), SHL = 1
    send(epd, 0x13, 0x0f); // NEW, DDX = 01 (default): 0 = black
    send(epd, 0x12); // no PON: nothing changes
    host.advance(4000);
    expect(epd.refreshes).toBe(0);
    send(epd, 0x04);
    host.advance(20);
    send(epd, 0x12);
    expect(levels.BUSY).toBe(false);
    host.advance(3999);
    expect(levels.BUSY).toBe(false);
    host.advance(1);
    expect(levels.BUSY).toBe(true);
    expect(row(epd)).toBe("bbbbwwww");
    send(epd, 0x50, 0x30); // DDX = 00: 1 = black
    send(epd, 0x12);
    host.advance(4000);
    expect(row(epd)).toBe("wwwwbbbb");
  });

  it("partial window: data fills the window, and only changed pixels are driven", () => {
    const { host, send } = fakeHost();
    const epd = new Uc8179(host, { cs: "CS", dc: "DC" });
    send(epd, 0x00, 0x1f);
    send(epd, 0x04);
    host.advance(20);
    send(epd, 0x13, ...Array<number>(48000).fill(0xff)); // all white
    send(epd, 0x12);
    host.advance(4000);
    // Window: sources 8–15 (bank 1), lines 2–3.
    send(epd, 0x90, 0, 8, 0, 15, 0, 2, 0, 3, 1);
    send(epd, 0x91);
    send(epd, 0x10, 0xff, 0x0f); // OLD: line 2 white, line 3 says 0x0f (wrong for 4 pixels)
    send(epd, 0x13, 0x00, 0x00); // NEW: both lines black
    send(epd, 0x12);
    host.advance(399);
    expect(epd.refreshes).toBe(1);
    host.advance(1);
    expect(epd.refreshes).toBe(2);
    const bank = (g: number) =>
      Array.from({ length: 8 }, (_, s) => epd.colorAt(8 + s, g)[0]).join("");
    expect(bank(2)).toBe("bbbbbbbb");
    // Line 3: old bits 0 for sources 8–11 match the new 0, so they keep white.
    expect(bank(3)).toBe("wwwwbbbb");
    expect(row(epd, 2)).toBe("wwwwwwww"); // outside the window: untouched
    expect(epd.changed).toBe(12);
    send(epd, 0x92);
    expect(epd.partialMode).toBe(false);
  });

  it("N2OCP copies NEW to OLD after a refresh; deep sleep ignores the bus", () => {
    const { host, send } = fakeHost();
    const epd = new Uc8179(host, { cs: "CS", dc: "DC" });
    send(epd, 0x00, 0x1f);
    send(epd, 0x50, 0x39); // N2OCP on, DDX 01
    send(epd, 0x04);
    host.advance(20);
    send(epd, 0x13, 0x5a);
    send(epd, 0x12);
    host.advance(4000);
    expect(epd.oldRam[0]).toBe(0x5a);
    send(epd, 0x07, 0xa5);
    send(epd, 0x13, 0x00);
    expect(epd.newRam[0]).toBe(0x5a);
    expect(epd.sleeping).toBe(true);
  });
});

describe("7.5in B/W panel with Adafruit EPD on the Pico", () => {
  it("draws a rectangle and the corner pixel", () => {
    const runner = runPicoFixture("epd_750_bw");
    const out = collectPicoSerial(runner);
    const epd = new Uc8179(
      picoEpdHost(runner),
      { cs: "GP17", dc: "GP20", rst: "GP21", busy: "GP22" },
      0.01,
    );
    attachPicoSpi(runner, epd.transfer);
    for (let i = 0; i < 200 && !out().includes("done"); i++) runner.runFor(50);
    expect(out()).toMatch(/done \d+/);
    expect(Number(/done (\d+)/.exec(out())![1])).toBeGreaterThanOrEqual(40); // 4 s scaled
    let black = 0;
    let box = [800, 480, -1, -1];
    for (let y = 0; y < 480; y++)
      for (let x = 0; x < 800; x++)
        if (epd.pixel(x, y) === "black" && (x !== 799 || y !== 479)) {
          black++;
          box = [
            Math.min(box[0]!, x),
            Math.min(box[1]!, y),
            Math.max(box[2]!, x),
            Math.max(box[3]!, y),
          ];
        }
    expect(box).toEqual([10, 20, 39, 34]);
    expect(black).toBe(30 * 15);
    expect(epd.pixel(799, 479)).toBe("black");
  });
});
