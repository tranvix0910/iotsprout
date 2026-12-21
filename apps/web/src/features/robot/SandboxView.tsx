"use client";
import type { ReplayResult } from "@iotsprout/sim-core";
import dynamic from "next/dynamic";
import { useCallback, useRef, useState, useSyncExternalStore } from "react";
import { CloningPanel } from "./CloningPanel";
import { FlightHud, FlightPanel } from "./FlightPanel";
import { LivePlot } from "./LivePlot";
import type { RobotRun } from "./run";
import { Telemetry } from "./Telemetry";
import { TopDown2D } from "./TopDown2D";
import { Transmitter } from "./Transmitter";
import { SceneBoundary, hasWebGL } from "./webgl";
import { competitionOf } from "../competitions/list";
import { SubmitPanel } from "../competitions/SubmitPanel";

// three.js and @react-three/fiber load only when the 3D view is shown.
const Scene3D = dynamic(() => import("./Scene3D"), {
  ssr: false,
  loading: () => <p className="p-4 text-stone-400">Loading the 3D view…</p>,
});

export type CameraMode = "orbit" | "follow" | "first-person" | "top-down";
export interface Overlays {
  rays: boolean;
  thrust: boolean;
  com: boolean;
  trail: boolean;
}

const CAMERAS: [CameraMode, string][] = [
  ["orbit", "Orbit"],
  ["follow", "Follow"],
  ["first-person", "First person"],
  ["top-down", "Top-down 2D"],
];
const OVERLAYS: [keyof Overlays, string][] = [
  ["rays", "Sensor rays"],
  ["thrust", "Thrust vectors"],
  ["com", "Centre of mass"],
  ["trail", "Path trail"],
];

const reducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** True when WebGL is drawn on the CPU (no GPU, or a blocked driver): the detailed view would
 * then take the CPU the simulation needs. */
function softwareGL(): boolean {
  try {
    const gl = document.createElement("canvas").getContext("webgl");
    const info = gl?.getExtension("WEBGL_debug_renderer_info");
    const name = info ? String(gl!.getParameter(info.UNMASKED_RENDERER_WEBGL)) : "";
    gl?.getExtension("WEBGL_lose_context")?.loseContext();
    return /swiftshader|llvmpipe|softpipe|software/i.test(name);
  } catch {
    return false;
  }
}

/** Slow machines and reduced-motion users start in the light mode. */
const startLight = () => reducedMotion() || softwareGL();

function usePref<T>(key: string, initial: () => T): [T, (v: T) => void] {
  const [v, setV] = useState<T>(() => {
    try {
      const raw = localStorage.getItem(key);
      return raw === null ? initial() : (JSON.parse(raw) as T);
    } catch {
      return initial();
    }
  });
  const set = useCallback(
    (next: T) => {
      setV(next);
      try {
        localStorage.setItem(key, JSON.stringify(next));
      } catch {
        // private mode: keep it for this page only
      }
    },
    [key],
  );
  return [v, set];
}

/**
 * The Sandbox tab (T15.7, T15.10, T15.11): the 3D (or 2D) view of the running robot, the
 * camera and overlay controls, telemetry, live plots, the replay timeline and the virtual RC
 * transmitter. Without a run it shows what will happen once the learner presses Run.
 */
