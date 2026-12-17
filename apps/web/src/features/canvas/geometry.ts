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

/** The segment of an orthogonal path nearest to `p`, as the index of its first corner. */
export function nearestSegment(path: Point[], p: Point): number {
  let best = 0;
  let bestD = Infinity;
  for (let i = 0; i + 1 < path.length; i++) {
    const [a, b] = [path[i]!, path[i + 1]!];
    const x = Math.min(Math.max(p[0], Math.min(a[0], b[0])), Math.max(a[0], b[0]));
    const y = Math.min(Math.max(p[1], Math.min(a[1], b[1])), Math.max(a[1], b[1]));
    const d = Math.hypot(p[0] - x, p[1] - y);
    if (d < bestD) [best, bestD] = [i, d];
  }
  return best;
}

/**
 * Bend points after sliding segment `i` of `path` (from wirePath) by `delta`, sideways only: a
 * horizontal segment moves up or down, a vertical one left or right. The ends stay on their
 * pins; a moved end segment gets a short stub from the pin so the wire still reaches it.
 */
export function moveSegment(path: Point[], i: number, delta: number): Point[] {
  const [a, b] = [path[i]!, path[i + 1]!];
  const horizontal = a[1] === b[1];
  const shift = (q: Point): Point => (horizontal ? [q[0], q[1] + delta] : [q[0] + delta, q[1]]);
  const out = path.map((q, k) => (k === i || k === i + 1 ? shift(q) : q));
  // Keep the pins fixed: re-insert the original end and let orthogonal() add the corner.
  if (i === 0) out.unshift(path[0]!);
  if (i + 1 === path.length - 1) out.push(path.at(-1)!);
  return orthogonal(out).slice(1, -1);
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
