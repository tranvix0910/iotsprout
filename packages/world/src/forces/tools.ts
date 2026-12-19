import type { RigidBody } from "@dimforge/rapier3d-compat";
import type { MechPart, ToolSpec } from "@iotsprout/robot";
import { rotate, type V3 } from "../math";
import { RAPIER } from "../rapier";
import { mul } from "../sensors/physics";
import type { World, WorldPlugin } from "../world";

/**
 * Tools that leave marks (T15.17): a plotter pen, a laser dot, a CNC cutter, a 3D printer
 * nozzle. Every step the model finds the tool's tip (its part's "tip" snap point, or the first
 * sensor-kind snap) and decides whether it marks:
 *
 * | Tool   | Marks while                                                                      |
 * | ------ | -------------------------------------------------------------------------------- |
 * | pen    | a surface is within `range` of the tip, along the tip's normal (it touches)      |
 * | laser  | the beam along the tip normal hits a surface within `range`; the dot is there   |
 * | cutter | the tip is below a surface by up to `range` (a groove where the bit cuts)        |
 * | nozzle | the extruder input increases (filament flows); the mark is at the tip           |
 *
 * and only while its `input` is past `threshold` when the ToolSpec names one. The marks are
 * strokes: polylines of [x, y, z] world points with the time they were made, a new point once
 * the tip has moved half the mark's width, a new stroke whenever the tool stops marking. They
 * are drawn on the page (pen ink on the paper, engraved grooves, layers of filament) and graded
 * by `drawingMatches` with `tool`. Tools never mark their own robot.
 *
 * Known limits: marks are a record, not geometry: a groove does not remove material and
 * filament has no collider, so the next layer is laid at the nozzle wherever it is (it never
 * sags or falls) and a cutter feels no cutting force; a tool keeps at most MAX_POINTS points.
 */
export interface ToolMarks {
  /** The tool's part instance id. */
  tool: string;
  kind: NonNullable<MechPart["tool"]>["kind"];
  /** Width of the mark, m. */
  width: number;
  /** Strokes of [x, y, z, ms] points, flattened. */
  strokes: number[][];
}

/** A nozzle keeps flowing this long after the extruder's last forward step, ms. */
const FLOW_MS = 50;

/** Points one tool keeps (about 25 m of pen line at 0.4 mm spacing). */
export const MAX_POINTS = 60_000;

interface Tip {
  body: RigidBody;
  at: V3;
  normal: V3;
}

const add = (a: V3, b: V3): V3 => ({ x: a.x + b.x, y: a.y + b.y, z: a.z + b.z });
const scale = (a: V3, k: number): V3 => ({ x: a.x * k, y: a.y * k, z: a.z * k });
const v3 = (v: readonly number[]): V3 => ({ x: v[0]!, y: v[1]!, z: v[2]! });

/** The snap point a tool marks with: "tip", else the first sensor-kind snap, else its origin. */
export function tipSnap(def: MechPart) {
  return (
    def.snaps.find((s) => s.id === "tip") ??
    def.snaps.find((s) => s.kind === "sensor") ?? {
      at: [0, 0, 0] as const,
      normal: [0, -1, 0] as const,
    }
  );
}

/** World position and outward normal of a part's snap point (default: its tool tip). */
export function partPoint(
  w: World,
  part: string,
  snap?: { at: readonly number[]; normal: readonly number[] },
): Tip | undefined {
  const p = w.partPoses.get(part);
  if (!p) return undefined;
  const s = snap ?? tipSnap(p.part.def);
  const bq = p.body.rotation();
  const t = p.body.translation();
  const q = mul(bq, p.rot);
  return {
    body: p.body,
    at: add(t, rotate(bq, add(p.at, rotate(p.rot, v3(s.at))))),
    normal: rotate(q, v3(s.normal)),
  };
}

export function toolPlugin(tools: ToolSpec[]): WorldPlugin {
  const state = tools.map(() => ({
    last: undefined as V3 | undefined,
    input: NaN,
    /** Step the extruder last moved forward. */
    flowed: -Infinity,
  }));
  return {
    name: "tools",
    setup(w) {
      for (const t of tools) {
        const def = w.partPoses.get(t.part)!.part.def;
        w.marks.push({ tool: t.part, kind: def.tool!.kind, width: def.tool!.width, strokes: [] });
      }
    },
    afterStep(w) {
      // Tools mark the world, not the machine carrying them.
      const own = new Set(w.robotBodies.map((b) => b.handle));
      tools.forEach((t, i) => {
        const marks = w.marks[i]!;
        const st = state[i]!;
        const tip = partPoint(w, t.part);
        const def = w.partPoses.get(t.part)!.part.def.tool!;
        const range = t.range ?? def.range ?? 0.001;
        let point: V3 | undefined;
        const value = t.input === undefined ? NaN : w.input(t.input, NaN);
        let enabled = true;
        if (marks.kind === "nozzle") {
          // Filament flows while the extruder turns forward: steps come every few ms, so the
          // nozzle keeps flowing for FLOW_MS after the last one (melt pressure in the hot end).
          if (Number.isFinite(value) && Number.isFinite(st.input) && value > st.input)
            st.flowed = w.steps;
          enabled = w.steps - st.flowed <= FLOW_MS;
        } else if (t.input !== undefined)
          enabled =
            Number.isFinite(value) &&
            (t.on === "above" ? value > t.threshold : value < t.threshold);
        st.input = value;
        if (tip && enabled) {
          const cast = (from: V3, len: number) => {
            const hit = w.physics.castRay(
              new RAPIER.Ray(from, tip.normal),
              len,
              true,
              undefined,
              undefined,
              undefined,
              undefined,
              (c) => !c.isSensor() && !own.has(c.parent()?.handle ?? -1),
            );
            return hit ? add(from, scale(tip.normal, hit.timeOfImpact)) : undefined;
          };
          if (marks.kind === "nozzle") point = tip.at;
          else if (marks.kind === "laser") point = cast(tip.at, range);
          else if (marks.kind === "pen")
            point = cast(add(tip.at, scale(tip.normal, -range)), 2 * range);
          // The cutter: the surface lies between `range` above the tip and the tip itself.
          else if (cast(add(tip.at, scale(tip.normal, -range)), range)) point = tip.at;
        }
        if (!point) {
          st.last = undefined;
          return;
        }
        const total = marks.strokes.reduce((n, s) => n + s.length / 4, 0);
        if (total >= MAX_POINTS) return;
        if (!st.last) marks.strokes.push([]);
        else if (
          Math.hypot(point.x - st.last.x, point.y - st.last.y, point.z - st.last.z) <
          Math.max(marks.width / 2, 0.0002)
        )
          return;
        marks.strokes.at(-1)!.push(point.x, point.y, point.z, w.steps);
        st.last = point;
      });
    },
  };
}

/** Marks added since `cursor` (a count of points per stroke, updated in place), for the page. */
export function newMarks(
  w: World,
  cursor: Map<string, number[]>,
): { tool: string; kind: string; width: number; strokes: { id: number; points: number[] }[] }[] {
  const out = [];
  for (const m of w.marks) {
    const seen = cursor.get(m.tool) ?? [];
    const strokes: { id: number; points: number[] }[] = [];
    m.strokes.forEach((s, id) => {
      const from = seen[id] ?? 0;
      if (s.length > from) strokes.push({ id, points: s.slice(from) });
      seen[id] = s.length;
    });
    cursor.set(m.tool, seen);
    if (strokes.length) out.push({ tool: m.tool, kind: m.kind, width: m.width, strokes });
  }
  return out;
}
