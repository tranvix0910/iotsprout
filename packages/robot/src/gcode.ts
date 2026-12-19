/*
 * A small G-code interpreter (T15.17) for the plotter, CNC and printer lessons: the same
 * subset the starter sketches run on the Uno, written here as plain functions so the lessons'
 * maths is tested and the page can preview a program before it runs. It follows the RS-274
 * subset common to hobby machines (Kramer, Proctor and Messina, "The NIST RS274NGC
 * Interpreter, Version 3", NISTIR 6556), with GRBL's conventions for words it leaves open.
 *
 * Supported: G0 rapid and G1 linear moves (X Y Z E F), G2/G3 arcs in the XY plane by centre
 * offset (I J), G4 dwell (P milliseconds), G20/G21 inches or millimetres, G28 home, G90/G91
 * absolute or relative, G92 set position, M3/M5 spindle or laser on and off, M104/M109 hot-end
 * temperature (recorded only), M2/M30 end of program. Comments in parentheses or after ';'.
 *
 * Known limits: no G17–G19 plane selection (arcs are XY only), no tool length or cutter radius
 * compensation, no canned cycles, no acceleration planning (each move runs at its feed rate),
 * arcs are split into chords no longer than `arcSegment` mm.
 */

export interface MachineState {
  x: number;
  y: number;
  z: number;
  e: number;
  /** Feed rate, mm/min. */
  feed: number;
  absolute: boolean;
  /** Spindle or laser on (M3), off (M5). */
  tool: boolean;
  /** Hot-end target, °C (M104/M109). */
  hotend: number;
}

/** One straight move the machine makes, in mm, at `feed` mm/min (rapid moves use `rapid`). */
export interface Move {
  from: { x: number; y: number; z: number; e: number };
  to: { x: number; y: number; z: number; e: number };
  feed: number;
  rapid: boolean;
  /** Spindle or laser on during the move. */
  tool: boolean;
  /** The source line, from 1. */
  line: number;
}

export interface GcodeOptions {
  /** Rapid (G0) speed, mm/min. */
  rapid?: number;
  /** Longest chord an arc is split into, mm. */
  arcSegment?: number;
  /** Where G28 sends the machine. */
  home?: { x: number; y: number; z: number };
}

export interface GcodeProgram {
  moves: Move[];
  /** Dwells (G4) by the index of the move they follow. */
  dwells: { after: number; ms: number }[];
  errors: { line: number; message: string }[];
  end: MachineState;
}

const WORD = /([A-Z])\s*([-+]?(?:\d+\.?\d*|\.\d+))/g;

/** Strips comments and splits a line into its letter words ("G1 X10" → {G: [1], X: [10]}). */
export function words(line: string): Map<string, number[]> {
  const clean = line
    .replace(/\([^)]*\)/g, " ")
    .replace(/;.*$/, "")
    .toUpperCase();
  const out = new Map<string, number[]>();
  for (const m of clean.matchAll(WORD)) {
    const list = out.get(m[1]!) ?? [];
    list.push(Number(m[2]));
    out.set(m[1]!, list);
  }
  return out;
}

