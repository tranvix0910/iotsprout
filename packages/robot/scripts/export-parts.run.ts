/**
 * Writes the mechanical part catalog (packages/robot) as JSON for the Blender model generator
 * (tools/blender/generate.py). Each part keeps its primitives in the part frame exactly as the
 * renderer and the physics use them, plus what the generator needs to pick materials and
 * details: the category, the wheel kind, and whether a primitive collides.
 *
 * Run through `pnpm models:export`: vitest loads the TypeScript catalog. It is not a test, so
 * the file is named *.run.ts, which the package's normal test run does not pick up.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { MECH_PARTS, primitiveRotation, type Primitive } from "../src";
import { it } from "vitest";

export const OUT = join(__dirname, "../../../tools/blender/build/parts.json");

function exportPrimitive(p: Primitive) {
  const base = {
    shape: p.shape,
    at: p.at,
    // Blender and the generator use the same quaternion as packages/robot (x, y, z, w).
    rot: primitiveRotation(p),
    color: p.color,
    collide: p.collide,
  };
  switch (p.shape) {
    case "box":
      return { ...base, size: p.size };
    case "cylinder":
    case "cone":
    case "capsule":
      return { ...base, radius: p.radius, height: p.height };
    case "sphere":
      return { ...base, radius: p.radius };
    case "torus":
      return { ...base, radius: p.radius, tube: p.tube };
    case "extrude":
      return { ...base, points: p.points, height: p.height };
  }
}

export function catalogJson() {
  return {
    version: 1,
    parts: Object.values(MECH_PARTS).map((p) => ({
      id: p.id,
      name: p.name,
      category: p.category,
      size: p.size,
      wheel: p.wheel ? { kind: p.wheel.kind, radius: p.wheel.radius, width: p.wheel.width } : null,
      prop: p.prop ? true : false,
      primitives: p.geometry.map(exportPrimitive),
    })),
  };
}

it("exports the part catalog for Blender", () => {
  mkdirSync(dirname(OUT), { recursive: true });
  writeFileSync(OUT, JSON.stringify(catalogJson(), null, 1) + "\n");
});
