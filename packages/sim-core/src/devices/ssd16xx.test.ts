import { describe, expect, it, vi } from "vitest";
import { collectPicoSerial, runPicoFixture } from "../rp2040/fixture";
import { type EpdHost, attachPicoSpi, picoEpdHost } from "./epaper";
import { SSD16XX_PANELS, Ssd16xx, type Ssd16xxPanelId } from "./ssd16xx";

vi.setConfig({ testTimeout: 60_000 });

/** A host with a manual clock, for register-level tests. CS, DC and BUSY are plain flags. */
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
  const send = (epd: Ssd16xx, cmd: number, ...data: number[]) => {
    levels.DC = false;
    epd.transfer(cmd);
    levels.DC = true;
    for (const d of data) epd.transfer(d);
  };
  return { host, levels, send };
}

describe("SSD16xx controller (SSD1680 command table)", () => {
  it("writes RAM through the address counter in each data entry mode", () => {
    const { host, send } = fakeHost();
    const epd = new Ssd16xx(host, { cs: "CS", dc: "DC", busy: "BUSY" }, "epd-290-bw");
    // X increment, Y increment, X first (POR 0x03), window X 0..1, Y 0..1.
    send(epd, 0x44, 0, 1);
    send(epd, 0x45, 0, 0, 1, 0);
    send(epd, 0x4e, 0);
    send(epd, 0x4f, 0, 0);
    send(epd, 0x24, 0x11, 0x22, 0x33, 0x44, 0x55);
    // 22 bytes per gate line (176 sources). The fifth byte wraps to the window start.
    expect([...epd.bwRam.slice(0, 2), ...epd.bwRam.slice(22, 24)]).toEqual([
      0x55, 0x22, 0x33, 0x44,
    ]);
    // AM = 1 (Y first), X decrement, Y decrement, from (1, 1) in the same window.
    send(epd, 0x11, 0x04);
    send(epd, 0x45, 1, 0, 0, 0);
    send(epd, 0x44, 1, 0);
    send(epd, 0x4e, 1);
    send(epd, 0x4f, 1, 0);
    send(epd, 0x24, 0xa1, 0xa2, 0xa3);
    expect(epd.bwRam[22 + 1]).toBe(0xa1);
    expect(epd.bwRam[1]).toBe(0xa2);
    expect(epd.bwRam[22]).toBe(0xa3);
  });

  it("holds BUSY HIGH for the panel's refresh time, then shows the RAM", () => {
    const { host, levels, send } = fakeHost();
    const epd = new Ssd16xx(host, { cs: "CS", dc: "DC", busy: "BUSY" }, "epd-290-bw");
    expect(levels.BUSY).toBe(false);
    send(epd, 0x4e, 1); // the 2.9" BN glass starts at RAM byte 1 (xOffset)
    send(epd, 0x4f, 0, 0);
    send(epd, 0x24, 0x7f); // source 0 of gate 0 black, the rest of the byte white
    send(epd, 0x22, 0xf7);
    send(epd, 0x20);
    expect(levels.BUSY).toBe(true);
    host.advance(2999);
    expect(levels.BUSY).toBe(true);
    expect(epd.colorAt(0, 0)).toBe("white");
    host.advance(1);
    expect(levels.BUSY).toBe(false);
    expect(epd.colorAt(0, 0)).toBe("black");
    expect(epd.colorAt(1, 0)).toBe("white");
    expect(epd.refreshes).toBe(1);
  });

  it("partial refresh (Display Mode 2) drives only pixels whose new and old bits differ", () => {
    const { host, send } = fakeHost();
    const epd = new Ssd16xx(host, { cs: "CS", dc: "DC" }, "epd-154-bw");
    // Full refresh with gate 0 = 11110000: sources 0–3 white, 4–7 black.
    send(epd, 0x24, 0xf0);
    send(epd, 0x22, 0xf7);
    send(epd, 0x20);
    host.advance(2000);
    // New image 00001111. Old image (RED RAM) says 11110000 for sources 0–5 only correctly:
    // old bits 6–7 are written as 1, so the model sees "no change" there.
    send(epd, 0x4e, 0);
    send(epd, 0x4f, 0, 0);
    send(epd, 0x24, 0x0f);
    send(epd, 0x4e, 0);
    send(epd, 0x4f, 0, 0);
    send(epd, 0x26, 0xf3);
    send(epd, 0x22, 0xff);
    send(epd, 0x20);
    host.advance(399);
    expect(epd.refreshes).toBe(1);
    host.advance(1);
    expect(epd.refreshes).toBe(2);
    const row = Array.from({ length: 8 }, (_, s) => epd.colorAt(s, 0)[0]);
    // Sources 0–5 flipped; 6–7 kept their stale black.
    expect(row.join("")).toBe("bbbbwwbb");
    expect(epd.changed).toBe(6);
  });

  it("inverts or bypasses RAM with Display Update Control 1, and shows red on B/W/R panels", () => {
    const { host, send } = fakeHost();
    const epd = new Ssd16xx(host, { cs: "CS", dc: "DC" }, "epd-290-bwr");
    send(epd, 0x24, 0x0f); // sources 0–3 black, 4–7 white
    send(epd, 0x4e, 0);
    send(epd, 0x26, 0xc0); // sources 0–1 red
    send(epd, 0x22, 0xf7);
    send(epd, 0x20);
    host.advance(14000);
    expect(Array.from({ length: 8 }, (_, s) => epd.colorAt(s, 0)[0]).join("")).toBe("rrbbwwww");
    send(epd, 0x21, 0x48); // red bypassed as 0, B/W inverted
    send(epd, 0x20);
    host.advance(14000);
    expect(Array.from({ length: 8 }, (_, s) => epd.colorAt(s, 0)[0]).join("")).toBe("wwwwbbbb");
  });

  it("ignores the bus in deep sleep until a hardware reset, and SW reset keeps RAM", () => {
    const { host, levels, send } = fakeHost();
    let rstListener: ((pin: string, high: boolean) => void) | undefined;
    host.onPin = (fn) => (rstListener = fn);
    const epd = new Ssd16xx(host, { cs: "CS", dc: "DC", busy: "BUSY", rst: "RST" }, "epd-154-bw");
    send(epd, 0x24, 0x00);
    send(epd, 0x12); // SW reset: BUSY briefly, RAM unaffected
    expect(levels.BUSY).toBe(true);
    host.advance(10);
    expect(levels.BUSY).toBe(false);
    expect(epd.bwRam[0]).toBe(0x00);
    send(epd, 0x10, 0x01);
    expect(levels.BUSY).toBe(true);
    host.advance(10_000);
    expect(levels.BUSY).toBe(true);
    send(epd, 0x24, 0x55);
    expect(epd.bwRam[1]).toBe(0xff);
    rstListener!("RST", false);
    expect(levels.BUSY).toBe(false);
    expect(epd.sleeping).toBe(false);
  });

  it("ignores bytes while CS is HIGH", () => {
    const { host, levels, send } = fakeHost();
    const epd = new Ssd16xx(host, { cs: "CS", dc: "DC" }, "epd-154-bw");
    levels.CS = true;
    send(epd, 0x24, 0x00);
    expect(epd.bwRam[0]).toBe(0xff);
  });
});

