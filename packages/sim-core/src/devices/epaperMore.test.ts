import { describe, expect, it, vi } from "vitest";
import { collectSerial, runFixture } from "../avr/fixture";
import { EPAPER_CODE, Epaper } from "./epaper";
import { Acep565, EPAPER_UC_BUSY_MS, Uc8179 } from "./epaperUc";
import { attachModel } from "./models";

vi.setConfig({ testTimeout: 60_000 });

const WIRING = {
  CS: "D10",
  DC: "D9",
  RST: "D8",
  BUSY: "D7",
  DIN: "D11",
  CLK: "D13",
  VCC: "high",
  GND: "low",
};

/** Run a fixture with an e-paper model of `size` until the serial output contains `text`. */
function run(fixture: string, size: string, text: string, maxMs = 20_000) {
  const runner = runFixture(fixture);
  const out = collectSerial(runner);
  const instance = attachModel(runner, "epaper", { pins: WIRING, props: { size } })!;
  for (let t = 0; t < maxMs && !out().includes(text); t += 50) runner.runFor(50);
  return { runner, out, instance, panel: instance.device as Epaper | Uc8179 | Acep565 };
}

const count = (panel: { panel: Uint8Array }, code: number) =>
  panel.panel.reduce((n, v) => n + (v === code ? 1 : 0), 0);

/** A board running busy_loop with D/C on D9 (PB1), driven through PORTB. */
function bench<T extends { transfer(b: number): number }>(
  make: (r: ReturnType<typeof runFixture>) => T,
) {
  const runner = runFixture("busy_loop");
  const { DDR, PORT } = runner.ports.B.portConfig;
  runner.cpu.writeData(DDR, 0x02);
  const panel = make(runner);
  const command = (c: number, ...data: number[]) => {
    runner.cpu.writeData(PORT, 0x00);
    panel.transfer(c);
    runner.cpu.writeData(PORT, 0x02);
    for (const d of data) panel.transfer(d);
  };
  return { runner, panel, command };
}

describe("SSD16xx B/W/R and 4.2 inch panels", () => {
  it.each([
    ["epaper_213_bwr", "2.13-bwr", 122, 250],
    ["epaper_290_bwr", "2.9-bwr", 128, 296],
  ] as const)("%s shows black and red ink from the two RAMs", (fixture, size, w, h) => {
    const { panel, out } = run(fixture, size, "Refreshing");
    const epd = panel as Epaper;
    expect([epd.width, epd.height]).toEqual([w, h]);
    expect(epd.busy).toBe(true);
    // Sketch: border, circle r = min(W, H)/4 at the centre, red 20x20 square at (W/2 − 10, 20).
    expect(epd.panel[0]).toBe(EPAPER_CODE.black);
    expect(epd.panel[w / 2]).toBe(EPAPER_CODE.black); // top border
    expect(epd.panel[(h - 1) * w + w / 2]).toBe(EPAPER_CODE.black); // bottom border
    expect(epd.panel[(h / 2) * w + w / 2]).toBe(EPAPER_CODE.black);
    expect(epd.panel[30 * w + w / 2]).toBe(EPAPER_CODE.red);
    expect(epd.panel[30 * w + w / 2 - 11]).toBe(EPAPER_CODE.white);
    expect(count(epd, EPAPER_CODE.red)).toBe(400);
    expect(out()).not.toContain("Refreshed");
  });

  it("B/W/R panels take their published full refresh time, and red follows update control 1", () => {
    const { runner, panel, command } = bench(
      (r) => new Epaper(r, { cs: "low", dc: "D9" }, "2.9-bwr"),
    );
    command(0x24, 0x00); // first 8 pixels black
    command(0x4e, 0);
    command(0x26, 0xf0); // first 4 red
    command(0x22, 0xff); // Display Mode 2 is still a full refresh on a tricolour panel
    command(0x20);
    const row = () => Array.from(panel.panel.slice(0, 8)).join("");
    expect(row()).toBe("22220000");
    runner.runFor(14_000 - 5);
    expect(panel.busy).toBe(true);
    runner.runFor(10);
    expect(panel.busy).toBe(false);
    command(0x21, 0x40, 0x00); // red RAM bypassed as 0
    command(0x22, 0xf7);
    command(0x20);
    expect(row()).toBe("00000000");
  });

  it("the 4.2 inch panel is 400x300 B/W and refreshes in 5 s", () => {
    const { panel, runner, out } = run("epaper_420", "4.2", "Refreshing");
    const epd = panel as Epaper;
    expect([epd.width, epd.height, epd.hasRed]).toEqual([400, 300, false]);
    expect(epd.white(200, 150)).toBe(false); // circle r = 75
    expect(epd.white(200, 150 - 74)).toBe(false);
    expect(epd.white(200, 150 - 77)).toBe(true);
    expect(epd.white(399, 299)).toBe(false); // border
    expect(epd.white(200, 0)).toBe(false);
    expect(count(epd, EPAPER_CODE.red)).toBe(0);
    const start = runner.millis;
    while (!out().includes("Refreshed") && runner.millis - start < 6000) runner.runFor(20);
    expect(runner.millis - start).toBeGreaterThan(5000 - 40);
    expect(runner.millis - start).toBeLessThan(5000 + 60);
  });

  it("a B/W panel's full refresh is measured on BUSY, and is much shorter than a B/W/R one", () => {
    // The B/W times themselves belong to the B/W model (Waveshare publishes 2 s for the
    // 1.54in and 3 s for the 2.9in); this checks that BUSY really stays HIGH for a B/W-class
    // refresh and drops afterwards, and that adding red does not leak into B/W panels.
    const busyMs = (size: "2.9" | "2.9-bwr") => {
      const { runner, panel, command } = bench((r) => new Epaper(r, { cs: "low", dc: "D9" }, size));
      command(0x22, 0xf7);
      command(0x20);
      const start = runner.millis;
      while (panel.busy && runner.millis - start < 20_000) runner.runFor(10);
      return runner.millis - start;
    };
    const bw = busyMs("2.9");
    expect(bw).toBeGreaterThanOrEqual(1500);
    expect(bw).toBeLessThanOrEqual(3500);
    expect(busyMs("2.9-bwr")).toBeGreaterThan(4 * bw);
  });
});

