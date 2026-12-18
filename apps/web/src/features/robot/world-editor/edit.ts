import {
  SANDBOXES,
  lineTrack,
  maze,
  worldSpec,
  type WorldSpec,
  type WorldSpecInput,
} from "@iotsprout/world/spec";

/*
 * The World Editor's edits (T15.9) as pure functions on a WorldSpec. Each returns a spec that
 * passes worldSpec, or throws with a message the editor shows. Points are [x, z] on the floor.
 */

type P2 = [number, number];
const parse = (w: unknown): WorldSpec => worldSpec.parse(w);

export type Tool =
  | "line"
  | "wall"
  | "obstacle"
  | "movable"
  | "goal"
  | "ramp"
  | "gate"
  | "light"
  | "sign"
  | "water"
  | "spawn";

/** What a tool puts in the world, from the points the learner clicked (one for most tools). */
export function place(w: WorldSpec, tool: Tool, points: P2[]): WorldSpec {
  const [p, q] = points;
  if (!p) throw new Error("Click on the floor first");
  const id = (prefix: string, taken: string[]) => {
    for (let i = 1; ; i++) if (!taken.includes(`${prefix}${i}`)) return `${prefix}${i}`;
  };
  switch (tool) {
    case "line":
      if (points.length < 2) throw new Error("A line needs at least two points");
      return parse({
        ...w,
        floor: { ...w.floor, lines: [...w.floor.lines, { points, smooth: true, width: 0.019 }] },
      });
    case "wall":
      if (!q) throw new Error("A wall needs two points");
      return parse({ ...w, walls: [...w.walls, { from: p, to: q, height: 0.1, thickness: 0.02 }] });
    case "obstacle":
      return parse({
        ...w,
        obstacles: [
          ...w.obstacles,
          {
            shape: "box",
            size: [0.15, 0.15, 0.15],
            position: [p[0], 0.075, p[1]],
            color: "#b45309",
          },
        ],
      });
    case "movable":
      return parse({
        ...w,
        movables: [
          ...w.movables,
          {
            id: id(
              "cube",
              w.movables.map((m) => m.id ?? ""),
            ),
            shape: "box",
            size: [0.05, 0.05, 0.05],
            position: [p[0], 0.025, p[1]],
            mass: 0.05,
            color: "#2563eb",
          },
        ],
      });
    case "goal":
      return parse({
        ...w,
        goals: [
          ...w.goals,
          {
            id: id(
              "goal",
              w.goals.map((g) => g.id),
            ),
            center: p,
            radius: 0.15,
          },
        ],
      });
    case "ramp":
      return parse({
        ...w,
        ramps: [...w.ramps, { position: p, length: 0.5, width: 0.3, height: 0.05 }],
      });
    case "gate":
      return parse({
        ...w,
        gates: [
          ...w.gates,
          {
            id: id(
              "gate",
              w.gates.map((g) => g.id),
            ),
            center: p,
          },
        ],
      });
    case "light":
      return parse({
        ...w,
        signals: [
          ...w.signals,
          {
            id: id(
              "light",
              w.signals.map((s) => s.id),
            ),
            kind: "light",
            position: p,
            script: [
              { ms: 5000, color: "#dc2626" },
              { ms: 4000, color: "#16a34a" },
              { ms: 1000, color: "#facc15" },
            ],
          },
        ],
      });
    case "sign":
      return parse({
        ...w,
        signals: [
          ...w.signals,
          {
            id: id(
              "sign",
              w.signals.map((s) => s.id),
            ),
            kind: "sign",
            position: p,
            script: [{ ms: 1000, color: "#dc2626", label: "STOP" }],
          },
        ],
      });
    case "water": {
      const [a, b] = q ? [p, q] : [[p[0] - 0.5, p[1] - 0.5] as P2, [p[0] + 0.5, p[1] + 0.5] as P2];
      return parse({ ...w, water: { level: 0.05, current: [0, 0], area: [a, b] } });
    }
    case "spawn":
      return parse({ ...w, spawn: { ...w.spawn, position: p } });
  }
}

/** How many points a tool needs before it places something (lines: any, ended by Finish). */
export const pointsNeeded = (tool: Tool) => (tool === "wall" ? 2 : tool === "line" ? Infinity : 1);

export type Selected =
  | {
      kind: "walls" | "obstacles" | "movables" | "goals" | "ramps" | "gates" | "signals";
      index: number;
    }
  | { kind: "lines"; index: number };

/** Removes one item. */
export function remove(w: WorldSpec, s: Selected): WorldSpec {
  if (s.kind === "lines")
    return parse({
      ...w,
      floor: { ...w.floor, lines: w.floor.lines.filter((_, i) => i !== s.index) },
    });
  return parse({ ...w, [s.kind]: (w[s.kind] as unknown[]).filter((_, i) => i !== s.index) });
}

