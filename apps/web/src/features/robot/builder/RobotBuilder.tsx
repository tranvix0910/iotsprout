"use client";
import { MECH_PARTS, parseRobotSpec, type MechPart, type RobotSpec } from "@iotsprout/robot";
import type { Part } from "@iotsprout/circuit";
import dynamic from "next/dynamic";
import { useMemo, useState } from "react";
import { SceneBoundary, hasWebGL } from "../webgl";
import {
  SENSOR_KINDS,
  addPart,
  emptyRobot,
  findPart,
  linkPart,
  linkSensor,
  movePart,
  removePart,
  rotatePart,
  setJoint,
  snapsOf,
  stats,
  wireInputs,
  withBattery,
} from "./edit";

const BuilderScene = dynamic(() => import("./BuilderScene"), {
  ssr: false,
  loading: () => <p className="p-4 text-stone-400">Loading the 3D view…</p>,
});

/** Catalog groups the palette shows, in build order. */
const GROUPS: [string, string][] = [
  ["chassis", "Chassis"],
  ["motor", "Motors"],
  ["wheel", "Wheels"],
  ["servo", "Servos"],
  ["stepper", "Steppers"],
  ["power", "Batteries"],
  ["electronics", "Boards and drivers"],
  ["mount", "Sensors and mounts"],
  ["structure", "Structure"],
  ["gripper", "Grippers"],
  ["linear", "Linear axes"],
  ["frame", "Frames"],
  ["propulsion", "Propulsion"],
  ["aero", "Wings and surfaces"],
  ["marine", "Marine"],
];

/** Circuit parts a robot part can link to, by what the robot part is. */
const DRIVERS = new Set(["l298n", "l293d", "tb6612", "pca9685", "a4988", "uln2003-stepper", "esc"]);
const ACTUATORS = new Set(["dc-motor", "servo"]);

const fmt = (v: number, d = 0) => (Number.isFinite(v) ? v.toFixed(d) : "∞");

/**
 * The Robot Builder (T15.8): build a robot from catalog parts in 3D. Drag a part from the
 * palette onto a yellow snap point (or anywhere to place it free), select a part to move,
 * turn, link it to a circuit part or remove it, adjust joints, and read the spec panel.
 * Every change goes to the project (undo works), so the robot saves and runs with it.
 */