describe("UC8179 7.5 inch panel (Waveshare 7.5in V2 specification)", () => {
  it("full refresh, then a partial window refresh that drives only changed pixels", () => {
    const { panel, out, runner } = run("epaper_750", "7.5", "Refreshing");
    const epd = panel as Uc8179;
    expect([epd.width, epd.height]).toEqual([800, 480]);
    expect(epd.busy).toBe(true);
    expect(epd.white(400, 240)).toBe(false); // circle r = 120
    expect(epd.white(400, 240 - 125)).toBe(true);
    expect(epd.white(0, 0)).toBe(false);
    expect(epd.white(100, 100)).toBe(true);
    for (let t = 0; t < 8000 && !out().includes("Partial"); t += 50) runner.runFor(50);
    expect(out()).toContain("Partial");
    // 64x64 square filled black; the border's 64 + 63 pixels there were black already.
    expect(epd.white(63, 63)).toBe(false);
    expect(epd.white(64, 63)).toBe(true);
    expect(epd.changed).toBe(64 * 64 - 127);
    expect(epd.refreshes).toBe(2);
  });

  it("KWR mode decodes K/W and red data with each DDX setting", () => {
    // Waveshare 7.5in V2 specification, CDI (R50h) DDX table for KWR mode, data {Red, K/W}:
    //   DDX 00: 00 W, 01 K, 1x R    DDX 01: 00 K, 01 W, 1x R
    //   DDX 10: 0x R, 10 W, 11 K    DDX 11: 0x R, 10 K, 11 W
    // The 7.5in glass has no red ink, so LUTR shows as black here.
    const table: Record<number, string> = { 0: "wkrr", 1: "kwrr", 2: "rrwk", 3: "rrkw" };
    for (const ddx of [0, 1, 2, 3]) {
      const { runner, panel, command } = bench((r) => new Uc8179(r, { cs: "low", dc: "D9" }));
      command(0x00, 0x0f); // KW/R = 0: KWR mode, UD = 1
      command(0x50, 0x30 | ddx);
      command(0x04);
      runner.runFor(EPAPER_UC_BUSY_MS.power + 1);
      // Pixels 0–3 get {Red, K/W} = 00, 01, 10, 11: K/W bits 0101, red bits 0011.
      command(0x10, 0x50); // DTM1: K/W
      command(0x13, 0x30); // DTM2: red
      command(0x12);
      const shown = table[ddx]!.replace(/r/g, "k");
      const row = Array.from(panel.panel.slice(0, 4), (v) => (v === EPAPER_CODE.black ? "k" : "w"));
      expect(row.join(""), `DDX ${ddx}`).toBe(shown);
    }
  });

  it("ignores data and refreshes for a partial window that is reversed or off the panel", () => {
    // PTL: HRED must be greater than HRST and VRED greater than VRST (specification R90h).
    const windows = [
      [0, 64, 0, 8, 0, 0, 0, 7], // HRST 64 > HRED 8
      [0, 0, 0, 7, 0, 20, 0, 10], // VRST 20 > VRED 10
      [3, 0x20, 3, 0x27, 0, 0, 0, 7], // HRST 800: off the panel
      [0, 0, 0, 7, 1, 0xe0, 1, 0xe8], // VRST 480: off the panel
    ];
    for (const w of windows) {
      const { runner, panel, command } = bench((r) => new Uc8179(r, { cs: "low", dc: "D9" }));
      command(0x00, 0x1f);
      command(0x04);
      runner.runFor(EPAPER_UC_BUSY_MS.power + 1);
      command(0x90, ...w, 1);
      command(0x91);
      command(0x13, ...Array<number>(28).fill(0x55)); // RAM starts as 0x00
      expect(
        panel.newRam.every((b) => b === 0),
        `PTL ${w.join(",")}`,
      ).toBe(true);
      command(0x12);
      expect(panel.changed, `PTL ${w.join(",")}`).toBe(0);
    }
  });

  it("clamps a partial window that runs past the panel edge", () => {
    const { runner, panel, command } = bench((r) => new Uc8179(r, { cs: "low", dc: "D9" }));
    command(0x00, 0x1f);
    command(0x04);
    runner.runFor(EPAPER_UC_BUSY_MS.power + 1);
    // x 792–1023 → 792–799 (one byte), y 478–600 → 478–479.
    command(0x90, 3, 0x18, 3, 0xff, 1, 0xde, 2, 0x58, 1);
    command(0x91);
    command(0x13, 0x55, 0x55, 0xaa);
    expect(panel.newRam[478 * 100 + 99]).toBe(0x55);
    expect(panel.newRam[479 * 100 + 99]).toBe(0x55);
    expect(panel.newRam.reduce((n, b) => n + (b ? 1 : 0), 0)).toBe(2); // 0xAA is past the end
  });

  it("holds BUSY_N LOW for 4 s (full) and 0.4 s (partial), and needs power on", () => {
    const { runner, panel, command } = bench(
      (r) => new Uc8179(r, { cs: "low", dc: "D9", busy: "D7" }),
    );
    const busyPin = () => ((runner.cpu.data[runner.ports.D.portConfig.PIN] ?? 0) & 0x80) !== 0;
    expect(busyPin()).toBe(true);
    command(0x00, 0x1f);
    command(0x13, 0x0f);
    command(0x12); // not powered: no change
    runner.runFor(EPAPER_UC_BUSY_MS.full750 + 1);
    expect(panel.refreshes).toBe(0);
    command(0x04);
    runner.runFor(EPAPER_UC_BUSY_MS.power + 1);
    command(0x13, 0x0f);
    command(0x12);
    expect(busyPin()).toBe(false);
    expect(Array.from(panel.panel.slice(0, 8)).join("")).toBe("00001111");
    runner.runFor(4000 - 5);
    expect(panel.busy).toBe(true);
    runner.runFor(10);
    expect(busyPin()).toBe(true);
    command(0x91);
    command(0x12);
    runner.runFor(400 - 5);
    expect(panel.busy).toBe(true);
    runner.runFor(10);
    expect(panel.busy).toBe(false);
    command(0x07, 0xa5);
    expect(panel.sleeping).toBe(true);
  });
});

