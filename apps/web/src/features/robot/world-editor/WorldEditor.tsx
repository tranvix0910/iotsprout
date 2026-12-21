"use client";
import { linePoints, rampCorners, worldSpec, type WorldSpec } from "@iotsprout/world/spec";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  SAMPLE_WORLDS,
  move,
  place,
  pointsNeeded,
  remove,
  setScript,
  setTerrain,
  setWind,
  type Selected,
  type Tool,
} from "./edit";

type EditorTool = Tool | "select";

const TOOLS: [EditorTool, string, string][] = [
  [
    "line",
    "Line",
    "Click points along the line, then Finish line. It is drawn as a smooth spline.",
  ],
  ["wall", "Wall", "Click where the wall starts, then where it ends."],
  ["obstacle", "Obstacle", "Click to place a fixed box."],
  ["movable", "Cube", "Click to place a cube the robot can push or pick up."],
  ["goal", "Goal zone", "Click the centre of a goal zone."],
  ["ramp", "Ramp", "Click the centre of a ramp to drive up."],
  ["gate", "Gate", "Click the centre of a gate to drive or fly through."],
  ["light", "Traffic light", "Click to place a traffic light (red 5 s, green 4 s, yellow 1 s)."],
  ["sign", "Sign", "Click to place a stop sign."],
  ["water", "Water", "Click two corners of a water area."],
  ["spawn", "Start", "Click where the robot starts."],
  ["select", "Select", "Click an item to select it; click again elsewhere to move it there."],
];

/**
 * The World Editor (T15.9): the sandbox from above. Pick a tool and click the floor to draw
 * lines, place walls, obstacles, cubes, goal zones, ramps, gates, traffic lights and signs,
 * water and the start point; change the terrain and wind; or start from a sample world. Every
 * change goes to the project, so the world saves with it and the robot runs in it.
 */
