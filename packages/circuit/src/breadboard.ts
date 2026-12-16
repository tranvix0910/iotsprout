/**
 * Solderless breadboards. Each hole is a pin; holes joined by one metal clip form a strip. A
 * terminal column has two 5-hole strips (rows a–e and f–j) split by the centre channel; each
 * power rail is one strip along the board.
 */

/** Hole spacing in canvas pixels. One pitch is 0.1 inch, drawn at the canvas grid size. */
export const PITCH = 10;
/** A leg plugs into a hole when it is at most this far from the centre on each axis. */
export const LEG_CATCH = PITCH / 4;

export interface Hole {
  name: string;
  x: number;
  y: number;
}

export interface BreadboardDef {
  type: string;
  width: number;
  height: number;
  holes: Hole[];
  /** Holes connected inside the board. Every hole is in exactly one strip. */
  strips: string[][];
}

const TOP = "abcde";
const BOTTOM = "fghij";

function build(type: string, columns: number, rails: boolean): BreadboardDef {
  const holes: Hole[] = [];
  const strips: string[][] = [];
  // Rows: two rails on top, a–e, a 3-pitch channel (e to f), f–j, two rails at the bottom.
  const y0 = rails ? 4 * PITCH : PITCH;
  const rowY = (r: number) => y0 + r * PITCH + (r >= 5 ? 2 * PITCH : 0);
  for (let c = 1; c <= columns; c++) {
    for (const [offset, rows] of [
      [0, TOP],
      [5, BOTTOM],
    ] as const) {
      const strip: string[] = [];
      [...rows].forEach((r, i) => {
        holes.push({ name: `${r}${c}`, x: PITCH + c * PITCH, y: rowY(offset + i) });
        strip.push(`${r}${c}`);
      });
      strips.push(strip);
    }
  }
  const lastY = rowY(9);
  if (rails) {
    // 50 holes per rail in 10 groups of 5, one pitch gap between groups. Each rail runs unbroken.
    const railX = (i: number) => 3 * PITCH + Math.floor(i / 5) * 6 * PITCH + (i % 5) * PITCH;
    const railRows: [string, number][] = [
      ["tn", PITCH],
      ["tp", 2 * PITCH],
      ["bp", lastY + 2 * PITCH],
      ["bn", lastY + 3 * PITCH],
    ];
    for (const [rail, y] of railRows) {
      const strip: string[] = [];
      for (let i = 0; i < 50; i++) {
        holes.push({ name: `${rail}${i + 1}`, x: railX(i), y });
        strip.push(`${rail}${i + 1}`);
      }
      strips.push(strip);
    }
  }
  const height = (rails ? lastY + 3 * PITCH : lastY) + PITCH;
  return { type, width: (columns + 2) * PITCH, height, holes, strips };
}

/** 830 tie points: 63 columns and four 50-hole power rails (+ and − on each side). */
export const BREADBOARD_FULL = build("breadboard-full", 63, true);
/** 170 tie points: 17 columns, no power rails. */
export const BREADBOARD_MINI = build("breadboard-mini", 17, false);

/** The strip a hole belongs to, i.e. every hole it is connected to (itself included). */
export function stripOf(def: BreadboardDef, hole: string): string[] | undefined {
  return def.strips.find((s) => s.includes(hole));
}

type Rotation = 0 | 90 | 180 | 270;
type Point = [number, number];

/**
 * The hole a canvas point falls in, for a breadboard placed at (x, y) and turned `rotation`
 * degrees about its centre (the canvas convention), or undefined between holes.
 */
export function holeAt(
  def: BreadboardDef,
  board: { x: number; y: number; rotation: Rotation },
  [px, py]: Point,
): string | undefined {
  const cx = board.x + def.width / 2;
  const cy = board.y + def.height / 2;
  const rad = (board.rotation * Math.PI) / 180;
  const cos = Math.round(Math.cos(rad));
  const sin = Math.round(Math.sin(rad));
  // Undo the rotation: local = R(-θ)·(p − centre) + half size.
  const dx = px - cx;
  const dy = py - cy;
  const lx = dx * cos + dy * sin + def.width / 2;
  const ly = -dx * sin + dy * cos + def.height / 2;
  // Holes sit on the pitch grid, so only the nearest grid point can be in reach.
  const gx = Math.round(lx / PITCH) * PITCH;
  const gy = Math.round(ly / PITCH) * PITCH;
  if (Math.abs(lx - gx) > LEG_CATCH || Math.abs(ly - gy) > LEG_CATCH) return undefined;
  return holeIndex(def).get(`${gx},${gy}`);
}

const indexCache = new WeakMap<BreadboardDef, Map<string, string>>();
function holeIndex(def: BreadboardDef): Map<string, string> {
  let m = indexCache.get(def);
  if (!m) {
    m = new Map(def.holes.map((h) => [`${h.x},${h.y}`, h.name]));
    indexCache.set(def, m);
  }
  return m;
}

/** Which hole each part leg is plugged into. Legs that miss every hole are left out. */
export function pluggedLegs(
  def: BreadboardDef,
  board: { x: number; y: number; rotation: Rotation },
  legs: { key: string; at: Point }[],
): Map<string, string> {
  const out = new Map<string, string>();
  for (const leg of legs) {
    const hole = holeAt(def, board, leg.at);
    if (hole) out.set(leg.key, hole);
  }
  return out;
}
