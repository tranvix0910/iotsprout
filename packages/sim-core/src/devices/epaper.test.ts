import { describe, expect, it } from "vitest";
import { collectSerial, runFixture } from "../avr/fixture";
import { EPAPER_BUSY_MS, EPAPER_PANELS, Epaper, type EpaperSize } from "./epaper";
import { attachModel } from "./models";

/** A panel on a busy-looping board whose D/C line (D9, PB1) the test drives through PORTB. */
function bench(size: EpaperSize = "2.9") {
  const runner = runFixture("busy_loop");
  const { DDR, PORT } = runner.ports.B.portConfig;
  runner.cpu.writeData(DDR, 0x02);
  const panel = new Epaper(runner, { cs: "low", dc: "D9", busy: "D7" }, size);
  const dc = (high: boolean) => runner.cpu.writeData(PORT, high ? 0x02 : 0x00);
  const command = (c: number, ...data: number[]) => {
    dc(false);
    panel.transfer(c);
    dc(true);
    for (const d of data) panel.transfer(d);
  };
  return { runner, panel, command };
}

describe("e-paper display (SSD1680 command set)", () => {
  it("shows the firmware's picture after a full refresh, with BUSY high meanwhile", () => {
    const runner = runFixture("epaper");
    const out = collectSerial(runner);
    const instance = attachModel(runner, "epaper", {
      pins: {
        CS: "D10",
        DC: "D9",
        RST: "D8",
        BUSY: "D7",
        DIN: "D11",
        CLK: "D13",
        VCC: "high",
        GND: "low",
      },
      props: { size: "2.9" },
    })!;
    const panel = instance.device as Epaper;
    expect(instance.drives).toEqual(["D7"]);
    runner.runFor(500);
    // RAM is written and the refresh is running: the panel is still blank and BUSY is high.
    expect(panel.busy).toBe(true);
    expect(panel.refreshes).toBe(1);
    expect(out()).toBe("");
    // The 2.9" panel's full refresh takes 3 s: still busy after 2 s.
    runner.runFor(2000);
    expect(out()).toBe("");
    runner.runFor(EPAPER_PANELS["2.9"].fullMs! - 2000 + 500);
    expect(out()).toBe("Refreshed 1\r\n");
    expect(panel.width).toBe(128);
    expect(panel.height).toBe(296);
    expect(panel.white(64, 140)).toBe(false); // filled circle
    expect(panel.white(0, 0)).toBe(false); // border
    expect(panel.white(127, 295)).toBe(false);
    expect(panel.white(5, 5)).toBe(true);
    expect(panel.white(64, 200)).toBe(true);
    // The title text (size 2, from x = 10, y = 16) puts ink in its 16-pixel tall row.
    let ink = 0;
    for (let y = 16; y < 32; y++) for (let x = 10; x < 118; x++) ink += panel.white(x, y) ? 0 : 1;
    expect(ink).toBeGreaterThan(200);
    const view = instance.view!() as { pixels: Uint8Array };
    expect(view.pixels).toHaveLength(128 * 296);
    expect(view.pixels[140 * 128 + 64]).toBe(0);
  });

  it.each(Object.keys(EPAPER_PANELS) as EpaperSize[])("the %s inch panel has its size", (size) => {
    const { panel } = bench(size);
    expect([panel.width, panel.height]).toEqual([
      EPAPER_PANELS[size].width,
      EPAPER_PANELS[size].height,
    ]);
    expect(panel.rowBytes).toBe(Math.ceil(panel.width / 8));
  });

  it("writes the RAM window in the data entry mode's order and wraps inside it", () => {
    const { panel, command, runner } = bench("1.54");
    // Window x bytes 1–2, y rows 3–4; X increasing first (mode 0x03).
    command(0x11, 0x03);
    command(0x44, 1, 2);
    command(0x45, 3, 0, 4, 0);
    command(0x4e, 1);
    command(0x4f, 3, 0);
    command(0x24, 0x00, 0x0f, 0xf0, 0x00);
    const at = (x: number, y: number) => panel.bw[y * panel.rowBytes + x];
    expect([at(1, 3), at(2, 3), at(1, 4), at(2, 4)]).toEqual([0x00, 0x0f, 0xf0, 0x00]);
    expect(at(3, 3)).toBe(0xff);
    // Past the window end the counter wraps to its start.
    panel.transfer(0xaa);
    expect(at(1, 3)).toBe(0xaa);
    command(0x24, 0x00);
    // Y first, decreasing X (mode 0x06): columns fill top to bottom, right to left.
    command(0x11, 0x06);
    command(0x4e, 2);
    command(0x4f, 3, 0);
    command(0x24, 0x11, 0x22, 0x33);
    expect([at(2, 3), at(2, 4), at(1, 3)]).toEqual([0x11, 0x22, 0x33]);
    command(0x22, 0xf7);
    command(0x20);
    expect(panel.busy).toBe(true);
    expect(panel.white(8, 3)).toBe(false);
    expect(panel.white(0, 0)).toBe(true);
    runner.runFor(EPAPER_BUSY_MS.full + 1);
    expect(panel.busy).toBe(false);
  });

  it("inverts or bypasses the B/W RAM, refreshes partially, and ignores refresh-less updates", () => {
    const { panel, command, runner } = bench("2.13");
    command(0x4e, 0);
    command(0x4f, 0, 0);
    command(0x24, 0x00);
    command(0x22, 0xb1); // clock and analog only: no display bit
    command(0x20);
    expect(panel.refreshes).toBe(0);
    command(0x21, 0x08, 0x00); // inverse
    command(0x22, 0xff); // partial (display mode 2)
    command(0x20);
    expect(panel.refreshes).toBe(1);
    expect(panel.white(0, 0)).toBe(true);
    expect(panel.white(0, 1)).toBe(false);
    runner.runFor(EPAPER_BUSY_MS.partial + 1);
    expect(panel.busy).toBe(false);
    command(0x21, 0x04, 0x00); // bypass as 0: all black
    command(0x22, 0xf7);
    command(0x20);
    expect(panel.white(100, 200)).toBe(false);
  });

  it("sleeps after Deep Sleep until RST pulls low, and keeps its image", () => {
    const runner = runFixture("busy_loop");
    const { DDR, PORT } = runner.ports.B.portConfig;
    runner.cpu.writeData(DDR, 0x03); // D8 (RST) and D9 (D/C)
    runner.cpu.writeData(PORT, 0x01);
    const panel = new Epaper(runner, { cs: "low", dc: "D9", rst: "D8" }, "2.9");
    const send = (dc: boolean, byte: number) => {
      runner.cpu.writeData(PORT, 0x01 | (dc ? 0x02 : 0));
      panel.transfer(byte);
    };
    send(false, 0x24);
    send(true, 0x00);
    send(false, 0x22);
    send(true, 0xf7); // full refresh (the reset default 0xFF is display mode 2)
    send(false, 0x20);
    expect(panel.white(0, 0)).toBe(false);
    send(false, 0x10);
    send(true, 0x01);
    expect(panel.sleeping).toBe(true);
    send(false, 0x24);
    send(true, 0xff);
    expect(panel.bw[0]).toBe(0x00);
    runner.cpu.writeData(PORT, 0x00); // RST low
    expect(panel.sleeping).toBe(false);
    expect(panel.busy).toBe(true);
    expect(panel.white(0, 0)).toBe(false);
  });

  it("ignores bytes while CS is high", () => {
    const runner = runFixture("busy_loop");
    const panel = new Epaper(runner, { cs: "high", dc: "high" }, "2.9");
    expect(panel.transfer(0x00)).toBe(0xff);
    expect(panel.bw[0]).toBe(0xff);
  });

  // Waveshare product pages: 1.54" and 2.13" (V2) refresh fully in 2 s and partially in 0.3 s;
  // the 2.9" (V2) in 3 s and 0.6 s.
  it.each([
    ["1.54", 2000, 300],
    ["2.13", 2000, 300],
    ["2.9", 3000, 600],
  ] as const)(
    "the %s inch panel is busy %i ms for a full and %i ms for a partial refresh",
    (size, full, partial) => {
      const { panel, command, runner } = bench(size);
      const busyFor = (control: number) => {
        command(0x22, control);
        command(0x20);
        const start = runner.millis;
        while (panel.busy && runner.millis - start < 20_000) runner.runFor(10);
        return runner.millis - start;
      };
      const tFull = busyFor(0xf7);
      expect(tFull).toBeGreaterThanOrEqual(full);
      expect(tFull).toBeLessThan(full + 20);
      const tPartial = busyFor(0xff);
      expect(tPartial).toBeGreaterThanOrEqual(partial);
      expect(tPartial).toBeLessThan(partial + 20);
    },
  );

  it("a partial refresh (display mode 2) drives only pixels whose BW and RED RAM bits differ", () => {
    const { panel, command } = bench("1.54");
    // Full refresh of an all-white image.
    command(0x22, 0xf7);
    command(0x20);
    expect(panel.white(0, 0)).toBe(true);
    // New image (BW RAM) 0x0F in byte 0: pixels 0–3 black. Old image (RED RAM) 0x3F: the panel
    // is told pixels 0–1 were already black, so only pixels 2–3 differ and get driven.
    command(0x4e, 0);
    command(0x4f, 0, 0);
    command(0x24, 0x0f);
    command(0x4e, 0);
    command(0x4f, 0, 0);
    command(0x26, 0x3f);
    command(0x22, 0xff);
    command(0x20);
    expect([0, 1, 2, 3, 4].map((x) => panel.white(x, 0))).toEqual([true, true, false, false, true]);
    // A full refresh drives every pixel from the BW RAM, whatever the RED RAM holds.
    command(0x22, 0xf7);
    command(0x20);
    expect([0, 1, 2, 3, 4].map((x) => panel.white(x, 0))).toEqual([
      false,
      false,
      false,
      false,
      true,
    ]);
  });

  it("on a B/W/R panel Display Mode 2 still drives every pixel (no partial waveform)", () => {
    const { panel, command } = bench("2.9-bwr");
    command(0x4e, 0);
    command(0x4f, 0, 0);
    command(0x24, 0x0f); // pixels 0-3 black
    command(0x4e, 0);
    command(0x4f, 0, 0);
    command(0x26, 0x00); // no red
    command(0x22, 0xff);
    command(0x20);
    expect([0, 1, 2, 3, 4].map((x) => panel.white(x, 0))).toEqual([
      false,
      false,
      false,
      false,
      true,
    ]);
  });
});