export default function WorldEditor({
  world: raw,
  onChange,
}: {
  world: unknown;
  onChange(world: WorldSpec): void;
}) {
  const parsed = useMemo(() => worldSpec.safeParse(raw ?? { version: 1 }), [raw]);
  const world = parsed.success ? parsed.data : worldSpec.parse({ version: 1 });
  const [tool, setTool] = useState<EditorTool>("line");
  const [points, setPoints] = useState<[number, number][]>([]);
  const [selected, setSelected] = useState<Selected>();
  const [error, setError] = useState<string>();
  const [script, setScriptText] = useState("");
  // The keyboard path: a typed floor point stands in for a click.
  const [cursor, setCursor] = useState<[number, number]>([0, 0]);
  const canvas = useRef<HTMLCanvasElement>(null);

  const apply = (fn: () => WorldSpec) => {
    try {
      onChange(fn());
      setError(undefined);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  };

  const [sx, sz] = world.floor.size;
  useEffect(() => {
    const el = canvas.current;
    const ctx = el?.getContext("2d");
    if (!el || !ctx) return;
    const dpr = devicePixelRatio;
    el.width = el.clientWidth * dpr;
    el.height = el.clientHeight * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const { k, ox, oz } = viewOf(el, sx, sz);
    const X = (x: number) => ox + x * k,
      Z = (z: number) => oz + z * k;
    ctx.fillStyle = "#1c1917";
    ctx.fillRect(0, 0, el.clientWidth, el.clientHeight);
    ctx.fillStyle = world.floor.kind === "heightfield" ? "#cbbf9a" : world.floor.color;
    ctx.fillRect(X(-sx / 2), Z(-sz / 2), sx * k, sz * k);
    // A 10 cm grid.
    ctx.strokeStyle = "#00000014";
    ctx.lineWidth = 1;
    for (let x = -sx / 2; x <= sx / 2 + 1e-9; x += 0.1) {
      ctx.beginPath();
      ctx.moveTo(X(x), Z(-sz / 2));
      ctx.lineTo(X(x), Z(sz / 2));
      ctx.stroke();
    }
    for (let z = -sz / 2; z <= sz / 2 + 1e-9; z += 0.1) {
      ctx.beginPath();
      ctx.moveTo(X(-sx / 2), Z(z));
      ctx.lineTo(X(sx / 2), Z(z));
      ctx.stroke();
    }
    const isSel = (kind: Selected["kind"], i: number) =>
      selected?.kind === kind && selected.index === i;
    const outline = (on: boolean) => {
      ctx.strokeStyle = on ? "#4ade80" : "transparent";
      ctx.lineWidth = 2;
    };
    if (world.water) {
      ctx.fillStyle = "#2b6cb066";
      const [a, b] = world.water.area ?? [
        [-sx / 2, -sz / 2],
        [sx / 2, sz / 2],
      ];
      ctx.fillRect(
        X(Math.min(a[0], b[0])),
        Z(Math.min(a[1], b[1])),
        Math.abs(b[0] - a[0]) * k,
        Math.abs(b[1] - a[1]) * k,
      );
    }
    world.goals.forEach((g, i) => {
      ctx.fillStyle = g.color + "66";
      ctx.beginPath();
      if (g.halfSize)
        ctx.rect(
          X(g.center[0] - g.halfSize[0]),
          Z(g.center[1] - g.halfSize[1]),
          g.halfSize[0] * 2 * k,
          g.halfSize[1] * 2 * k,
        );
      else ctx.arc(X(g.center[0]), Z(g.center[1]), (g.radius ?? 0.1) * k, 0, Math.PI * 2);
      ctx.fill();
      outline(isSel("goals", i));
      ctx.stroke();
      ctx.fillStyle = "#14532d";
      ctx.font = "11px sans-serif";
      ctx.fillText(g.id, X(g.center[0]) - 12, Z(g.center[1]) + 4);
    });
    world.ramps.forEach((r, i) => {
      const c = rampCorners(r);
      ctx.fillStyle = r.color;
      ctx.beginPath();
      for (const [j, p] of [c[0]!, c[2]!, c[3]!, c[1]!].entries())
        (j ? ctx.lineTo : ctx.moveTo).call(ctx, X(p[0]), Z(p[2]));
      ctx.closePath();
      ctx.fill();
      outline(isSel("ramps", i));
      ctx.stroke();
    });
    ctx.lineCap = "round";
    world.floor.lines.forEach((l, i) => {
      const pts = linePoints(l);
      ctx.strokeStyle = isSel("lines", i) ? "#16a34a" : l.color;
      ctx.lineWidth = Math.max(2, l.width * k);
      ctx.beginPath();
      pts.forEach(([x, z], j) => (j ? ctx.lineTo(X(x), Z(z)) : ctx.moveTo(X(x), Z(z))));
      ctx.stroke();
    });
    world.walls.forEach((w, i) => {
      ctx.strokeStyle = isSel("walls", i) ? "#4ade80" : w.color;
      ctx.lineWidth = Math.max(3, w.thickness * k);
      ctx.beginPath();
      ctx.moveTo(X(w.from[0]), Z(w.from[1]));
      ctx.lineTo(X(w.to[0]), Z(w.to[1]));
      ctx.stroke();
    });
    const square = (x: number, z: number, r: number, color: string, on: boolean) => {
      ctx.fillStyle = color;
      ctx.fillRect(X(x - r), Z(z - r), 2 * r * k, 2 * r * k);
      outline(on);
      ctx.strokeRect(X(x - r), Z(z - r), 2 * r * k, 2 * r * k);
    };
    world.obstacles.forEach((o, i) =>
      square(
        o.position[0],
        o.position[2],
        o.shape === "box" ? Math.max(o.size[0], o.size[2]) / 2 : o.radius,
        o.color,
        isSel("obstacles", i),
      ),
    );
    world.movables.forEach((o, i) =>
      square(
        o.position[0],
        o.position[2],
        o.shape === "box" ? Math.max(o.size[0], o.size[2]) / 2 : o.radius,
        o.color,
        isSel("movables", i),
      ),
    );
    world.gates.forEach((g, i) => {
      const h = (g.heading * Math.PI) / 180;
      const dx = Math.sin(h) * (g.width / 2),
        dz = Math.cos(h) * (g.width / 2);
      ctx.strokeStyle = isSel("gates", i) ? "#4ade80" : g.color;
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(X(g.center[0] - dx), Z(g.center[1] - dz));
      ctx.lineTo(X(g.center[0] + dx), Z(g.center[1] + dz));
      ctx.stroke();
    });
    world.signals.forEach((s, i) => {
      ctx.fillStyle = s.script[0]!.color;
      ctx.beginPath();
      ctx.arc(X(s.position[0]), Z(s.position[1]), 6, 0, Math.PI * 2);
      ctx.fill();
      outline(isSel("signals", i));
      ctx.stroke();
    });
    // The start: an arrow facing the spawn heading.
    const [px, pz] = world.spawn.position;
    const a = (-world.spawn.heading * Math.PI) / 180;
    ctx.save();
    ctx.translate(X(px), Z(pz));
    ctx.rotate(a);
    ctx.fillStyle = "#16a34a";
    ctx.beginPath();
    ctx.moveTo(12, 0);
    ctx.lineTo(-8, 7);
    ctx.lineTo(-8, -7);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
    // The points of a line or wall being drawn.
    ctx.fillStyle = "#f97316";
    for (const [x, z] of points) {
      ctx.beginPath();
      ctx.arc(X(x), Z(z), 4, 0, Math.PI * 2);
      ctx.fill();
    }
  }, [world, points, selected, sx, sz]);

  /** The item under a floor point, for selecting. */
  const pick = (x: number, z: number): Selected | undefined => {
    const near = (ax: number, az: number, r: number) => Math.hypot(x - ax, z - az) <= r;
    for (const [i, s] of world.signals.entries())
      if (near(s.position[0], s.position[1], 0.06)) return { kind: "signals", index: i };
    for (const [i, o] of world.movables.entries())
      if (near(o.position[0], o.position[2], 0.08)) return { kind: "movables", index: i };
    for (const [i, o] of world.obstacles.entries())
      if (near(o.position[0], o.position[2], 0.12)) return { kind: "obstacles", index: i };
    for (const [i, g] of world.gates.entries())
      if (near(g.center[0], g.center[1], g.width / 2)) return { kind: "gates", index: i };
    for (const [i, g] of world.goals.entries())
      if (near(g.center[0], g.center[1], g.radius ?? Math.max(...(g.halfSize ?? [0.1, 0.1]))))
        return { kind: "goals", index: i };
    for (const [i, r] of world.ramps.entries())
      if (near(r.position[0], r.position[1], Math.max(r.length, r.width) / 2))
        return { kind: "ramps", index: i };
    for (const [i, w] of world.walls.entries()) {
      const dx = w.to[0] - w.from[0],
        dz = w.to[1] - w.from[1];
      const t = Math.max(
        0,
        Math.min(1, ((x - w.from[0]) * dx + (z - w.from[1]) * dz) / (dx * dx + dz * dz || 1)),
      );
      if (near(w.from[0] + t * dx, w.from[1] + t * dz, 0.04)) return { kind: "walls", index: i };
    }
    for (const [i, l] of world.floor.lines.entries())
      if (linePoints(l).some(([lx, lz]) => near(lx, lz, 0.05))) return { kind: "lines", index: i };
    return undefined;
  };

  const onClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const el = canvas.current!;
    const r = el.getBoundingClientRect();
    const { k, ox, oz } = viewOf(el, sx, sz);
    const round = (v: number) => Math.round(v * 100) / 100;
    const p: [number, number] = [
      round((e.clientX - r.left - ox) / k),
      round((e.clientY - r.top - oz) / k),
    ];
    at(p);
  };

  const choose = (hit: Selected) => {
    setSelected(hit);
    const s = hit.kind === "signals" ? world.signals[hit.index]! : undefined;
    setScriptText(
      s ? s.script.map((ph) => `${colorName(ph.color)} ${ph.ms / 1000}`).join(", ") : "",
    );
  };

  /** A floor point picked by the mouse or typed in: place with the tool, or select and move. */
  const at = (p: [number, number]) => {
    if (Math.abs(p[0]) > sx / 2 || Math.abs(p[1]) > sz / 2) return;
    if (tool === "select") {
      const hit = pick(...p);
      if (hit) choose(hit);
      else if (selected) apply(() => move(world, selected, p));
      return;
    }
    const next = [...points, p];
    if (next.length >= pointsNeeded(tool)) {
      apply(() => place(world, tool, next));
      setPoints([]);
    } else setPoints(next);
  };

  const help = TOOLS.find(([id]) => id === tool)?.[2];
  const items = itemsOf(world);
  return (
    <div
      className="flex min-h-0 flex-1 flex-col overflow-y-auto @5xl:flex-row @5xl:overflow-visible"
      data-testid="world-editor"
    >
      <div className="relative min-h-[50vh] min-w-0 flex-1 @5xl:min-h-0">
        <canvas
          ref={canvas}
          data-testid="world-canvas"
          data-size={`${sx} ${sz}`}
          onClick={onClick}
          role="img"
          aria-label={`Sandbox floor seen from above, ${sx} by ${sz} m. ${help ?? ""}`}
          className="h-full w-full cursor-crosshair"
        />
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
        aria-label="World tools"
        className="flex shrink-0 flex-col gap-4 overflow-y-auto border-t border-stone-800 p-3 text-sm @5xl:w-80 @5xl:border-t-0 @5xl:border-l"
      >
        <label className="flex flex-col gap-1 text-xs text-stone-400">
          Start from a sample world
          <select
            data-testid="sample-world"
            value=""
            onChange={(e) => {
              const s = SAMPLE_WORLDS.find((w) => w.id === e.target.value);
              if (s && window.confirm(`Replace this world with "${s.title}"?`))
                apply(() => worldSpec.parse(s.make()));
            }}
            className="rounded-md border border-stone-700 bg-stone-900 px-2 py-1 text-stone-100"
          >
            <option value="">Choose…</option>
            {SAMPLE_WORLDS.map((w) => (
              <option key={w.id} value={w.id}>
                {w.title}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-xs text-stone-400">
          Name
          <input
            value={world.name}
            maxLength={100}
            onChange={(e) => apply(() => worldSpec.parse({ ...world, name: e.target.value }))}
            className="rounded-md border border-stone-700 bg-stone-900 px-2 py-1 text-stone-100"
          />
        </label>
        <fieldset className="flex flex-col gap-1">
          <legend className="mb-1 font-semibold text-stone-200">Tools</legend>
          <div className="flex flex-wrap gap-1" role="radiogroup" aria-label="Tool">
            {TOOLS.map(([id, label]) => (
              <label
                key={id}
                className={`cursor-pointer rounded-md border px-2 py-0.5 ${tool === id ? "border-sprout text-stone-100" : "border-stone-700 text-stone-400"} has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-sprout`}
              >
                <input
                  type="radio"
                  name="world-tool"
                  className="sr-only"
                  checked={tool === id}
                  onChange={() => {
                    setTool(id);
                    setPoints([]);
                  }}
                />
                {label}
              </label>
            ))}
          </div>
          <p className="text-xs text-stone-400">{help}</p>
          {tool !== "select" && (
            <div
              role="group"
              aria-label="Place by coordinates"
              className="flex flex-wrap items-end gap-2 text-xs text-stone-400"
            >
              {(["x", "z"] as const).map((axis, i) => (
                <label key={axis} className="flex flex-col gap-0.5">
                  {axis} (m)
                  <input
                    type="number"
                    step={0.05}
                    min={-(i ? sz : sx) / 2}
                    max={(i ? sz : sx) / 2}
                    value={cursor[i]}
                    data-testid={`world-cursor-${axis}`}
                    onChange={(e) => {
                      const v = Number(e.target.value) || 0;
                      setCursor(i ? [cursor[0], v] : [v, cursor[1]]);
                    }}
                    className="w-20 rounded border border-stone-700 bg-stone-900 px-1 text-stone-100"
                  />
                </label>
              ))}
              <button
                type="button"
                data-testid="world-add-point"
                onClick={() => at(cursor)}
                className="rounded-md border border-stone-600 px-2 py-0.5 text-stone-200"
              >
                {pointsNeeded(tool) === 1 ? "Place here" : "Add this point"}
              </button>
            </div>
          )}
          {tool === "line" && (
            <div className="flex gap-2">
              <button
                type="button"
                disabled={points.length < 2}
                onClick={() => {
                  apply(() => place(world, "line", points));
                  setPoints([]);
                }}
                className="rounded-md border border-stone-600 px-2 py-0.5 disabled:opacity-50"
              >
                Finish line ({points.length} points)
              </button>
              <button
                type="button"
                disabled={!points.length}
                onClick={() => setPoints([])}
                className="rounded-md border border-stone-600 px-2 py-0.5 disabled:opacity-50"
              >
                Clear
              </button>
            </div>
          )}
        </fieldset>
        {items.length > 0 && (
          <section aria-label="Items" className="flex flex-col gap-1">
            <h3 className="font-semibold text-stone-200">Items</h3>
            <ul className="flex flex-wrap gap-1" data-testid="world-items">
              {items.map((it) => {
                const on = selected?.kind === it.kind && selected.index === it.index;
                return (
                  <li key={`${it.kind}-${it.index}`}>
                    <button
                      type="button"
                      aria-pressed={on}
                      onClick={() => {
                        setTool("select");
                        setPoints([]);
                        choose(it);
                      }}
                      className={`rounded border px-1.5 py-0.5 text-xs ${on ? "border-sprout text-stone-100" : "border-stone-700 text-stone-400"}`}
                    >
                      {itemName(it)}
                    </button>
                  </li>
                );
              })}
            </ul>
          </section>
        )}
        {selected && (
          <section
            aria-label="Selected item"
            data-testid="world-selected"
            className="flex flex-col gap-2"
          >
            <h3 className="font-semibold text-stone-200">
              Selected: {selected.kind.replace(/s$/, "")} {selected.index + 1}
            </h3>
            {selected.kind === "signals" && (
              <label className="flex flex-col gap-1 text-xs text-stone-400">
                Script (colour and seconds, looping)
                <input
                  value={script}
                  onChange={(e) => setScriptText(e.target.value)}
                  onBlur={() => apply(() => setScript(world, selected.index, script))}
                  className="rounded-md border border-stone-700 bg-stone-900 px-2 py-1 font-mono text-stone-100"
                />
              </label>
            )}
            <p className="text-xs text-stone-400">
              Click elsewhere on the floor to move it there, or nudge it 5 cm at a time.
            </p>
            <div
              role="group"
              aria-label="Move"
              className="flex flex-wrap items-center gap-1 text-xs text-stone-400"
            >
              {(
                [
                  ["x", 0, -1],
                  ["x", 0, 1],
                  ["z", 1, -1],
                  ["z", 1, 1],
                ] as const
              ).map(([axis, i, sign]) => (
                <button
                  key={`${axis}${sign}`}
                  type="button"
                  aria-label={`Move ${axis} ${sign < 0 ? "minus" : "plus"}`}
                  onClick={() => {
                    const p = [...itemAt(world, selected)] as [number, number];
                    p[i] = Math.round((p[i] + sign * 0.05) * 100) / 100;
                    apply(() => move(world, selected, p));
                  }}
                  className="rounded border border-stone-700 px-1.5 text-stone-200"
                >
                  {axis} {sign < 0 ? "−" : "+"}
                </button>
              ))}
              <span className="font-mono" data-testid="world-selected-at">
                ({itemAt(world, selected).join(", ")}) m
              </span>
            </div>
            <button
              type="button"
              onClick={() => {
                apply(() => remove(world, selected));
                setSelected(undefined);
              }}
              className="self-start rounded-md border border-red-800 px-2 py-0.5 text-red-300"
            >
              Remove
            </button>
          </section>
        )}
        <fieldset className="flex flex-col gap-2 text-xs text-stone-400">
          <legend className="mb-1 text-sm font-semibold text-stone-200">Terrain and weather</legend>
          <label className="flex items-center gap-2">
            Floor
            <select
              data-testid="terrain"
              value={world.floor.kind === "flat" ? "flat" : "hills"}
              onChange={(e) => apply(() => setTerrain(world, e.target.value as "flat" | "hills"))}
              className="rounded border border-stone-700 bg-stone-900 px-1 text-stone-100"
            >
              <option value="flat">Flat</option>
              <option value="hills">Gentle hills (heightfield)</option>
            </select>
          </label>
          <label className="flex items-center gap-2">
            Wind along x (m/s)
            <input
              type="number"
              step={0.5}
              min={-20}
              max={20}
              value={world.wind?.velocity[0] ?? 0}
              onChange={(e) => {
                const x = Number(e.target.value);
                apply(() =>
                  setWind(
                    world,
                    x
                      ? { x, z: world.wind?.velocity[2] ?? 0, gust: world.wind?.gust ?? 0 }
                      : undefined,
                  ),
                );
              }}
              className="w-16 rounded border border-stone-700 bg-stone-900 px-1 text-stone-100"
            />
          </label>
          {world.water && (
            <button
              type="button"
              onClick={() => apply(() => worldSpec.parse({ ...world, water: undefined }))}
              className="self-start rounded-md border border-stone-600 px-2 py-0.5"
            >
              Remove the water
            </button>
          )}
        </fieldset>
        <p className="text-xs text-stone-400" data-testid="world-counts">
          {world.floor.lines.length} lines · {world.walls.length} walls · {world.obstacles.length}{" "}
          obstacles · {world.movables.length} cubes · {world.goals.length} goals ·{" "}
          {world.ramps.length} ramps · {world.gates.length} gates · {world.signals.length} lights
          and signs
        </p>
      </aside>
    </div>
  );
}

const KINDS: [Selected["kind"], string][] = [
  ["lines", "Line"],
  ["walls", "Wall"],
  ["obstacles", "Obstacle"],
  ["movables", "Cube"],
  ["goals", "Goal"],
  ["ramps", "Ramp"],
  ["gates", "Gate"],
  ["signals", "Light or sign"],
];

/** Every selectable item, in a fixed order, for the keyboard list. */
function itemsOf(w: WorldSpec): Selected[] {
  const count: Record<Selected["kind"], number> = {
    lines: w.floor.lines.length,
    walls: w.walls.length,
    obstacles: w.obstacles.length,
    movables: w.movables.length,
    goals: w.goals.length,
    ramps: w.ramps.length,
    gates: w.gates.length,
    signals: w.signals.length,
  };
  return KINDS.flatMap(([kind]) =>
    Array.from({ length: count[kind] }, (_, index) => ({ kind, index }) as Selected),
  );
}

const itemName = (s: Selected) => `${KINDS.find(([k]) => k === s.kind)![1]} ${s.index + 1}`;

/** The floor point `move` measures from: a line's first point, a wall's start, else the centre. */
export function itemAt(w: WorldSpec, s: Selected): [number, number] {
  switch (s.kind) {
    case "lines":
      return w.floor.lines[s.index]!.points[0]!;
    case "walls":
      return w.walls[s.index]!.from;
    case "obstacles":
    case "movables": {
      const p = w[s.kind][s.index]!.position;
      return [p[0], p[2]];
    }
    case "goals":
    case "gates":
      return w[s.kind][s.index]!.center;
    case "ramps":
    case "signals":
      return w[s.kind][s.index]!.position;
  }
}

/** The floor fills the canvas: screen to floor coordinates through the same scale as drawing. */
function viewOf(el: HTMLCanvasElement, sx: number, sz: number) {
  const k = Math.min(el.clientWidth / sx, el.clientHeight / sz) * 0.95;
  return { k, ox: el.clientWidth / 2, oz: el.clientHeight / 2 };
}

const NAMES: Record<string, string> = {
  "#dc2626": "red",
  "#16a34a": "green",
  "#facc15": "yellow",
  "#2563eb": "blue",
  "#f5f5f5": "white",
  "#262626": "off",
};
const colorName = (c: string) => NAMES[c] ?? "red";
