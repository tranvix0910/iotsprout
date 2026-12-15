"use client";
import { useEffect, useRef, useState } from "react";
import type { PlotData } from "./serial";

/** Series colors in fixed order (a series keeps its color for the whole run). */
export const SERIES_COLORS = ["#338ced", "#e76624", "#00a888", "#d28e05", "#e24d8b", "#0aac23"];

/**
 * Live line chart of the numbers a sketch prints, one line per value on each serial line.
 * Drawn on a canvas once per animation frame, so fast output does not re-render React.
 */
export function SerialPlotter({ data, version }: { data: PlotData; version: number }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [hover, setHover] = useState<number>();
  const names = [...data.series.keys()];

  useEffect(() => {
    const el = canvas.current;
    if (!el) return;
    const frame = requestAnimationFrame(() => draw(el, data, hover));
    return () => cancelAnimationFrame(frame);
  }, [data, version, hover]);

  const at = hover === undefined ? undefined : hoverValues(data, hover);

  return (
    <div className="flex h-full min-h-0 flex-col gap-2 text-xs">
      <ul className="flex flex-wrap gap-3 text-stone-300" aria-label="Plotted values">
        {names.length === 0 && (
          <li className="text-stone-400">
            Print numbers separated by commas, e.g. Serial.println(String(a) + &quot;,&quot; + b).
          </li>
        )}
        {names.map((n, i) => (
          <li key={n} className="flex items-center gap-1">
            <span
              aria-hidden
              className="inline-block h-0.5 w-3 rounded"
              style={{ background: SERIES_COLORS[i % SERIES_COLORS.length] }}
            />
            {n}
            {at && <span className="font-mono text-stone-100">{fmt(at[n])}</span>}
          </li>
        ))}
      </ul>
      <canvas
        ref={canvas}
        data-testid="plotter"
        data-series={names.length}
        data-samples={data.samples}
        role="img"
        aria-label={`Serial plotter: ${names.length} series, ${data.samples} samples`}
        className="min-h-0 w-full flex-1 rounded-md bg-stone-900"
        onPointerMove={(e) => {
          const r = e.currentTarget.getBoundingClientRect();
          setHover((e.clientX - r.left) / r.width);
        }}
        onPointerLeave={() => setHover(undefined)}
      />
    </div>
  );
}

const fmt = (v: number | undefined) =>
  v === undefined || !Number.isFinite(v) ? "–" : Number(v.toPrecision(6)).toString();

function hoverValues(data: PlotData, frac: number): Record<string, number | undefined> {
  const out: Record<string, number | undefined> = {};
  for (const [name, s] of data.series)
    out[name] = s[Math.round(frac * (data.window - 1)) - (data.window - s.length)];
  return out;
}

function draw(el: HTMLCanvasElement, data: PlotData, hover: number | undefined) {
  const dpr = window.devicePixelRatio || 1;
  const w = el.clientWidth;
  const h = el.clientHeight;
  if (el.width !== Math.round(w * dpr) || el.height !== Math.round(h * dpr)) {
    el.width = Math.round(w * dpr);
    el.height = Math.round(h * dpr);
  }
  const ctx = el.getContext("2d");
  if (!ctx) return;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, w, h);

  const left = 44;
  const pad = 8;
  const [lo, hi] = data.range();
  const y = (v: number) => pad + (1 - (v - lo) / (hi - lo)) * (h - 2 * pad);
  const x = (i: number) => left + (i / (data.window - 1)) * (w - left - pad);

  // Recessive grid with value labels.
  ctx.font = "10px ui-monospace, monospace";
  ctx.fillStyle = "#a8a29e";
  ctx.strokeStyle = "rgba(250,250,249,0.08)";
  ctx.lineWidth = 1;
  for (let k = 0; k <= 4; k++) {
    const v = lo + ((hi - lo) * k) / 4;
    const py = Math.round(y(v)) + 0.5;
    ctx.beginPath();
    ctx.moveTo(left, py);
    ctx.lineTo(w - pad, py);
    ctx.stroke();
    ctx.fillText(fmt(v), 2, py + 3);
  }

  ctx.lineWidth = 2;
  ctx.lineJoin = "round";
  let c = 0;
  for (const s of data.series.values()) {
    ctx.strokeStyle = SERIES_COLORS[c++ % SERIES_COLORS.length]!;
    ctx.beginPath();
    let pen = false;
    const offset = data.window - s.length; // newest sample is at the right edge
    for (const [i, v] of s.entries()) {
      if (!Number.isFinite(v)) {
        pen = false;
        continue;
      }
      if (pen) ctx.lineTo(x(i + offset), y(v));
      else ctx.moveTo(x(i + offset), y(v));
      pen = true;
    }
    ctx.stroke();
  }

  if (hover !== undefined) {
    const px = left + hover * (w - left - pad);
    ctx.strokeStyle = "rgba(250,250,249,0.35)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(px, pad);
    ctx.lineTo(px, h - pad);
    ctx.stroke();
  }
}
