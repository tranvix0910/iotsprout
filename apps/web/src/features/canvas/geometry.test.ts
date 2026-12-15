import { partDef, type Part } from "@iotsprout/circuit";
import { describe, expect, it } from "vitest";
import { orthogonal, pinPosition, toWorld, zoomAt } from "./geometry";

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
});
