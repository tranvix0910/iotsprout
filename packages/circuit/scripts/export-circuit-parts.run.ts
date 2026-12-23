/**
 * Writes every circuit part (type, label, group, size, pins, element) to
 * tools/blender/build/circuit-parts.json for tools/blender/circuit.py. Run with
 * `pnpm --filter @iotsprout/circuit models:export` (a vitest run so the TS sources load as is).
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "vitest";
import { PARTS } from "../src";

const OUT = join(__dirname, "../../../tools/blender/build/circuit-parts.json");

test("export circuit parts", () => {
  const parts = Object.values(PARTS).map((d) => ({
    type: d.type,
    element: d.element,
    label: d.label,
    group: d.group,
    width: d.width,
    height: d.height,
    board: !!d.board,
    pins: d.pins.map((p) => ({ name: p.name, kind: p.kind, x: p.x, y: p.y })),
    defaults: d.defaults ?? {},
  }));
  mkdirSync(dirname(OUT), { recursive: true });
  writeFileSync(OUT, JSON.stringify({ version: 1, parts }, null, 1));
});