export default function RobotBuilder({
  robot: raw,
  circuit,
  onChange,
}: {
  robot: unknown;
  /** The project's circuit parts, for linking. */
  circuit: Part[];
  onChange(robot: RobotSpec): void;
}) {
  const robot = useMemo(() => {
    try {
      return parseRobotSpec(raw);
    } catch {
      return undefined;
    }
  }, [raw]);
  const [selected, setSelected] = useState<string>();
  const [dragging, setDragging] = useState<string>();
  const [armed, setArmed] = useState<string>();
  const [error, setError] = useState<string>();
  const [filter, setFilter] = useState("");
  const [webgl] = useState(() => typeof window !== "undefined" && hasWebGL());
  const [lost, setLost] = useState(false);

  if (!robot)
    return (
      <div className="p-6" data-testid="robot-builder">
        <p className="text-stone-300">This project has no robot yet.</p>
        <button
          type="button"
          data-testid="builder-new"
          onClick={() => onChange(emptyRobot())}
          className="mt-3 rounded-md border border-sprout px-3 py-1 text-stone-100"
        >
          Start a new robot
        </button>
      </div>
    );

  const apply = (fn: () => RobotSpec) => {
    try {
      onChange(wireInputs(withBattery(fn())));
      setError(undefined);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  };
  const place = (
    part: string,
    onto?: { part: string; snap: string },
    at?: [number, number, number],
  ) =>
    apply(() => {
      const r = addPart(robot, { part, onto, at });
      setSelected(r.id);
      return r.robot;
    });
  const pending = dragging ?? armed;
  const sel = selected ? findPart(robot, selected) : undefined;
  const def = sel && MECH_PARTS[sel.part.part];
  const s = stats(robot);
  const lowerFilter = filter.trim().toLowerCase();

  return (
    <div
      className="flex min-h-0 flex-1 flex-col overflow-y-auto @5xl:flex-row @5xl:overflow-visible"
      data-testid="robot-builder"
    >
      <aside
        aria-label="Mechanical parts"
        className="flex max-h-64 shrink-0 flex-col gap-2 overflow-y-auto border-b border-stone-800 p-3 text-sm @5xl:max-h-none @5xl:w-60 @5xl:border-r @5xl:border-b-0"
      >
        <label className="flex flex-col gap-1 text-xs text-stone-400">
          Find a part
          <input
            type="search"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            className="rounded-md border border-stone-700 bg-stone-900 px-2 py-1 text-stone-100"
          />
        </label>
        <p className="text-xs text-stone-400">
          Drag a part onto a yellow snap point, or click it and then click a snap point.
        </p>
        {GROUPS.map(([cat, title]) => {
          const parts = Object.values(MECH_PARTS).filter(
            (p) =>
              p.category === cat &&
              (!lowerFilter || `${p.name} ${p.id}`.toLowerCase().includes(lowerFilter)),
          );
          if (!parts.length) return null;
          return (
            <details key={cat} open={cat === "chassis" || !!lowerFilter}>
              <summary className="cursor-pointer font-semibold text-stone-200">{title}</summary>
              <ul className="mt-1 flex flex-col gap-0.5">
                {parts.map((p) => (
                  <li key={p.id}>
                    <PaletteItem
                      part={p}
                      armed={armed === p.id}
                      onArm={() => setArmed(armed === p.id ? undefined : p.id)}
                      onDrag={setDragging}
                    />
                  </li>
                ))}
              </ul>
            </details>
          );
        })}
      </aside>

      <div
        className="relative min-h-[50vh] min-w-0 flex-1 @5xl:min-h-0"
        onDragOver={(e) => e.preventDefault()}
      >
        {!webgl || lost ? (
          <p className="p-4 text-amber-300" role="status" data-testid="builder-no-webgl">
            {lost ? "The 3D preview stopped (WebGL context lost)." : "This browser has no WebGL."}{" "}
            Build the robot with the part list and the attach list; the 3D preview is off.
          </p>
        ) : (
          <SceneBoundary
            fallback={
              <p className="p-4 text-amber-300" role="status" data-testid="builder-no-webgl">
                The 3D preview could not start. Build the robot with the part list and the attach
                list.
              </p>
            }
          >
            <BuilderScene
              onContextLost={() => setLost(true)}
              robot={robot}
              selected={selected}
              dragging={pending !== undefined}
              onSelect={(id) => !pending && setSelected(id)}
              onDropSnap={(part, snap) => {
                if (!pending) return;
                place(pending, { part, snap });
                setDragging(undefined);
                setArmed(undefined);
              }}
              onDropFree={(at) => {
                if (!pending) return;
                place(pending, undefined, at);
                setDragging(undefined);
                setArmed(undefined);
              }}
            />
          </SceneBoundary>
        )}
        {pending && (
          <p className="absolute top-2 left-2 rounded bg-stone-900/85 px-2 py-1 text-xs text-amber-300">
            Placing {MECH_PARTS[pending]?.name}: click a yellow snap point, or the floor to place it
            free.{" "}
            <button type="button" className="underline" onClick={() => setArmed(undefined)}>
              Cancel
            </button>
          </p>
        )}
        {error && (
          <p
            role="alert"
            className="absolute bottom-2 left-2 rounded bg-red-950/90 px-2 py-1 text-xs text-red-200"
          >
            {error}
          </p>
        )}
      </div>

      <aside
        aria-label="Robot details"
        className="flex shrink-0 flex-col gap-4 overflow-y-auto border-t border-stone-800 p-3 text-sm @5xl:w-80 @5xl:border-t-0 @5xl:border-l"
      >
        <section aria-label="Robot specs" data-testid="robot-stats" className="flex flex-col gap-1">
          <h3 className="font-semibold text-stone-200">{robot.name ?? "Robot"}</h3>
          <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5 text-stone-300">
            <dt className="text-stone-400">Mass</dt>
            <dd data-stat="mass">{fmt(s.mass * 1000)} g</dd>
            <dt className="text-stone-400">Parts</dt>
            <dd data-stat="parts">{robot.bodies.reduce((n, b) => n + b.parts.length, 0)}</dd>
            <dt className="text-stone-400">Battery</dt>
            <dd data-stat="volts">
              {s.volts ? `${fmt(s.volts, 1)} V, ${fmt(s.energyWh, 1)} Wh usable` : "none"}
            </dd>
            {s.maxThrust > 0 && (
              <>
                <dt className="text-stone-400">Thrust-to-weight</dt>
                <dd data-stat="twr" className={s.lowThrust ? "text-amber-300" : ""}>
                  {fmt(s.thrustToWeight, 2)}
                </dd>
              </>
            )}
            <dt className="text-stone-400">{s.mode === "hover" ? "Flight time" : "Run time"}</dt>
            <dd data-stat="minutes">
              {s.mode === "idle"
                ? "nothing draws power"
                : `${fmt(s.minutes, 1)} min at ${fmt(s.current, 2)} A`}
            </dd>
          </dl>
          {s.lowThrust && (
            <p role="status" data-testid="twr-warning" className="text-xs text-amber-300">
              Thrust-to-weight is below 2: it may lift off, but it cannot climb or manoeuvre well.
              Use bigger props or motors, or make it lighter.
            </p>
          )}
          <details className="text-xs text-stone-400">
            <summary className="cursor-pointer">How these are estimated</summary>
            <ul className="mt-1 list-disc pl-4">
              {s.notes.map((n) => (
                <li key={n}>{n}</li>
              ))}
            </ul>
          </details>
        </section>

        {pending && (
          <section
            aria-label="Attach the new part"
            className="flex flex-col gap-2"
            data-testid="attach"
          >
            <h3 className="font-semibold text-stone-200">Attach {MECH_PARTS[pending]?.name}</h3>
            <ul className="flex flex-col gap-0.5">
              {robot.bodies
                .flatMap((b) => b.parts)
                .flatMap((p) =>
                  snapsOf(robot, p.id)
                    .filter((x) => !x.used)
                    .map((x) => (
                      <li key={`${p.id}:${x.id}`}>
                        <button
                          type="button"
                          data-snap={`${p.id}:${x.id}`}
                          onClick={() => {
                            place(pending, { part: p.id, snap: x.id });
                            setArmed(undefined);
                          }}
                          className="w-full rounded px-1.5 py-0.5 text-left text-stone-300 hover:bg-stone-800"
                        >
                          {p.id} · {x.id} <span className="text-xs text-stone-400">({x.kind})</span>
                        </button>
                      </li>
                    )),
                )}
            </ul>
            <button
              type="button"
              data-snap="free"
              onClick={() => {
                place(pending, undefined, [0, 0, 0]);
                setArmed(undefined);
              }}
              className="self-start rounded-md border border-stone-600 px-2 py-0.5"
            >
              Place it free at the centre
            </button>
          </section>
        )}

        {robot.bodies.some((b) => b.parts.length > 0) && (
          <section aria-label="Parts on the robot" className="flex flex-col gap-1">
            <h3 className="font-semibold text-stone-200">On the robot</h3>
            <ul className="flex flex-wrap gap-1">
              {robot.bodies
                .flatMap((b) => b.parts)
                .map((p) => (
                  <li key={p.id}>
                    <button
                      type="button"
                      data-robot-part={p.id}
                      aria-pressed={selected === p.id}
                      onClick={() => setSelected(selected === p.id ? undefined : p.id)}
                      className={`rounded border px-1.5 py-0.5 font-mono text-xs ${selected === p.id ? "border-sprout text-stone-100" : "border-stone-700 text-stone-400"}`}
                    >
                      {p.id}
                    </button>
                  </li>
                ))}
            </ul>
          </section>
        )}

        {sel && def ? (
          <PartInspector
            key={sel.part.id}
            robot={robot}
            id={sel.part.id}
            def={def}
            circuit={circuit}
            apply={apply}
            onRemoved={() => setSelected(undefined)}
          />
        ) : (
          <p className="text-stone-400">
            Select a part to move it, turn it or link it to the circuit.
          </p>
        )}

        {robot.joints.length > 0 && (
          <section aria-label="Joints" className="flex flex-col gap-2">
            <h3 className="font-semibold text-stone-200">Joints</h3>
            {robot.joints.map((j) => (
              <fieldset
                key={j.id}
                className="rounded-md border border-stone-800 p-2"
                data-joint={j.id}
              >
                <legend className="px-1 text-stone-300">{j.id}</legend>
                <label className="flex items-center gap-2 text-xs text-stone-400">
                  Type
                  <select
                    value={j.type}
                    disabled={!!j.drive}
                    onChange={(e) =>
                      apply(() => setJoint(robot, j.id, { type: e.target.value as typeof j.type }))
                    }
                    className="rounded border border-stone-700 bg-stone-900 px-1 text-stone-100"
                  >
                    {(["revolute", "prismatic", "ball", "fixed"] as const).map((t) => (
                      <option key={t}>{t}</option>
                    ))}
                  </select>
                </label>
                <p className="text-xs text-stone-400">
                  {j.parent} → {j.child}
                  {j.drive?.motor && `, driven by ${j.drive.motor}`}
                  {j.drive?.input && ` (input ${j.drive.input})`}
                </p>
                {j.type === "revolute" && (
                  <label className="mt-1 flex items-center gap-2 text-xs text-stone-400">
                    <input
                      type="checkbox"
                      checked={!!j.limits}
                      onChange={(e) =>
                        apply(() =>
                          setJoint(robot, j.id, {
                            limits: e.target.checked ? [-90, 90] : undefined,
                          }),
                        )
                      }
                    />
                    Limit to ±90°
                  </label>
                )}
              </fieldset>
            ))}
          </section>
        )}
      </aside>
    </div>
  );
}

function PaletteItem({
  part,
  armed,
  onArm,
  onDrag,
}: {
  part: MechPart;
  armed: boolean;
  onArm(): void;
  onDrag(id: string | undefined): void;
}) {
  return (
    <button
      type="button"
      draggable
      data-mech={part.id}
      aria-pressed={armed}
      onClick={onArm}
      onDragStart={(e) => {
        e.dataTransfer.setData("text/plain", part.id);
        onDrag(part.id);
      }}
      onDragEnd={() => onDrag(undefined)}
      className={`w-full rounded px-1.5 py-0.5 text-left ${armed ? "bg-sprout/20 text-stone-100" : "text-stone-300 hover:bg-stone-800"}`}
      title={part.source}
    >
      {part.name}
      <span className="ml-1 text-xs text-stone-400">{Math.round(part.mass * 1000)} g</span>
    </button>
  );
}

function PartInspector({
  robot,
  id,
  def,
  circuit,
  apply,
  onRemoved,
}: {
  robot: RobotSpec;
  id: string;
  def: MechPart;
  circuit: Part[];
  apply(fn: () => RobotSpec): void;
  onRemoved(): void;
}) {
  const { part } = findPart(robot, id)!;
  const free = !part.mount;
  const isMotor = !!(def.motor || def.servo || def.stepper || def.brushless);
  const isSensor = def.snaps.some((s) => s.kind === "sensor") && def.category === "mount";
  const step = 0.005;
  const nudge = (axis: 0 | 1 | 2, d: number) =>
    apply(() => {
      const at = [...part.at] as [number, number, number];
      at[axis] = Math.round((at[axis] + d) * 1e4) / 1e4;
      return movePart(robot, id, at);
    });
  const used = snapsOf(robot, id).filter((s) => s.used).length;
  return (
    <section
      aria-label="Selected part"
      data-testid="part-inspector"
      data-selected={id}
      className="flex flex-col gap-2"
    >
      <h3 className="font-semibold text-stone-200">
        {def.name} <span className="font-mono text-xs text-stone-400">{id}</span>
      </h3>
      <p className="text-xs text-stone-400">
        {Math.round(def.mass * 1000)} g · {def.size.map((v) => Math.round(v * 1000)).join(" × ")} mm
        {part.mount ? ` · snapped to ${part.mount.to} (${part.mount.onto})` : " · free"}
        {used > 0 && ` · ${used} part${used > 1 ? "s" : ""} on it`}
      </p>
      {free && (
        <div className="flex flex-col gap-1 text-xs text-stone-400" role="group" aria-label="Move">
          Move (5 mm steps)
          {(["x (forward)", "y (up)", "z (right)"] as const).map((label, axis) => (
            <div key={label} className="flex items-center gap-1">
              <span className="w-20">{label}</span>
              <button
                type="button"
                aria-label={`Move ${label} minus`}
                onClick={() => nudge(axis as 0 | 1 | 2, -step)}
                className="rounded border border-stone-700 px-1.5"
              >
                −
              </button>
              <span className="w-14 text-center font-mono text-stone-200">
                {(part.at[axis]! * 1000).toFixed(0)} mm
              </span>
              <button
                type="button"
                aria-label={`Move ${label} plus`}
                onClick={() => nudge(axis as 0 | 1 | 2, step)}
                className="rounded border border-stone-700 px-1.5"
              >
                +
              </button>
            </div>
          ))}
        </div>
      )}
      <div
        className="flex flex-wrap items-center gap-1 text-xs text-stone-400"
        role="group"
        aria-label="Rotate"
      >
        Turn 90° about
        {(["x", "y", "z"] as const).map((a, axis) => (
          <button
            key={a}
            type="button"
            onClick={() => apply(() => rotatePart(robot, id, axis as 0 | 1 | 2, 90))}
            className="rounded border border-stone-700 px-1.5 text-stone-200"
          >
            {a}
          </button>
        ))}
        <span className="font-mono">({part.rot.join(", ")})</span>
      </div>
      {isMotor && (
        <label className="flex flex-col gap-1 text-xs text-stone-400">
          Driven from the circuit by
          <select
            data-testid="link-motor"
            value={
              part.link?.driver
                ? `${part.link.driver}:${part.link.channel ?? ""}`
                : (part.link?.motor ?? "")
            }
            onChange={(e) => {
              const v = e.target.value;
              if (!v) return apply(() => linkPart(robot, id, undefined));
              const [driver, channel] = v.split(":");
              const c = circuit.find((p) => p.id === driver)!;
              apply(() =>
                linkPart(
                  robot,
                  id,
                  DRIVERS.has(c.type)
                    ? { driver, channel: channel || undefined }
                    : { motor: driver },
                ),
              );
            }}
            className="rounded border border-stone-700 bg-stone-900 px-1 py-0.5 text-stone-100"
          >
            <option value="">nothing (not linked)</option>
            {circuit.flatMap((c) => {
              if (c.type === "l298n" || c.type === "l293d" || c.type === "tb6612")
                return ["A", "B"].map((ch) => (
                  <option key={`${c.id}:${ch}`} value={`${c.id}:${ch}`}>
                    {c.id} channel {ch}
                  </option>
                ));
              if (c.type === "pca9685")
                return Array.from({ length: 16 }, (_, ch) => (
                  <option key={`${c.id}:${ch}`} value={`${c.id}:${ch}`}>
                    {c.id} output {ch}
                  </option>
                ));
              if (DRIVERS.has(c.type) || ACTUATORS.has(c.type))
                return [
                  <option key={c.id} value={`${c.id}:`}>
                    {c.id} ({c.type})
                  </option>,
                ];
              return [];
            })}
          </select>
        </label>
      )}
      {isSensor && (
        <label className="flex flex-col gap-1 text-xs text-stone-400">
          Feeds the circuit part
          <select
            data-testid="link-sensor"
            value={part.link?.sensor ?? ""}
            onChange={(e) => {
              const c = circuit.find((p) => p.id === e.target.value);
              apply(() => linkSensor(robot, id, c && { id: c.id, type: c.type }));
            }}
            className="rounded border border-stone-700 bg-stone-900 px-1 py-0.5 text-stone-100"
          >
            <option value="">nothing (not linked)</option>
            {circuit
              .filter((c) => SENSOR_KINDS[c.type])
              .map((c) => (
                <option key={c.id} value={c.id}>
                  {c.id} ({c.type})
                </option>
              ))}
          </select>
        </label>
      )}
      <button
        type="button"
        onClick={() => {
          apply(() => removePart(robot, id));
          onRemoved();
        }}
        className="self-start rounded-md border border-red-800 px-2 py-0.5 text-red-300"
      >
        Remove {id}
        {used > 0 && " and what is on it"}
      </button>
    </section>
  );
}