export default function SandboxView({
  run,
  robot,
  world,
  receivers,
  sendInput,
  cloning = false,
  running = false,
  code,
}: {
  run: RobotRun | undefined;
  robot: unknown;
  world: unknown;
  receivers: string[];
  sendInput(part: string, name: string, value: number): void;
  /** Show the behaviour cloning panel (A12: the sketch takes steering on "drive/cmd"). */
  cloning?: boolean;
  running?: boolean;
  /** The sketch in the editor, for a competition submission. */
  code?: string;
}) {
  const competition = competitionOf(world);
  const [webgl] = useState(hasWebGL);
  const [lost, setLost] = useState(false);
  const [light, setLight] = usePref("iotsprout:sandbox:light", startLight);
  const [camera, setCamera] = usePref<CameraMode>("iotsprout:sandbox:camera", () =>
    reducedMotion() ? "top-down" : "follow",
  );
  const [overlays, setOverlays] = usePref<Overlays>("iotsprout:sandbox:overlays", () => ({
    rays: true,
    thrust: true,
    com: false,
    trail: true,
  }));
  const [fps, setFps] = useState<number>();
  const [scrub, setScrub] = useState<number>();
  const [replay, setReplay] = useState<ReplayResult | "running">();
  const panel = useRef<HTMLDivElement>(null);
  const reduced = typeof window !== "undefined" && reducedMotion();

  // The timeline's end follows the run.
  const latest = useSyncExternalStore(
    (fn) => run?.subscribe(fn) ?? (() => {}),
    () => run?.log.latest?.ms ?? 0,
    () => 0,
  );
  const first = run?.log.frames[0]?.ms ?? 0;
  // A new run starts live, with no replay result (React's adjust-state-on-prop-change pattern).
  const [seenRun, setSeenRun] = useState(run);
  if (seenRun !== run) {
    setSeenRun(run);
    setScrub(undefined);
    setReplay(undefined);
  }

  const twoD = !webgl || lost || camera === "top-down";
  return (
    // Below xl the view and the controls stack; the column scrolls so the controls never spill out.
    <div
      className="flex min-h-0 flex-1 flex-col overflow-y-auto xl:flex-row xl:overflow-visible"
      data-testid="sandbox"
    >
      <div
        ref={panel}
        tabIndex={0}
        aria-label="Sandbox view. In the orbit camera, J and L turn, I and K tilt, U and O zoom. With the transmitter on, keys drive the robot."
        className="relative min-h-[50vh] min-w-0 flex-1 focus-visible:outline-2 focus-visible:outline-sprout xl:min-h-0"
        data-view={twoD ? "2d" : "3d"}
      >
        {!run ? (
          <p className="p-6 text-stone-400" data-testid="sandbox-idle">
            Press Run: the sketch drives this robot in the 3D sandbox.
          </p>
        ) : twoD ? (
          <TopDown2D run={run} world={world} overlays={overlays} at={scrub} />
        ) : (
          <SceneBoundary
            fallback={<TopDown2D run={run} world={world} overlays={overlays} at={scrub} />}
          >
            <Scene3D
              run={run}
              robot={robot}
              world={world}
              camera={camera}
              overlays={overlays}
              light={light}
              at={scrub}
              onFps={setFps}
              onContextLost={() => setLost(true)}
              keyTarget={panel}
            />
          </SceneBoundary>
        )}
        {(!webgl || lost) && (
          <p
            className="absolute top-2 left-2 rounded bg-stone-900/80 px-2 py-1 text-xs text-amber-300"
            data-testid="no-webgl"
          >
            {lost ? "The 3D view stopped (WebGL context lost)." : "This browser has no WebGL."}{" "}
            Showing the top-down 2D view.
          </p>
        )}
        {run && <FlightHud run={run} at={scrub} />}
        {fps !== undefined && !twoD && (
          <span
            className="absolute right-2 bottom-2 rounded bg-stone-900/80 px-1.5 text-xs text-stone-300"
            data-testid="fps"
            data-fps={fps}
          >
            {fps} fps
          </span>
        )}
      </div>
      <aside
        aria-label="Sandbox controls"
        className="flex shrink-0 flex-col gap-4 overflow-y-auto border-t border-stone-800 p-3 xl:w-80 xl:border-t-0 xl:border-l [&>*]:shrink-0"
      >
        <fieldset className="flex flex-col gap-1 text-sm">
          <legend className="mb-1 font-semibold text-stone-200">Camera</legend>
          <div className="flex flex-wrap gap-1" role="radiogroup" aria-label="Camera">
            {CAMERAS.map(([id, label]) => (
              <label
                key={id}
                className={`cursor-pointer rounded-md border px-2 py-0.5 ${camera === id ? "border-sprout text-stone-100" : "border-stone-700 text-stone-400"} has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-sprout`}
              >
                <input
                  type="radio"
                  name="camera"
                  className="sr-only"
                  checked={camera === id}
                  onChange={() => setCamera(id)}
                />
                {label}
              </label>
            ))}
          </div>
          <label className="mt-1 flex items-center gap-2 text-stone-300">
            <input type="checkbox" checked={light} onChange={(e) => setLight(e.target.checked)} />
            Light mode (no shadows, simpler meshes)
          </label>
          {reduced && (
            <p className="text-xs text-stone-400">
              Reduced motion is on: the view starts top-down.
            </p>
          )}
        </fieldset>
        <fieldset className="flex flex-col gap-1 text-sm">
          <legend className="mb-1 font-semibold text-stone-200">Overlays</legend>
          {OVERLAYS.map(([id, label]) => (
            <label key={id} className="flex items-center gap-2 text-stone-300">
              <input
                type="checkbox"
                checked={overlays[id]}
                onChange={(e) => setOverlays({ ...overlays, [id]: e.target.checked })}
              />
              {label}
            </label>
          ))}
        </fieldset>
        {run && (
          <>
            <FlightPanel run={run} at={scrub} />
            <Telemetry run={run} at={scrub} />
            <LivePlot run={run} at={scrub} />
            <section aria-label="Replay" className="flex flex-col gap-2 text-sm">
              <h3 className="font-semibold text-stone-200">Replay</h3>
              <label className="flex flex-col gap-1 text-xs text-stone-400">
                Timeline: {((scrub ?? latest) / 1000).toFixed(2)} s
                <input
                  type="range"
                  min={first}
                  max={Math.max(first, latest)}
                  step={16}
                  value={scrub ?? latest}
                  aria-valuetext={`${((scrub ?? latest) / 1000).toFixed(2)} seconds`}
                  onChange={(e) => {
                    const v = Number(e.target.value);
                    setScrub(v >= latest ? undefined : v);
                  }}
                  data-testid="timeline"
                />
              </label>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={scrub === undefined}
                  onClick={() => setScrub(undefined)}
                  className="rounded-md border border-stone-600 px-2 py-0.5 disabled:opacity-50"
                >
                  Live
                </button>
                <button
                  type="button"
                  disabled={replay === "running"}
                  data-testid="replay-check"
                  onClick={() => {
                    setReplay("running");
                    void run.replay().then(setReplay);
                  }}
                  className="rounded-md border border-stone-600 px-2 py-0.5 disabled:opacity-50"
                >
                  Check replay
                </button>
              </div>
              {replay && (
                <p
                  role="status"
                  data-testid="replay-result"
                  data-match={replay !== "running" && replay.liveHash === replay.replayHash}
                >
                  {replay === "running"
                    ? "Re-running the recorded inputs…"
                    : replay.liveHash === replay.replayHash
                      ? `Replayed ${replay.steps} steps from ${replay.inputs} recorded inputs: same trajectory (hash ${replay.liveHash.toString(16)}).`
                      : `Replay differs: hash ${replay.replayHash.toString(16)}, live ${replay.liveHash.toString(16)}.`}
                </p>
              )}
            </section>
          </>
        )}
        {cloning && <CloningPanel running={running} />}
        {competition && code !== undefined && <SubmitPanel competition={competition} code={code} />}
        <Transmitter receivers={receivers} send={sendInput} focusTarget={panel} />
      </aside>
    </div>
  );
}