/** Runs a G-code program and returns the straight moves it makes, in millimetres. */
export function interpret(source: string, options: GcodeOptions = {}): GcodeProgram {
  const rapid = options.rapid ?? 3000;
  const seg = options.arcSegment ?? 0.5;
  const home = options.home ?? { x: 0, y: 0, z: 0 };
  const s: MachineState = {
    x: 0,
    y: 0,
    z: 0,
    e: 0,
    feed: 600,
    absolute: true,
    tool: false,
    hotend: 0,
  };
  let unit = 1;
  const moves: Move[] = [];
  const dwells: GcodeProgram["dwells"] = [];
  const errors: GcodeProgram["errors"] = [];
  let motion: number | undefined;
  const lines = source.split(/\r?\n/);
  for (let n = 0; n < lines.length; n++) {
    const w = words(lines[n]!);
    if (!w.size) continue;
    const line = n + 1;
    const one = (k: string) => {
      const v = w.get(k);
      return v === undefined ? undefined : v[0]! * (k === "F" || "XYZEIJ".includes(k) ? unit : 1);
    };
    const pos = () => ({ x: s.x, y: s.y, z: s.z, e: s.e });
    const target = () => {
      const t = pos();
      for (const k of ["x", "y", "z", "e"] as const) {
        const v = one(k.toUpperCase());
        if (v !== undefined) t[k] = s.absolute ? v : t[k] + v;
      }
      return t;
    };
    const f = one("F");
    if (f !== undefined) {
      if (f <= 0) errors.push({ line, message: "F must be positive" });
      else s.feed = f;
    }
    let moved = false;
    for (const g of w.get("G") ?? []) {
      if (g === 20) unit = 25.4;
      else if (g === 21) unit = 1;
      else if (g === 90) s.absolute = true;
      else if (g === 91) s.absolute = false;
      else if (g === 92) {
        for (const k of ["x", "y", "z", "e"] as const) {
          const v = one(k.toUpperCase());
          if (v !== undefined) s[k] = v;
        }
        moved = true;
      } else if (g === 28) {
        const from = pos();
        Object.assign(s, home);
        moves.push({ from, to: pos(), feed: rapid, rapid: true, tool: s.tool, line });
        moved = true;
      } else if (g === 4) {
        const p = one("P") ?? 0;
        dwells.push({ after: moves.length - 1, ms: p });
        moved = true;
      } else if (g === 0 || g === 1 || g === 2 || g === 3) motion = g;
      else {
        errors.push({ line, message: `G${g} is not supported` });
        moved = true; // skip the line's axis words too
      }
    }
    for (const m of w.get("M") ?? []) {
      if (m === 3 || m === 4) s.tool = true;
      else if (m === 5) s.tool = false;
      else if (m === 104 || m === 109) s.hotend = one("S") ?? s.hotend;
      else if (m === 2 || m === 30) return { moves, dwells, errors, end: s };
      else if (m !== 82 && m !== 84 && m !== 106 && m !== 107)
        errors.push({ line, message: `M${m} is not supported` });
    }
    const hasAxis = ["X", "Y", "Z", "E"].some((k) => w.has(k));
    if (moved || !hasAxis || motion === undefined) {
      if (hasAxis && motion === undefined && !moved)
        errors.push({ line, message: "A move needs G0, G1, G2 or G3 first" });
      continue;
    }
    const from = pos();
    const to = target();
    if (motion === 0 || motion === 1) {
      moves.push({
        from,
        to,
        feed: motion === 0 ? rapid : s.feed,
        rapid: motion === 0,
        tool: s.tool,
        line,
      });
    } else {
      // Arc about the centre (x + I, y + J): clockwise for G2, counter-clockwise for G3.
      const cx = from.x + (one("I") ?? 0),
        cy = from.y + (one("J") ?? 0);
      const r0 = Math.hypot(from.x - cx, from.y - cy);
      const r1 = Math.hypot(to.x - cx, to.y - cy);
      if (r0 < 1e-9 || Math.abs(r0 - r1) > 0.01 * Math.max(1, r0)) {
        errors.push({ line, message: "Arc end is not on the arc's circle" });
        continue;
      }
      const a0 = Math.atan2(from.y - cy, from.x - cx);
      let sweep = Math.atan2(to.y - cy, to.x - cx) - a0;
      if (motion === 2 && sweep >= 0) sweep -= 2 * Math.PI;
      if (motion === 3 && sweep <= 0) sweep += 2 * Math.PI;
      const count = Math.max(1, Math.ceil((Math.abs(sweep) * r0) / seg));
      let prev = from;
      for (let i = 1; i <= count; i++) {
        const k = i / count;
        const a = a0 + sweep * k;
        const p =
          i === count
            ? to
            : {
                x: cx + r0 * Math.cos(a),
                y: cy + r0 * Math.sin(a),
                z: from.z + (to.z - from.z) * k,
                e: from.e + (to.e - from.e) * k,
              };
        moves.push({ from: prev, to: p, feed: s.feed, rapid: false, tool: s.tool, line });
        prev = p;
      }
    }
    Object.assign(s, to);
  }
  return { moves, dwells, errors, end: s };
}

/** Time a program takes at its feed rates, s (no acceleration). */
export function programSeconds(p: GcodeProgram): number {
  let t = 0;
  for (const m of p.moves) {
    const d = Math.hypot(m.to.x - m.from.x, m.to.y - m.from.y, m.to.z - m.from.z);
    t += (d / m.feed) * 60;
  }
  return t + p.dwells.reduce((a, d) => a + d.ms / 1000, 0);
}

/**
 * Steps of a Bresenham line from (0, 0) to (dx, dy) in whole steps (Bresenham, "Algorithm for
 * computer control of a digital plotter", IBM Systems Journal 4(1), 1965): the order the
 * plotter sketch pulses its two motors in, so both axes arrive together.
 */
export function bresenham(dx: number, dy: number): [number, number][] {
  const out: [number, number][] = [];
  const sx = Math.sign(dx),
    sy = Math.sign(dy);
  const ax = Math.abs(dx),
    ay = Math.abs(dy);
  let x = 0,
    y = 0;
  if (ax >= ay) {
    let err = ax / 2;
    for (let i = 0; i < ax; i++) {
      x += sx;
      err -= ay;
      if (err < 0) {
        y += sy;
        err += ax;
      }
      out.push([x, y]);
    }
  } else {
    let err = ay / 2;
    for (let i = 0; i < ay; i++) {
      y += sy;
      err -= ax;
      if (err < 0) {
        x += sx;
        err += ay;
      }
      out.push([x, y]);
    }
  }
  return out;
}
