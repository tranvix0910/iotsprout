"use client";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { distance, drawScene, LOOP, speed, status, VIEW } from "./scene";

const FRAME_MS = 50;
const STILL = 10.2; // the drone above the box: the frame shown when nothing moves

const REDUCED = "(prefers-reduced-motion: reduce)";
const onReducedChange = (cb: () => void) => {
  const query = matchMedia(REDUCED);
  query.addEventListener("change", cb);
  return () => query.removeEventListener("change", cb);
};

/** The start page's animation. It stops off screen, on Pause and for people who prefer less motion. */
export function PixelDemo() {
  const [t, setT] = useState(STILL);
  const [choice, setChoice] = useState<boolean>();
  const reduced = useSyncExternalStore(
    onReducedChange,
    () => matchMedia(REDUCED).matches,
    () => true,
  );
  const playing = choice ?? !reduced;
  const canvas = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const g = canvas.current?.getContext("2d");
    if (g) drawScene(g, t);
  }, [t]);

  useEffect(() => {
    if (!playing || !canvas.current) return;
    let timer: ReturnType<typeof setInterval> | undefined;
    const observer = new IntersectionObserver(([entry]) => {
      clearInterval(timer);
      if (entry?.isIntersecting)
        timer = setInterval(() => setT((now) => (now + FRAME_MS / 1000) % LOOP), FRAME_MS);
    });
    observer.observe(canvas.current);
    return () => {
      observer.disconnect();
      clearInterval(timer);
    };
  }, [playing]);

  const { text, color } = status(t);
  const cm = distance(t);
  return (
    <div
      data-testid="pixel-demo"
      data-time={t.toFixed(2)}
      className="overflow-hidden rounded-2xl border border-stone-700/70 bg-[#14110f] shadow-[0_30px_80px_-40px_rgba(251,191,36,0.35)]"
    >
      <div className="flex items-center justify-between border-b border-stone-800 px-4 py-1.5 text-xs text-stone-400">
        <span>Self-driving car and delivery drone</span>
        <button
          type="button"
          onClick={() => setChoice(!playing)}
          className="rounded-md px-2 py-1 text-stone-300 hover:text-stone-100 focus-visible:ring-2 focus-visible:ring-sprout focus-visible:outline-none"
        >
          {playing ? "Pause" : "Play"}
          <span className="sr-only"> the animation</span>
        </button>
      </div>
      <canvas
        ref={canvas}
        width={VIEW.width}
        height={VIEW.height}
        role="img"
        aria-label="Pixel animation: a self-driving car stops at a red light, then waits while a drone lifts a box off the road."
        className="block w-full [image-rendering:pixelated]"
        style={{ aspectRatio: `${VIEW.width} / ${VIEW.height}` }}
      />
      <div
        aria-hidden
        className="flex items-center justify-between gap-4 border-t border-stone-800 px-4 py-3"
      >
        <div className="min-w-0">
          <p className="flex items-center gap-2 text-sm text-stone-100">
            <span className="size-2 shrink-0" style={{ background: color }} />
            <span className="truncate">{text}</span>
          </p>
          <p className="font-mono text-[11px] text-stone-400">
            distance {cm ? `${cm} cm` : "clear"} · motors {Math.round(speed(t) * 100)}%
          </p>
        </div>
        <div className="flex h-7 shrink-0 items-end gap-0.5">
          {Array.from({ length: 16 }, (_, i) => {
            const v = speed(t - (15 - i) / 4);
            return (
              <span
                key={i}
                className={`w-1 ${v > 0.5 ? "bg-green-500" : v > 0.05 ? "bg-sprout" : "bg-red-500"}`}
                style={{ height: 4 + Math.round(v * 6) * 4 }}
              />
            );
          })}
        </div>
      </div>
    </div>
  );
}