describe("SSD16xx panels with Adafruit EPD on the Pico", () => {
  const cases: [string, Ssd16xxPanelId][] = [
    ["epd_154_bw", "epd-154-bw"],
    ["epd_213_bw", "epd-213-bw"],
    ["epd_213_bwr", "epd-213-bwr"],
    ["epd_290_bw", "epd-290-bw"],
    ["epd_290_bwr", "epd-290-bwr"],
    ["epd_420_bw", "epd-420-bw"],
  ];
  it.each(cases)("%s draws a rectangle, the corner pixel and red", (fixture, id) => {
    const runner = runPicoFixture(fixture);
    const out = collectPicoSerial(runner);
    // Busy times scaled by 1/100 so the run stays short; the timing itself is tested above.
    const epd = new Ssd16xx(
      picoEpdHost(runner),
      { cs: "GP17", dc: "GP20", rst: "GP21", busy: "GP22" },
      id,
      0.01,
    );
    attachPicoSpi(runner, epd.transfer);
    for (let i = 0; i < 200 && !out().includes("done"); i++) runner.runFor(50);
    expect(out()).toMatch(/done \d+/);
    // The sketch measured display() with millis(): at least the scaled refresh time.
    expect(Number(/done (\d+)/.exec(out())![1])).toBeGreaterThanOrEqual(
      SSD16XX_PANELS[id].fullMs * 0.01,
    );
    // Upright size, as Adafruit EPD reports width() x height().
    const [w, h] = epd.size;
    const count = { black: 0, red: 0 };
    let box = [w, h, -1, -1];
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const c = epd.pixel(x, y);
        if (c === "black" && (x !== w - 1 || y !== h - 1)) {
          count.black++;
          box = [
            Math.min(box[0]!, x),
            Math.min(box[1]!, y),
            Math.max(box[2]!, x),
            Math.max(box[3]!, y),
          ];
        } else if (c === "red") count.red++;
      }
    // fillRect(10, 20, 30, 15): x 10–39, y 20–34.
    expect(box).toEqual([10, 20, 39, 34]);
    expect(count.black).toBe(30 * 15);
    expect(epd.pixel(w - 1, h - 1)).toBe("black");
    const tricolor = epd.panel.color === "bwr";
    expect(count.red).toBe(tricolor ? 64 : 0);
    if (tricolor) expect(epd.pixel(60, 40)).toBe("red");
  });
});
