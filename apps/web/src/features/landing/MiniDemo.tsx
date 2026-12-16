"use client";
import { SimulatorClient } from "@iotsprout/sim-core/client";
import { useEffect, useRef, useState } from "react";
import { BUTTON_PIN, DARK, LIGHT_PINS, applyPins, clock, type Lamp, type Lamps } from "./demo";

const WINDOW_MS = 8_000;
const LAMPS: { lamp: Lamp; on: string; off: string }[] = [
  { lamp: "red", on: "#ef4444", off: "#3f1d1d" },
  { lamp: "yellow", on: "#fbbf24", off: "#3d2f12" },
  { lamp: "green", on: "#22c55e", off: "#14301f" },
];

type Edge = { ms: number; high: boolean };
type Trace = Record<Lamp, Edge[]>;
const emptyTrace = (): Trace => ({ red: [], yellow: [], green: [] });

/** SVG path of one channel over the last WINDOW_MS of simulated time. */
function tracePath(edges: Edge[], now: number, top: number, width: number): string {
  const start = now - WINDOW_MS;
  const x = (ms: number) => ((Math.max(ms, start) - start) / WINDOW_MS) * width;
  const y = (high: boolean) => (high ? top : top + 14);
  let level = false;
  for (const e of edges) if (e.ms <= start) level = e.high;
  let d = `M0 ${y(level)}`;
  for (const e of edges) {
    if (e.ms <= start || e.high === level) continue;
    d += ` H${x(e.ms).toFixed(1)} V${y(e.high)}`;
    level = e.high;
  }
  return `${d} H${width}`;
}

/**
 * The traffic-light lesson's finished sketch, running on the real simulator in a worker.
 * It starts shortly after the page has loaded, and pauses while scrolled out of view.
 */
