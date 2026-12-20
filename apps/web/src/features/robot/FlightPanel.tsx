"use client";
import type { PhysicsTelemetry } from "@iotsprout/sim-core";
import { useEffect, useRef, useState } from "react";
import type { Frame } from "./frames";
import type { RobotRun } from "./run";

/*
 * The flight panel: pitch, roll, height and yaw of the robot over time, one track each, in the
 * style of a flight-log replay. The coloured line (filled to zero) is the attitude; the grey
 * line is how fast it changes. While the learner scrubs the timeline, the part after the cursor
 * is drawn faded, so they see what the robot is about to do. Works for every robot: a car's
 * pitch shows its body roll in a turn, a balance bot's pitch is the angle it fights to hold.
 */

const WINDOW = 10_000;
const AHEAD = 3_000;

interface Track {
  id: string;
  label: string;
  color: string;
  value: (t: PhysicsTelemetry) => number;
  unit: string;
  rateUnit: string;
  /** Rate from telemetry when it has one, otherwise taken from the value's change. */
  rate?: (t: PhysicsTelemetry) => number;
  digits: number;
}

const DEG = 180 / Math.PI;

export const FLIGHT_TRACKS: Track[] = [
  {
    id: "pitch",
    label: "Pitch",
    color: "#34d399",
    value: (t) => t.pitch,
    unit: "°",
    rateUnit: "°/s",
    digits: 1,
  },
  {
    id: "roll",
    label: "Roll",
    color: "#fb923c",
    value: (t) => t.roll,
    unit: "°",
    rateUnit: "°/s",
    digits: 1,
  },
  {
    id: "height",
    label: "Height",
    color: "#60a5fa",
    value: (t) => t.position[1],
    rate: (t) => t.velocity[1],
    unit: "m",
    rateUnit: "m/s",
    digits: 2,
  },
  {
    id: "yaw",
    label: "Yaw",
    color: "#c084fc",
    value: (t) => t.heading,
    rate: (t) => t.angularVelocity[1] * DEG,
    unit: "°",
    rateUnit: "°/s",
    digits: 0,
  },
];

/** Unwraps a heading series so a turn through ±180° draws as one smooth line. */
export function unwrap(values: number[]): number[] {
  const out: number[] = [];
  let offset = 0;
  values.forEach((v, i) => {
    if (i > 0) {
      const d = v + offset - out[i - 1]!;
      if (d > 180) offset -= 360;
      else if (d < -180) offset += 360;
    }
    out.push(v + offset);
  });
  return out;
}

/** Value and rate series of one track over `frames` (rate by finite difference if needed). */
export function trackSeries(track: Track, frames: Frame[]): { v: number[]; r: number[] } {
  let v = frames.map((f) => track.value(f.telemetry!));
  if (track.id === "yaw") v = unwrap(v);
  // A central difference over ±4 frames (about 130 ms): a one-frame difference is mostly noise.
  const K = 4;
  const r = frames.map((f, i) => {
    if (track.rate) return track.rate(f.telemetry!);
    const ia = Math.max(0, i - K),
      ib = Math.min(frames.length - 1, i + K);
    const dt = (frames[ib]!.ms - frames[ia]!.ms) / 1000;
    return dt > 0 ? (v[ib]! - v[ia]!) / dt : 0;
  });
  return { v, r };
}

function range(vals: number[], minSpan: number): [number, number] {
  const finite = vals.filter(Number.isFinite);
  if (!finite.length) return [-minSpan, minSpan];
  let lo = Math.min(...finite, 0),
    hi = Math.max(...finite, 0);
  if (hi - lo < minSpan) {
    const mid = (hi + lo) / 2;
    lo = mid - minSpan / 2;
    hi = mid + minSpan / 2;
  }
  return [lo, hi];
}