/** Moves one item so its anchor (centre, first point) is at `to`. */
export function move(w: WorldSpec, s: Selected, to: P2): WorldSpec {
  const shift = (pts: P2[], from: P2) =>
    pts.map(([x, z]) => [x + to[0] - from[0], z + to[1] - from[1]] as P2);
  switch (s.kind) {
    case "lines": {
      const l = w.floor.lines[s.index]!;
      const lines = w.floor.lines.map((x, i) =>
        i === s.index ? { ...l, points: shift(l.points, l.points[0]!) } : x,
      );
      return parse({ ...w, floor: { ...w.floor, lines } });
    }
    case "walls": {
      const x = w.walls[s.index]!;
      const [from, too] = shift([x.from, x.to], x.from);
      return parse({
        ...w,
        walls: w.walls.map((v, i) => (i === s.index ? { ...x, from, to: too } : v)),
      });
    }
    case "obstacles":
    case "movables": {
      const list = w[s.kind];
      return parse({
        ...w,
        [s.kind]: list.map((v, i) =>
          i === s.index ? { ...v, position: [to[0], v.position[1], to[1]] } : v,
        ),
      });
    }
    case "goals":
    case "gates":
      return parse({
        ...w,
        [s.kind]: w[s.kind].map((v, i) => (i === s.index ? { ...v, center: to } : v)),
      });
    case "ramps":
    case "signals":
      return parse({
        ...w,
        [s.kind]: w[s.kind].map((v, i) => (i === s.index ? { ...v, position: to } : v)),
      });
  }
}

/** Changes the floor: flat, or a heightfield of gentle hills (cosine bumps, `hill` m high). */
export function setTerrain(w: WorldSpec, kind: "flat" | "hills", hill = 0.05): WorldSpec {
  const [sx, sz] = w.floor.size;
  if (kind === "flat")
    return parse({ ...w, floor: { kind: "flat", size: [sx, sz], lines: w.floor.lines } });
  const rows = 33,
    cols = 33;
  const heights: number[] = [];
  for (let r = 0; r < rows; r++)
    for (let c = 0; c < cols; c++) {
      const x = (r / (rows - 1) - 0.5) * sx,
        z = (c / (cols - 1) - 0.5) * sz;
      // Hills of about 1 m across, flat around the spawn point so the robot starts level.
      const d = Math.hypot(x - w.spawn.position[0], z - w.spawn.position[1]);
      const bump = 0.5 * (1 - Math.cos(Math.PI * x)) * 0.5 * (1 - Math.cos(Math.PI * z));
      heights.push(Math.round(hill * bump * Math.min(1, d / 0.4) * 1e4) / 1e4);
    }
  return parse({
    ...w,
    floor: { kind: "heightfield", size: [sx, sz], rows, cols, heights, lines: w.floor.lines },
  });
}

/** Steady wind (m/s along x and z) with gusts; undefined speed removes it. */
export function setWind(
  w: WorldSpec,
  wind: { x: number; z: number; gust: number } | undefined,
): WorldSpec {
  return parse({ ...w, wind: wind && { velocity: [wind.x, 0, wind.z], gust: wind.gust } });
}

/** A traffic light's or sign's script, from a text like "red 5, green 4, yellow 1". */
export function parseScript(text: string): { ms: number; color: string; label: string }[] {
  const COLORS: Record<string, string> = {
    red: "#dc2626",
    green: "#16a34a",
    yellow: "#facc15",
    blue: "#2563eb",
    white: "#f5f5f5",
    off: "#262626",
  };
  const phases = text
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean)
    .map((part) => {
      const m = /^(\w+)\s+(\d+(?:\.\d+)?)(?:\s+"?([^"]{0,12})"?)?$/.exec(part);
      if (!m || !COLORS[m[1]!.toLowerCase()])
        throw new Error(`"${part}": write a colour and seconds, e.g. "red 5"`);
      return {
        color: COLORS[m[1]!.toLowerCase()]!,
        ms: Math.round(Number(m[2]) * 1000),
        label: m[3] ?? "",
      };
    });
  if (!phases.length) throw new Error('Give at least one phase, e.g. "red 5, green 4"');
  return phases;
}

export function setScript(w: WorldSpec, index: number, text: string): WorldSpec {
  const script = parseScript(text);
  return parse({ ...w, signals: w.signals.map((s, i) => (i === index ? { ...s, script } : s)) });
}

/** The sample sandboxes the world picker offers, plus an empty floor. */
export const SAMPLE_WORLDS: { id: string; title: string; make: () => WorldSpecInput }[] = [
  {
    id: "empty",
    title: "Empty floor",
    make: () => ({ version: 1, name: "Empty floor", floor: { kind: "flat", size: [4, 4] } }),
  },
  { id: "line-track", title: "Line track (oval)", make: lineTrack },
  { id: "maze", title: "Maze (6 × 6)", make: () => maze() },
  ...Object.entries(SANDBOXES)
    .filter(([id]) => id !== "line-track" && id !== "maze")
    .map(([id, make]) => ({ id, title: id.replace(/-/g, " "), make })),
];
