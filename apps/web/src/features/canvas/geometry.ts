import { partDef, type Part, type Project, type Wire } from "@iotsprout/circuit";

export type Point = [number, number];

/** Grid spacing in canvas pixels. Parts snap to it. */
export const GRID = 10;

export const snap = (v: number) => Math.round(v / GRID) * GRID;

/** Where a pin sits on the canvas, after the part's rotation about its centre. */
export function pinPosition(part: Part, pin: string): Point | undefined {
  const def = partDef(part.type);
  const p = def.pins.find((x) => x.name === pin);
  if (!p) return undefined;
  const dx = p.x - def.width / 2;
  const dy = p.y - def.height / 2;
  const rad = (part.rotation * Math.PI) / 180;
  const cos = Math.round(Math.cos(rad));
  const sin = Math.round(Math.sin(rad));
  return [
    part.x + def.width / 2 + dx * cos - dy * sin,
    part.y + def.height / 2 + dx * sin + dy * cos,
  ];
}

/**
 * Corner points of a wire: from pin, through each bend point, to the other pin. Between two
 * points that are not in line the wire goes across first, then down, so it bends at a corner.
 */
export function wirePath(project: Project, wire: Wire): Point[] | undefined {
  const at = (ref: Wire["from"]) => {
    const part = project.parts.find((p) => p.id === ref.part);
    return part && pinPosition(part, ref.pin);
  };
  const from = at(wire.from);
  const to = at(wire.to);
  if (!from || !to) return undefined;
  return orthogonal([from, ...wire.points, to]);
}

export function orthogonal(points: Point[]): Point[] {
  const out: Point[] = [];
  for (const [i, p] of points.entries()) {
    const prev = out.at(-1);
    if (prev && i > 0 && prev[0] !== p[0] && prev[1] !== p[1]) out.push([p[0], prev[1]]);
    out.push(p);
  }
  return out;
}

export const toSvgPath = (points: Point[]) =>
  points.map(([x, y], i) => `${i ? "L" : "M"}${x} ${y}`).join(" ");

export interface Viewport {
  x: number;
  y: number;
  scale: number;
}

export const MIN_SCALE = 0.25;
export const MAX_SCALE = 4;

/** Zoom by `factor` keeping the canvas point under (sx, sy) on screen fixed. */
export function zoomAt(v: Viewport, sx: number, sy: number, factor: number): Viewport {
  const scale = Math.min(MAX_SCALE, Math.max(MIN_SCALE, v.scale * factor));
  const k = scale / v.scale;
  return { scale, x: sx - (sx - v.x) * k, y: sy - (sy - v.y) * k };
}

export const toWorld = (v: Viewport, sx: number, sy: number): Point => [
  (sx - v.x) / v.scale,
  (sy - v.y) / v.scale,
];