function drawTrack(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  frames: Frame[],
  track: Track,
  t0: number,
  span: number,
  cursor: number,
) {
  const { v, r } = trackSeries(track, frames);
  const [lo, hi] = range(v, track.id === "height" ? 0.2 : 10);
  const [rlo, rhi] = range(r, track.id === "height" ? 0.4 : 40);
  const X = (ms: number) => ((ms - t0) / span) * w;
  const Y = (val: number, a: number, b: number) => h - 3 - ((val - a) / (b - a)) * (h - 6);
  const dpr = devicePixelRatio;
  // Zero line and grid.
  ctx.strokeStyle = "rgba(168,162,158,0.18)";
  ctx.lineWidth = dpr;
  ctx.beginPath();
  ctx.moveTo(0, Y(0, lo, hi));
  ctx.lineTo(w, Y(0, lo, hi));
  ctx.stroke();
  const cx = X(cursor);
  for (const [part, alpha] of [
    ["past", 1],
    ["ahead", 0.28],
  ] as const) {
    const idx = frames
      .map((f, i) => i)
      .filter((i) => (part === "past" ? frames[i]!.ms <= cursor : frames[i]!.ms >= cursor));
    if (idx.length < 2) continue;
    ctx.globalAlpha = alpha;
    // Filled area under the attitude.
    ctx.fillStyle = track.color + "26";
    ctx.beginPath();
    ctx.moveTo(X(frames[idx[0]!]!.ms), Y(0, lo, hi));
    for (const i of idx) ctx.lineTo(X(frames[i]!.ms), Y(v[i]!, lo, hi));
    ctx.lineTo(X(frames[idx.at(-1)!]!.ms), Y(0, lo, hi));
    ctx.closePath();
    ctx.fill();
    // Rate (grey) under the attitude (colour).
    for (const [series, a, b, color, width] of [
      [r, rlo, rhi, "#a8a29e", 1],
      [v, lo, hi, track.color, 1.8],
    ] as const) {
      ctx.strokeStyle = color;
      ctx.lineWidth = width * dpr;
      ctx.beginPath();
      idx.forEach((i, k) => {
        const x = X(frames[i]!.ms),
          y = Y(series[i]!, a, b);
        if (k) ctx.lineTo(x, y);
        else ctx.moveTo(x, y);
      });
      ctx.stroke();
    }
  }
  ctx.globalAlpha = 1;
  // The cursor and a dot where it meets the line.
  ctx.strokeStyle = "rgba(231,229,228,0.55)";
  ctx.lineWidth = dpr;
  ctx.beginPath();
  ctx.moveTo(cx, 0);
  ctx.lineTo(cx, h);
  ctx.stroke();
  const at = frames.findLastIndex((f) => f.ms <= cursor);
  if (at >= 0) {
    ctx.fillStyle = track.color;
    ctx.beginPath();
    ctx.arc(cx, Y(v[at]!, lo, hi), 2.6 * dpr, 0, Math.PI * 2);
    ctx.fill();
  }
}

/** The frames shown: the last 10 s up to the cursor, plus up to 3 s after it when scrubbing. */
export function windowFrames(frames: Frame[], cursor: number, scrubbing: boolean): Frame[] {
  const end = scrubbing ? cursor + AHEAD : cursor;
  // Frames are in time order: find the window's start by bisection, so a long run's log is
  // not scanned on every redraw.
  let lo = 0;
  let hi = frames.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (frames[mid]!.ms < end - WINDOW) lo = mid + 1;
    else hi = mid;
  }
  const out: Frame[] = [];
  for (let i = lo; i < frames.length && frames[i]!.ms <= end; i++)
    if (frames[i]!.telemetry) out.push(frames[i]!);
  return out;
}