export function MiniDemo({ hex }: { hex: string }) {
  const [lamps, setLamps] = useState<Lamps>(DARK);
  const [now, setNow] = useState(0);
  const [state, setState] = useState<"loading" | "running" | "error">("loading");
  const [pressed, setPressed] = useState(false);
  const trace = useRef<Trace>(emptyTrace());
  // A copy of the trace for rendering; refs must not be read during render.
  const [shown, setShown] = useState<Trace>(emptyTrace);
  const client = useRef<SimulatorClient | undefined>(undefined);
  const root = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let disposed = false;
    let observer: IntersectionObserver | undefined;
    let idle: ReturnType<typeof setTimeout> | undefined;
    const boot = async () => {
      const c = SimulatorClient.create({
        onPins: (changes, ms) => {
          for (const ch of changes)
            for (const lamp of Object.keys(LIGHT_PINS) as Lamp[])
              if (LIGHT_PINS[lamp] === ch.pin) {
                const edges = trace.current[lamp];
                edges.push({ ms: ch.ms, high: ch.high });
                while (edges.length > 2 && edges[1]!.ms < ms - WINDOW_MS) edges.shift();
              }
          const t = trace.current;
          setShown({ red: [...t.red], yellow: [...t.yellow], green: [...t.green] });
          setLamps((l) => applyPins(l, changes));
          setNow(ms);
        },
        onStatus: (s) => setNow(s.simulatedMs),
        onError: () => setState("error"),
      });
      client.current = c;
      await c.load(hex);
      if (disposed) return;
      setState("running");
      observer = new IntersectionObserver(([e]) => (e?.isIntersecting ? c.resume() : c.pause()));
      if (root.current) observer.observe(root.current);
    };
    // The worker and firmware wait for the page's load event so they never delay the first paint.
    const start = () => {
      const run = () => void boot().catch(() => setState("error"));
      // shortcut: a fixed delay instead of requestIdleCallback, which Safari lacks.
      idle = setTimeout(run, 600);
    };
    if (document.readyState === "complete") start();
    else window.addEventListener("load", start, { once: true });
    return () => {
      disposed = true;
      window.removeEventListener("load", start);
      clearTimeout(idle);
      observer?.disconnect();
      client.current?.dispose();
      client.current = undefined;
    };
  }, [hex]);

  const press = (down: boolean) => {
    setPressed(down);
    // The button connects pin 2 to GND; released, the sketch's pull-up reads HIGH again.
    if (down) client.current?.setPin(BUTTON_PIN, false);
    else client.current?.releasePin(BUTTON_PIN);
  };

  const status =
    state === "loading"
      ? "Starting the simulator…"
      : state === "error"
        ? "The simulator could not start in this browser."
        : lamps.green
          ? "Cars may drive. Press the button to cross."
          : lamps.yellow
            ? "Yellow: cars get ready to stop."
            : lamps.red
              ? "Red: people cross."
              : "Booting…";

  return (
    <div
      ref={root}
      data-testid="mini-demo"
      data-state={state}
      className="relative overflow-hidden rounded-2xl border border-stone-700/70 bg-[#14110f] shadow-[0_30px_80px_-40px_rgba(251,191,36,0.35)]"
    >
      <div className="flex items-center justify-between border-b border-stone-800 px-4 py-2.5 font-mono text-[11px] text-stone-400">
        <span>10-traffic-light.ino · Arduino Uno</span>
        <span aria-hidden="true" className="tabular-nums text-signal">
          t = {clock(now)}
        </span>
      </div>

      <div className="grid grid-cols-[auto_1fr] items-center gap-6 px-6 pb-4 pt-6 sm:gap-10 sm:px-10">
        <svg
          viewBox="0 0 64 168"
          className="h-44 w-auto sm:h-52"
          role="img"
          aria-label={`Traffic light: ${
            LAMPS.filter((l) => lamps[l.lamp])
              .map((l) => l.lamp)
              .join(", ") || "all lamps off"
          }`}
        >
          <rect x="22" y="150" width="20" height="18" fill="#292524" />
          <rect x="2" y="2" width="60" height="150" rx="14" fill="#0c0a09" stroke="#44403c" />
          {LAMPS.map(({ lamp, on, off }, i) => (
            <g key={lamp}>
              <circle
                cx="32"
                cy={30 + i * 46}
                r="18"
                fill={lamps[lamp] ? on : off}
                data-lamp={lamp}
                data-on={lamps[lamp]}
                style={{
                  filter: lamps[lamp] ? `drop-shadow(0 0 10px ${on})` : "none",
                  transition: "fill 80ms linear",
                }}
              />
            </g>
          ))}
        </svg>

        <div className="flex flex-col gap-4">
          <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 font-mono text-xs text-stone-400">
            {LAMPS.map(({ lamp, on }) => (
              <div key={lamp} className="contents">
                <dt>{LIGHT_PINS[lamp].replace("D", "pin ")}</dt>
                <dd style={{ color: lamps[lamp] ? on : undefined }}>
                  {lamps[lamp] ? "HIGH" : "LOW"} · {lamp}
                </dd>
              </div>
            ))}
          </dl>
          <button
            type="button"
            disabled={state !== "running"}
            onPointerDown={(e) => {
              e.currentTarget.setPointerCapture(e.pointerId);
              press(true);
            }}
            onPointerUp={() => press(false)}
            onPointerCancel={() => press(false)}
            onKeyDown={(e) => {
              if ((e.key === " " || e.key === "Enter") && !e.repeat) {
                e.preventDefault();
                press(true);
              }
            }}
            onKeyUp={(e) => (e.key === " " || e.key === "Enter") && press(false)}
            aria-pressed={pressed}
            className="group flex w-fit touch-none select-none items-center gap-3 rounded-full border border-stone-600 bg-stone-900 py-1.5 pl-1.5 pr-4 text-sm font-medium text-stone-100 transition-colors hover:border-sprout disabled:opacity-50"
          >
            <span
              aria-hidden="true"
              className={`size-7 rounded-full border-2 border-sky-300 bg-sky-500 transition-transform ${
                pressed ? "scale-90" : ""
              }`}
            />
            Press to cross
          </button>
          <p role="status" className="min-h-10 text-sm text-stone-300">
            {status}
          </p>
        </div>
      </div>

      <figure className="border-t border-stone-800 px-4 py-3">
        <svg
          viewBox="0 0 400 64"
          className="h-16 w-full"
          aria-hidden="true"
          preserveAspectRatio="none"
        >
          {LAMPS.map(({ lamp, on }, i) => (
            <path
              key={lamp}
              d={tracePath(shown[lamp], now, 4 + i * 21, 400)}
              fill="none"
              stroke={on}
              strokeWidth="1.5"
              vectorEffect="non-scaling-stroke"
            />
          ))}
        </svg>
        <figcaption className="mt-1 font-mono text-[10px] text-stone-400">
          pins 12, 11, 10 · last 8 s of simulated time
        </figcaption>
      </figure>
    </div>
  );
}
