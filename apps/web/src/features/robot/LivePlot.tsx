"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { SERIES_COLORS } from "../serial/SerialPlotter";
import { availableSeries, seriesValue, type PlotSeries } from "./frames";
import type { RobotRun } from "./run";

/**
 * Live plots of the run (plan section 6): pick up to three series (speed, heading, pitch, an
 * actuator input such as a motor duty or a PID output, a sensor range) and see them over the
 * last 10 s, or up to the timeline's time. Drawn on a canvas once per animation frame.
 */
export function LivePlot({ run, at }: { run: RobotRun; at: number | undefined }) {
  const [picked, setPicked] = useState<PlotSeries[]>(["speed", "heading"]);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [options, setOptions] = useState(() => availableSeries(undefined));
  useEffect(() => {
    // New inputs and sensors show up as the run goes.
    const id = setInterval(() => setOptions(availableSeries(run.log.latest?.telemetry)), 1000);
    return () => clearInterval(id);
  }, [run]);
  const labels = useMemo(() => new Map(options.map((o) => [o.id, o.label])), [options]);

  useEffect(() => {
    let raf = 0;
    const draw = () => {
      raf = requestAnimationFrame(draw);
      const el = canvas.current;
      const ctx = el?.getContext("2d");
      if (!el || !ctx) return;
      const w = (el.width = el.clientWidth * devicePixelRatio);
      const h = (el.height = el.clientHeight * devicePixelRatio);
      ctx.clearRect(0, 0, w, h);
      const end = at ?? run.log.latest?.ms ?? 0;
      const frames = run.log.frames.filter(
        (f) => f.ms <= end && f.ms >= end - 10_000 && f.telemetry,
      );
      if (frames.length < 2) return;
      const t0 = end - 10_000;
      picked.forEach((s, i) => {
        const vals = frames.map((f) => seriesValue(f.telemetry!, s));
        const finite = vals.filter(Number.isFinite);
        if (!finite.length) return;
        let lo = Math.min(...finite),
          hi = Math.max(...finite);
        if (hi - lo < 1e-6) [lo, hi] = [lo - 1, hi + 1];
        ctx.strokeStyle = SERIES_COLORS[i % SERIES_COLORS.length]!;
        ctx.lineWidth = 1.5 * devicePixelRatio;
        ctx.beginPath();
        let open = false;
        frames.forEach((f, j) => {
          const v = vals[j]!;
          if (!Number.isFinite(v)) return void (open = false);
          const x = ((f.ms - t0) / 10_000) * w;
          const y = h - ((v - lo) / (hi - lo)) * (h - 8) - 4;
          if (open) ctx.lineTo(x, y);
          else ctx.moveTo(x, y);
          open = true;
        });
        ctx.stroke();
      });
    };
    draw();
    return () => cancelAnimationFrame(raf);
  }, [run, picked, at]);

  const toggle = (id: PlotSeries) =>
    setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id].slice(-3)));

  return (
    <section aria-label="Live plots" className="flex min-h-0 flex-col gap-2 text-xs">
      <fieldset className="flex flex-wrap gap-x-3 gap-y-1">
        <legend className="sr-only">Series to plot (up to three)</legend>
        {options.map((o) => (
          <label key={o.id} className="flex items-center gap-1 text-stone-300">
            <input type="checkbox" checked={picked.includes(o.id)} onChange={() => toggle(o.id)} />
            <span
              aria-hidden
              className="inline-block h-0.5 w-3 rounded"
              style={{
                background: picked.includes(o.id)
                  ? SERIES_COLORS[picked.indexOf(o.id) % SERIES_COLORS.length]
                  : "transparent",
              }}
            />
            {o.label}
          </label>
        ))}
      </fieldset>
      <canvas
        ref={canvas}
        data-testid="live-plot"
        role="img"
        aria-label={`Plot of ${picked.map((p) => labels.get(p) ?? p).join(", ")} over the last 10 seconds`}
        className="h-32 w-full rounded-md bg-stone-900"
      />
    </section>
  );
}
