import { describe, expect, it } from "vitest";
import { MODULES } from "./parts/catalog";

describe("modules drawn by IoTSprout", () => {
  it.each(MODULES)("$type has an iotsprout drawing of its own size", (def) => {
    expect(def.element).toBe(`iotsprout-${def.type}`);
    const markup = def.draw!();
    expect(markup).toMatch(new RegExp(`^<svg [^>]*width="${def.width}" height="${def.height}"`));
    // Every pin has a pad and its printed name in the drawing.
    for (const p of def.pins) expect(markup).toContain(`>${p.name}<`);
    // Live values the drawing reacts to are all declared, with their idle values.
    const keys = [...markup.matchAll(/data-(?:show|hide|rotate|text)="([^"]+)"/g)].map((m) => m[1]);
    for (const key of keys) expect(Object.keys(def.live ?? {})).toContain(key);
    // A part with a model or behaviors does something when run.
    expect(def.model !== undefined || def.behaviors.length > 0).toBe(true);
  });

  it("puts pins on the 10 px grid so they plug into breadboard holes", () => {
    for (const def of MODULES)
      for (const p of def.pins) {
        expect(p.x % 10, `${def.type}:${p.name}`).toBe(0);
        expect(p.y % 10, `${def.type}:${p.name}`).toBe(0);
      }
  });

  it("gives display modules a canvas the size of their panel", () => {
    const sizes: Record<string, [number, number]> = {
      "epaper-154": [200, 200],
      "epaper-213": [122, 250],
      "epaper-290": [128, 296],
      "ssd1306-i2c": [128, 64],
    };
    for (const [type, [w, h]] of Object.entries(sizes)) {
      const def = MODULES.find((d) => d.type === type)!;
      expect(def.draw!()).toContain(`data-screen="" width="${w}" height="${h}"`);
    }
  });
});
