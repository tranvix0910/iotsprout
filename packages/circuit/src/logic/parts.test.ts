import { describe, expect, it } from "vitest";
import { BREADBOARD_FULL, PITCH, pluggedLegs } from "../breadboard";
import { drawPart } from "./drawings";
import { ICS, type IcName } from "./ics";
import { LOGIC_PARTS, logicPart, type LogicPartDef } from "./parts";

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

type Rotation = 0 | 90 | 180 | 270;
const ROTATIONS: Rotation[] = [0, 90, 180, 270];

/** Canvas position of a point on a part: rotation about its centre, as the canvas pinPosition(). */
function rotate(
  def: LogicPartDef,
  x: number,
  y: number,
  rotation: Rotation,
  px: number,
  py: number,
) {
  const dx = px - def.width / 2;
  const dy = py - def.height / 2;
  const rad = (rotation * Math.PI) / 180;
  const cos = Math.round(Math.cos(rad));
  const sin = Math.round(Math.sin(rad));
  return [x + def.width / 2 + dx * cos - dy * sin, y + def.height / 2 + dx * sin + dy * cos] as [
    number,
    number,
  ];
}

function pinAt(def: LogicPartDef, x: number, y: number, rotation: Rotation, name: string) {
  const p = def.pins.find((q) => q.name === name)!;
  return rotate(def, x, y, rotation, p.x, p.y);
}

describe("pins stay on the 10 px grid at every rotation", () => {
  for (const def of LOGIC_PARTS)
    it(def.type, () => {
      for (const r of ROTATIONS)
        for (const p of def.pins) {
          const [x, y] = pinAt(def, 100, 200, r, p.name);
          expect(
            [Math.abs(x % PITCH), Math.abs(y % PITCH)],
            `${def.type}:${p.name} at ${r}°`,
          ).toEqual([0, 0]);
        }
    });

  it("a 14-pin and a 16-pin chip snap onto a breadboard turned the same way, at 0/90/180/270", () => {
    const bb = BREADBOARD_FULL;
    const bbDef = { width: bb.width, height: bb.height } as LogicPartDef;
    for (const type of ["74hc00", "74hc595"])
      for (const r of ROTATIONS) {
        const def = logicPart(type)!;
        const n = def.pins.length;
        // Pin 1 into f10, so the chip straddles the channel with its top row in row e.
        const f10 = bb.holes.find((h) => h.name === "f10")!;
        const target = rotate(bbDef, 0, 0, r, f10.x, f10.y);
        const origin = pinAt(def, 0, 0, r, def.pins[0]!.name);
        const x = target[0] - origin[0];
        const y = target[1] - origin[1];
        expect([Math.abs(x % PITCH), Math.abs(y % PITCH)], `${type} at ${r}°`).toEqual([0, 0]);
        const legs = def.pins.map((p) => ({ key: p.name, at: pinAt(def, x, y, r, p.name) }));
        const holes = pluggedLegs(bb, { x: 0, y: 0, rotation: r }, legs);
        expect(holes.size, `${type} at ${r}°`).toBe(n);
        expect(holes.get(def.pins[0]!.name)).toBe("f10");
        expect(holes.get(def.pins[n - 1]!.name)).toBe("e10");
        expect(holes.get(def.pins[n / 2 - 1]!.name)).toBe(`f${10 + n / 2 - 1}`);
      }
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