export function FlightPanel({ run, at }: { run: RobotRun; at: number | undefined }) {
  const canvases = useRef<(HTMLCanvasElement | null)[]>([]);
  const [now, setNow] = useState<{ ms: number; tel: PhysicsTelemetry; rates: number[] }>();

  useEffect(() => {
    let raf = 0;
    let last = 0;
    let drawn = -Infinity;
    const draw = (time: number) => {
      raf = requestAnimationFrame(draw);
      // 10 redraws a second are smooth enough for 10 s strips, and leave the CPU to the
      // simulation and the 3D view (CI renders WebGL in software on the same cores).
      if (time - drawn < 100) return;
      drawn = time;
      const cursor = at ?? run.log.latest?.ms ?? 0;
      const frames = windowFrames(run.log.frames, cursor, at !== undefined);
      if (frames.length < 2) return;
      const end = at !== undefined ? cursor + AHEAD : cursor;
      FLIGHT_TRACKS.forEach((track, i) => {
        const el = canvases.current[i];
        const ctx = el?.getContext("2d");
        if (!el || !ctx) return;
        const w = Math.round(el.clientWidth * devicePixelRatio);
        const h = Math.round(el.clientHeight * devicePixelRatio);
        // Setting the size reallocates the canvas, so only when it changes.
        if (el.width !== w || el.height !== h) {
          el.width = w;
          el.height = h;
        }
        ctx.clearRect(0, 0, w, h);
        drawTrack(ctx, w, h, frames, track, end - WINDOW, WINDOW, cursor);
      });
      // The numbers refresh 4 times a second, like the telemetry panel.
      if (time - last > 250) {
        last = time;
        const fr = at === undefined ? run.log.latest : run.log.at(at);
        if (fr?.telemetry) {
          const past = frames.filter((f) => f.ms <= cursor);
          const rates = FLIGHT_TRACKS.map((t) => trackSeries(t, past).r.at(-1) ?? 0);
          setNow({ ms: fr.ms, tel: fr.telemetry, rates });
        }
      }
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [run, at]);

  return (
    <section
      aria-label="Flight panel"
      className="flex flex-col gap-2 text-xs"
      data-testid="flight-panel"
    >
      <h3 className="text-sm font-semibold text-stone-200">Attitude</h3>
      {FLIGHT_TRACKS.map((track, i) => {
        const value = now ? track.value(now.tel) : undefined;
        const rate = now?.rates[i];
        return (
          <div key={track.id} className="flex flex-col gap-0.5">
            <div className="flex items-baseline justify-between font-mono">
              <span className="font-semibold tracking-wide text-stone-300 uppercase">
                {track.label}
              </span>
              <span style={{ color: track.color }} data-flight={track.id} data-value={value}>
                {value === undefined
                  ? "–"
                  : `${value >= 0 ? "+" : ""}${value.toFixed(track.digits)}${track.unit}`}
              </span>
              <span className="text-stone-400">
                {rate === undefined
                  ? "–"
                  : `${rate >= 0 ? "+" : ""}${rate.toFixed(track.id === "height" ? 2 : 0)} ${track.rateUnit}`}
              </span>
            </div>
            <canvas
              ref={(el) => {
                canvases.current[i] = el;
              }}
              role="img"
              aria-label={`${track.label} over the last 10 seconds; grey is its rate of change`}
              className="h-14 w-full rounded bg-stone-900"
            />
          </div>
        );
      })}
    </section>
  );
}

/** The strip over the 3D view: height, ground speed and heading, like a flight HUD. */
export function FlightHud({ run, at }: { run: RobotRun; at: number | undefined }) {
  const [tel, setTel] = useState<PhysicsTelemetry>();
  useEffect(() => {
    const read = () => setTel((at === undefined ? run.log.latest : run.log.at(at))?.telemetry);
    read();
    const id = setInterval(read, 200);
    return () => clearInterval(id);
  }, [run, at]);
  if (!tel) return null;
  const speed = Math.hypot(tel.velocity[0], tel.velocity[2]);
  const heading = ((tel.heading % 360) + 360) % 360;
  return (
    <div
      aria-hidden
      data-testid="flight-hud"
      className="pointer-events-none absolute bottom-2 left-2 flex gap-5 rounded bg-stone-950/70 px-3 py-1 font-mono text-xs text-stone-200"
    >
      <span>
        <span className="text-stone-400">Z</span> {tel.position[1].toFixed(2)} m
      </span>
      <span>
        <span className="text-stone-400">SPEED</span> {speed.toFixed(2)} m/s
      </span>
      <span>
        <span className="text-stone-400">HDG</span> {String(Math.round(heading)).padStart(3, "0")}°
      </span>
    </div>
  );
}
