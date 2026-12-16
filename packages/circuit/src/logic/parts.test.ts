import { describe, expect, it } from "vitest";
import { BREADBOARD_FULL, PITCH } from "../breadboard";
import { drawPart } from "./drawings";
import { ICS, type IcName } from "./ics";
import { LOGIC_PARTS, logicPart } from "./parts";

/** Checks that every opened tag is closed in order. Enough to catch a broken template. */
function balanced(svg: string): boolean {
  const stack: string[] = [];
  for (const [, close, name, self] of svg.matchAll(/<(\/?)([a-zA-Z]+)[^>]*?(\/?)>/g)) {
    if (self) continue;
    if (!close) stack.push(name!);
    else if (stack.pop() !== name) return false;
  }
  return stack.length === 0;
}

describe("logic part definitions", () => {
  it("covers every gate size, flip-flop, chip, both breadboards and the junction", () => {
    const types = LOGIC_PARTS.map((p) => p.type).sort();
    expect(types).toEqual(
      [
        "logic-not",
        "logic-xor",
        "logic-xnor",
        ...["and", "or", "nand", "nor"].flatMap((k) => [2, 3, 4].map((n) => `logic-${k}-${n}`)),
        "logic-d-flipflop",
        "logic-t-flipflop",
        "logic-jk-flipflop",
        ...Object.keys(ICS).map((n) => n.toLowerCase()),
        "breadboard-full",
        "breadboard-mini",
        "wire-junction",
      ].sort(),
    );
  });

  it("gives every part unique pins inside its bounds", () => {
    for (const def of LOGIC_PARTS) {
      expect(new Set(def.pins.map((p) => p.name)).size, def.type).toBe(def.pins.length);
      for (const p of def.pins) {
        expect(p.x, `${def.type}:${p.name}`).toBeGreaterThanOrEqual(0);
        expect(p.x).toBeLessThanOrEqual(def.width);
        expect(p.y).toBeGreaterThanOrEqual(0);
        expect(p.y).toBeLessThanOrEqual(def.height);
      }
    }
  });

  it("puts chip pins on the breadboard pitch, two rows 0.3 inch apart, pin 1 bottom left", () => {
    for (const [name, ic] of Object.entries(ICS) as [IcName, (typeof ICS)[IcName]][]) {
      const def = logicPart(name.toLowerCase())!;
      expect(def.pins.map((p) => p.name)).toEqual(ic.pins);
      const n = ic.pins.length;
      def.pins.forEach((p, i) => {
        expect(p.x % PITCH).toBe(0);
        // Top view, notch on the left: 1..n/2 along the bottom, then back along the top.
        const bottom = i < n / 2;
        expect(p.y).toBe(bottom ? 3 * PITCH : 0);
        expect(p.x).toBe(bottom ? (i + 1) * PITCH : (n - i) * PITCH);
      });
    }
  });

  it("marks chip power pins as power and ground", () => {
    const hc00 = logicPart("74hc00")!;
    expect(hc00.pins.find((p) => p.name === "VCC")!.kind).toBe("power");
    expect(hc00.pins.find((p) => p.name === "GND")!.kind).toBe("ground");
  });

  it("uses the breadboard holes as the breadboard's pins", () => {
    const def = logicPart("breadboard-full")!;
    expect(def.pins.length).toBe(830);
    expect(def.pins[0]).toMatchObject({ name: BREADBOARD_FULL.holes[0]!.name });
  });
});

describe("drawings", () => {
  for (const def of LOGIC_PARTS)
    it(`${def.type} draws a well-formed SVG of its own size`, () => {
      const svg = drawPart(def.type);
      expect(svg.startsWith("<svg")).toBe(true);
      expect(svg).toContain(`viewBox="0 0 ${def.width} ${def.height}"`);
      expect(svg).toContain(`width="${def.width}"`);
      expect(svg).toContain(`height="${def.height}"`);
      expect(balanced(svg)).toBe(true);
    });

  it("labels each chip with its part number", () => {
    expect(drawPart("74hc595")).toContain(">74HC595<");
  });

  it("throws for a type it does not know", () => {
    expect(() => drawPart("nope")).toThrow();
  });
});