describe("ACeP 5.65 inch seven-colour panel (Waveshare 5.65in (F) specification)", () => {
  it("shows the seven colour bars the sketch streams", () => {
    const { panel } = run("epaper_565", "5.65", "Refreshing");
    const epd = panel as Acep565;
    expect([epd.width, epd.height]).toEqual([600, 448]);
    expect(epd.busy).toBe(true);
    const { black, white, green, blue, red, yellow, orange } = EPAPER_CODE;
    // Bar c covers x 20 + 80c … 99 + 80c, y 100 … 347, colour code c.
    const bars = [black, white, green, blue, red, yellow, orange];
    bars.forEach((code, c) => {
      expect(epd.panel[100 * 600 + 20 + 80 * c]).toBe(code);
      expect(epd.panel[347 * 600 + 99 + 80 * c]).toBe(code);
      if (code !== white) expect(count(epd, code)).toBe(80 * 248);
    });
    expect(epd.panel[99 * 600 + 20]).toBe(white);
    expect(count(epd, white)).toBe(600 * 448 - 6 * 80 * 248);
  });

  // Expected colours: Waveshare 5.65inch e-Paper (F) Specification, section 6-1-8 (R10H DTM1),
  // KPixel[2:0] table, column "DDX=0": 000 Blue, 001 Green, 010 White, 011 Black, 100 Clean,
  // 101 Orange, 110 Yellow, 111 Red. "Clean" leaves white paper.
  it("decodes with DDX = 0 and refreshes in 35 s", () => {
    const { runner, panel, command } = bench((r) => new Acep565(r, { cs: "low", dc: "D9" }));
    command(0x50, 0x27);
    command(0x10, 0x01, 0x23, 0x45, 0x67);
    command(0x04);
    runner.runFor(EPAPER_UC_BUSY_MS.power + 1);
    command(0x12);
    const { black, white, green, blue, red, yellow, orange } = EPAPER_CODE;
    expect(Array.from(panel.panel.slice(0, 8))).toEqual([
      blue,
      green,
      white,
      black,
      white,
      orange,
      yellow,
      red,
    ]);
    runner.runFor(35_000 - 5);
    expect(panel.busy).toBe(true);
    runner.runFor(10);
    expect(panel.busy).toBe(false);
  });
});
