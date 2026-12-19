import type { PhysicsBody, PhysicsTelemetry } from "@iotsprout/sim-core";

/** Floats per body in a pose buffer (see @iotsprout/world POSE_STRIDE). */
export const POSE_STRIDE = 7;

/** One pose frame from the worker: body poses and the sandbox state at simulated time `ms`. */
export interface Frame {
  ms: number;
  poses: Float32Array;
  telemetry?: PhysicsTelemetry;
}

/**
 * The frames of the current run, kept so the timeline can scrub back through it. Frames come
 * about every 16 simulated ms; `limit` caps memory (the oldest frames drop first). The physics
 * replay (exact, from the recorded inputs) is the worker's job; this is only what was drawn.
 */
export class FrameLog {
  readonly frames: Frame[] = [];
  bodies: PhysicsBody[] = [];

  constructor(readonly limit = 60 * 60 * 5) {}

  reset(bodies: PhysicsBody[] = []): void {
    this.frames.length = 0;
    this.bodies = bodies;
  }

  push(frame: Frame): void {
    this.frames.push(frame);
    if (this.frames.length > this.limit) this.frames.splice(0, this.frames.length - this.limit);
  }

  get latest(): Frame | undefined {
    return this.frames.at(-1);
  }

  /** The last frame at or before `ms` (binary search; frames are in time order). */
  at(ms: number): Frame | undefined {
    const f = this.frames;
    let lo = 0,
      hi = f.length - 1,
      best: Frame | undefined;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      if (f[mid]!.ms <= ms) {
        best = f[mid];
        lo = mid + 1;
      } else hi = mid - 1;
    }
    return best ?? f[0];
  }

  /** Chassis path (x, y, z per point) up to `ms`, at most `max` points, for the trail overlay. */
  trail(ms = Infinity, max = 2000): number[] {
    const out: number[] = [];
    const end = this.frames.findLastIndex((f) => f.ms <= ms);
    const step = Math.max(1, Math.ceil((end + 1) / max));
    const add = (i: number) => {
      const t = this.frames[i]!.telemetry;
      if (t) out.push(t.position[0], t.position[1] + 0.002, t.position[2]);
    };
    for (let i = 0; i < end; i += step) add(i);
    // Always end at the newest point, so the trail reaches the robot.
    if (end >= 0) add(end);
    return out;
  }
}

/** One tool's marks so far: strokes of [x, y, z, ms] points (see @iotsprout/world tools.ts). */
export interface ToolTrace {
  tool: string;
  kind: string;
  width: number;
  strokes: number[][];
}

/**
 * Every tool mark of the run, rebuilt from the increments each frame's telemetry carries, so
 * the 3D and 2D views can draw the ink, burns, cuts and filament laid down up to any time.
 * `version` changes whenever a mark is added, so views rebuild their geometry only then.
 */
export class MarkLog {
  readonly tools = new Map<string, ToolTrace>();
  version = 0;

  reset(): void {
    this.tools.clear();
    this.version++;
  }

  add(t: PhysicsTelemetry | undefined): void {
    if (!t?.marks) return;
    for (const m of t.marks) {
      let trace = this.tools.get(m.tool);
      if (!trace) {
        trace = { tool: m.tool, kind: m.kind, width: m.width, strokes: [] };
        this.tools.set(m.tool, trace);
      }
      for (const s of m.strokes) {
        const list = (trace.strokes[s.id] ??= []);
        for (const v of s.points) list.push(v);
      }
    }
    this.version++;
  }

  /** The strokes of every tool up to `ms`: each stroke cut at the last point made by then. */
  until(ms = Infinity): ToolTrace[] {
    const out: ToolTrace[] = [];
    for (const t of this.tools.values()) {
      const strokes: number[][] = [];
      for (const s of t.strokes) {
        if (!s?.length || s[3]! > ms) continue;
        let end = s.length;
        if (s[end - 1]! > ms) {
          end = 4;
          while (end < s.length && s[end + 3]! <= ms) end += 4;
        }
        strokes.push(end === s.length ? s : s.slice(0, end));
      }
      out.push({ ...t, strokes });
    }
    return out;
  }
}

/** Position and quaternion of body `i` in a pose buffer. */
export function bodyPose(poses: Float32Array, i: number) {
  const o = i * POSE_STRIDE;
  return {
    position: [poses[o]!, poses[o + 1]!, poses[o + 2]!] as const,
    quaternion: [poses[o + 3]!, poses[o + 4]!, poses[o + 5]!, poses[o + 6]!] as const,
  };
}

/** Series the live plots can show, read from each frame's telemetry. */
export const PLOT_SERIES = {
  speed: {
    label: "Speed (m/s)",
    read: (t: PhysicsTelemetry) => Math.hypot(t.velocity[0], t.velocity[2]),
  },
  heading: { label: "Heading (°)", read: (t: PhysicsTelemetry) => t.heading },
  pitch: { label: "Pitch (°)", read: (t: PhysicsTelemetry) => t.pitch },
  roll: { label: "Roll (°)", read: (t: PhysicsTelemetry) => t.roll },
  height: { label: "Height (m)", read: (t: PhysicsTelemetry) => t.position[1] },
} as const;

export type PlotSeries = keyof typeof PLOT_SERIES | `input:${string}` | `sensor:${string}`;

/** A value of a plot series from one telemetry frame (NaN when it has none). */
export function seriesValue(t: PhysicsTelemetry, s: PlotSeries): number {
  if (s.startsWith("input:")) return t.inputs[s.slice(6)] ?? Number.NaN;
  if (s.startsWith("sensor:")) {
    const m = t.sensors.find((x) => x.part === s.slice(7));
    return m?.range ?? Number.NaN;
  }
  return PLOT_SERIES[s as keyof typeof PLOT_SERIES].read(t);
}

/** Every series a run offers: the fixed ones, each actuator input and each ranging sensor. */
export function availableSeries(
  t: PhysicsTelemetry | undefined,
): { id: PlotSeries; label: string }[] {
  const out: { id: PlotSeries; label: string }[] = Object.entries(PLOT_SERIES).map(([id, s]) => ({
    id: id as PlotSeries,
    label: s.label,
  }));
  if (!t) return out;
  for (const id of Object.keys(t.inputs)) out.push({ id: `input:${id}`, label: `Input ${id}` });
  for (const s of t.sensors)
    if (s.kind !== "line") out.push({ id: `sensor:${s.part}`, label: `${s.part} range (m)` });
  return out;
}
