"use client";
import { gaugeFraction, payloadNumber, type Widget } from "./dashboard";
import type { NetMessage } from "./link";

/** One widget's live view, from the messages on its topic. */
export function WidgetView({
  widget,
  messages,
  publish,
}: {
  widget: Widget;
  messages: readonly NetMessage[];
  publish(payload: string): void;
}) {
  const mine = messages.filter((m) => m.topic === widget.topic);
  const last = mine.at(-1);
  switch (widget.kind) {
    case "gauge": {
      const v = last && payloadNumber(last.text);
      const f = v === undefined ? 0 : gaugeFraction(v, widget.min, widget.max);
      // A half circle; the arc's length shows the value.
      const angle = Math.PI * (1 - f);
      const x = 50 + 40 * Math.cos(angle);
      const y = 50 - 40 * Math.sin(angle);
      return (
        <figure className="flex flex-col items-center">
          <svg
            viewBox="0 0 100 56"
            className="w-40"
            role="img"
            aria-label={`${widget.title}: ${v ?? "no data"}${widget.unit}`}
          >
            <path d="M10 50 A40 40 0 0 1 90 50" fill="none" stroke="#44403c" strokeWidth="8" />
            {v !== undefined && f > 0 && (
              <path
                d={`M10 50 A40 40 0 0 1 ${x.toFixed(2)} ${y.toFixed(2)}`}
                fill="none"
                stroke="#fbbf24"
                strokeWidth="8"
              />
            )}
          </svg>
          <figcaption data-testid="value" className="font-mono text-xl text-stone-100">
            {v === undefined ? "–" : `${v}${widget.unit}`}
          </figcaption>
          <span className="text-xs text-stone-400">
            {widget.min}–{widget.max}
            {widget.unit}
          </span>
        </figure>
      );
    }
    case "chart": {
      const points = mine
        .flatMap((m) => {
          const v = payloadNumber(m.text);
          return v === undefined ? [] : [v];
        })
        .slice(-60);
      const lo = Math.min(...points);
      const hi = Math.max(...points);
      const span = hi - lo || 1;
      const d = points
        .map(
          (v, i) =>
            `${i ? "L" : "M"}${((i / Math.max(1, points.length - 1)) * 100).toFixed(2)} ${(38 - ((v - lo) / span) * 36).toFixed(2)}`,
        )
        .join(" ");
      return (
        <figure>
          <svg
            viewBox="0 0 100 40"
            preserveAspectRatio="none"
            className="h-24 w-full rounded bg-stone-950"
            role="img"
            aria-label={`${widget.title}: ${points.length} readings`}
          >
            {points.length > 1 && (
              <path
                d={d}
                fill="none"
                stroke="#fbbf24"
                strokeWidth="1"
                vectorEffect="non-scaling-stroke"
              />
            )}
          </svg>
          <figcaption
            data-testid="value"
            data-points={points.length}
            className="font-mono text-sm text-stone-300"
          >
            {points.length
              ? `${points.at(-1)}${widget.unit} (min ${lo}, max ${hi})`
              : "No readings yet"}
          </figcaption>
        </figure>
      );
    }
    case "switch": {
      const on = last?.text === widget.on;
      return (
        <button
          type="button"
          role="switch"
          aria-checked={on}
          aria-label={widget.title}
          onClick={() => publish(on ? widget.off : widget.on)}
          className={`flex w-24 items-center rounded-full p-1 transition-colors focus-visible:ring-2 focus-visible:ring-sprout focus-visible:outline-none ${on ? "justify-end bg-sprout" : "justify-start bg-stone-700"}`}
        >
          <span className="size-6 rounded-full bg-stone-100" />
          <span data-testid="value" className="sr-only">
            {on ? widget.on : (last?.text ?? widget.off)}
          </span>
        </button>
      );
    }
    case "text":
      return (
        <p data-testid="value" className="font-mono text-lg break-words text-stone-100">
          {last ? last.text : "–"}
          {last && (
            <span className="ml-2 text-xs text-stone-400">
              {new Date(last.at).toLocaleTimeString()}
            </span>
          )}
        </p>
      );
  }
}
