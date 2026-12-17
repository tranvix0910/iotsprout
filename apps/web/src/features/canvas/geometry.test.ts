import { partDef, type Part } from "@iotsprout/circuit";
import { describe, expect, it } from "vitest";
import {
  moveSegment,
  nearestSegment,
  orthogonal,
  pinPosition,
  toWorld,
  zoomAt,
  type Point,
} from "./geometry";

const led = (rotation: Part["rotation"]): Part => ({
  id: "led1",
  type: "led",
  x: 100,
  y: 200,
  rotation,
  props: {},
});

describe("geometry", () => {
  it("places pins at the part offset plus the measured pin position", () => {
    const def = partDef("led");
    const a = def.pins.find((p) => p.name === "A")!;
    expect(pinPosition(led(0), "A")).toEqual([100 + a.x, 200 + a.y]);
    expect(pinPosition(led(0), "nope")).toBeUndefined();
  });

  it("rotates pins about the part centre", () => {
    // LED is 40×50, centre (120, 225). Anode at (+5, +17) from centre.
    expect(pinPosition(led(90), "A")).toEqual([120 - 17, 225 + 5]);
    expect(pinPosition(led(180), "A")).toEqual([120 - 5, 225 - 17]);
    expect(pinPosition(led(270), "A")).toEqual([120 + 17, 225 - 5]);
  });

  it("bends wires at right angles", () => {
    expect(
      orthogonal([
        [0, 0],
        [10, 20],
        [10, 30],
      ]),
    ).toEqual([
      [0, 0],
      [10, 0],
      [10, 20],
      [10, 30],
    ]);
  });

  it("zooms around the cursor", () => {
    const v = { x: 0, y: 0, scale: 1 };
    const before = toWorld(v, 300, 200);
    const z = zoomAt(v, 300, 200, 2);
    expect(z.scale).toBe(2);
    expect(toWorld(z, 300, 200)).toEqual(before);
    expect(zoomAt(z, 0, 0, 100).scale).toBe(4);
  });

  describe("moving a wire segment", () => {
    // Pin at (0,0) across to (100,0), down to the pin at (100,50).
    const path: Point[] = [
      [0, 0],
      [100, 0],
      [100, 50],
    ];
    const full = (bends: Point[]) => orthogonal([path[0]!, ...bends, path.at(-1)!]);

    it("finds the segment nearest to a point", () => {
      expect(nearestSegment(path, [40, 3])).toBe(0);
      expect(nearestSegment(path, [97, 30])).toBe(1);
    });

    it("slides a vertical segment sideways and keeps both pins", () => {
      const moved = full(moveSegment(path, 1, 30));
      expect(moved[0]).toEqual([0, 0]);
      expect(moved.at(-1)).toEqual([100, 50]);
      expect(moved).toContainEqual([130, 0]);
      expect(moved).toContainEqual([130, 50]);
    });

    it("moves an end segment with a stub, so the wire still starts at its pin", () => {
      const moved = full(moveSegment(path, 0, 20));
      expect(moved[0]).toEqual([0, 0]);
      expect(moved[1]).toEqual([0, 20]);
      expect(moved.at(-1)).toEqual([100, 50]);
      // Every segment stays horizontal or vertical.
      for (let i = 0; i + 1 < moved.length; i++) {
        const [a, b] = [moved[i]!, moved[i + 1]!];
        expect(a[0] === b[0] || a[1] === b[1]).toBe(true);
      }
    });

    it("a straight wire between two pins gets a detour when dragged", () => {
      const straight: Point[] = [
        [0, 0],
        [80, 0],
      ];
      expect(orthogonal([[0, 0], ...moveSegment(straight, 0, -20), [80, 0]])).toEqual([
        [0, 0],
        [0, -20],
        [80, -20],
        [80, 0],
      ]);
    });
  });
});
