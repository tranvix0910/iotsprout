"use client";
import { partDef, type Part, type PinRef, type Project, type Wire } from "@iotsprout/circuit";
import { useCallback, useEffect, useMemo, useRef, useState, type PointerEvent } from "react";
import { useStore } from "zustand";
import { wireColor } from "./colors";
import {
  GRID,
  moveSegment,
  nearestSegment,
  orthogonal,
  pinPosition,
  snap,
  toSvgPath,
  toWorld,
  wirePath,
  zoomAt,
  type Point,
  type Viewport,
} from "./geometry";
import type { LiveProps } from "./live";
import { PartView, type PartInput } from "./PartView";
import { routeWires } from "./router";
import type { CanvasStore } from "./store";

/** Parts a learner operates on the canvas while the sketch runs. */
const INTERACTIVE = new Set([
  "pushbutton",
  "pushbutton-6mm",
  "potentiometer",
  "slide-potentiometer",
  "slide-switch",
  "analog-joystick",
  "dip-switch-8",
  "membrane-keypad",
  "membrane-keypad-4x3",
  "ir-remote",
  "rotary-encoder",
  "rotary-dialer",
  "ttp223",
]);
export const PART_MIME = "application/x-iotsprout-part";

type Gesture =
  | { kind: "pan"; sx: number; sy: number; vx: number; vy: number }
  | { kind: "drag"; id: string; start: Point; x: number; y: number; key: string }
  | { kind: "wire"; id: string; path: Point[]; seg: number; start: Point; key: string }
  | { kind: "pinch"; dist: number; mid: Point };

const isTyping = (t: EventTarget | null) =>
  t instanceof HTMLElement &&
  (t.isContentEditable ||
    /^(INPUT|SELECT|TEXTAREA)$/.test(t.tagName) ||
    // The code editor has its own undo.
    !!t.closest(".monaco-editor"));

export function Canvas({
  store,
  running = false,
  live,
  onPartInput,
}: {
  store: CanvasStore;
  running?: boolean;
  live?: LiveProps;
  onPartInput?: (part: Part) => PartInput | undefined;
}) {
  const project = useStore(store, (s) => s.project);
  const selection = useStore(store, (s) => s.selection);
  // Routing every wire takes tens of ms, too slow for each pointer move. While a part is
  // dragged, the project at drag start stays routed; the wires of the moving part take the
  // plain corner path until it is dropped.
  const [dragging, setDragging] = useState<{ id: string; base: Project } | null>(null);
  const routed = dragging?.base ?? project;
  const settled = useMemo(() => routeWires(routed), [routed]);
  const routes = useMemo(() => {
    if (!dragging) return settled;
    const out = new Map(settled);
    for (const w of project.wires)
      if (w.from.part === dragging.id || w.to.part === dragging.id || !out.has(w.id)) {
        const path = wirePath(project, w);
        if (path) out.set(w.id, path);
      }
    return out;
  }, [settled, dragging, project]);
  const box = useRef<HTMLDivElement>(null);
  const [view, setView] = useState<Viewport>({ x: 40, y: 40, scale: 1 });
  const viewRef = useRef(view);
  useEffect(() => {
    viewRef.current = view;
  });
  const [pending, setPending] = useState<{ from: PinRef; points: Point[] } | null>(null);
  const [cursor, setCursor] = useState<Point | null>(null);
  const gesture = useRef<Gesture | null>(null);
  const pointers = useRef(new Map<number, Point>());

  const local = useCallback((clientX: number, clientY: number): Point => {
    const r = box.current!.getBoundingClientRect();
    return [clientX - r.left, clientY - r.top];
  }, []);

  // Wheel zoom needs a non-passive listener so the page does not scroll.
  useEffect(() => {
    const el = box.current!;
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      const [sx, sy] = local(e.clientX, e.clientY);
      setView((v) => zoomAt(v, sx, sy, Math.exp(-e.deltaY * 0.0015)));
    };
    el.addEventListener("wheel", wheel, { passive: false });
    return () => el.removeEventListener("wheel", wheel);
  }, [local]);

  // Undo and redo work wherever focus is, except while typing in a field.
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (isTyping(e.target) || !(e.metaKey || e.ctrlKey)) return;
      const k = e.key.toLowerCase();
      if (k === "z" && !e.shiftKey) store.getState().undo();
      else if ((k === "z" && e.shiftKey) || k === "y") store.getState().redo();
      else return;
      e.preventDefault();
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [store]);

  const zoomCenter = (factor: number) => {
    const r = box.current!.getBoundingClientRect();
    setView((v) => zoomAt(v, r.width / 2, r.height / 2, factor));
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (isTyping(e.target) || e.metaKey || e.ctrlKey || e.altKey) return;
    const s = store.getState();
    // Keys act on the focused part or wire, or on the selection when the canvas itself has focus.
    const target = e.target as Element;
    const focusedPart = target.closest("[data-part]")?.getAttribute("data-part");
    const focusedWire = target.closest("[data-wire]")?.getAttribute("data-wire");
    if (focusedPart) s.select({ kind: "part", id: focusedPart });
    else if (focusedWire) s.select({ kind: "wire", id: focusedWire });
    const sel = store.getState().selection;
    const part = sel?.kind === "part" ? s.project.parts.find((p) => p.id === sel.id) : undefined;
    const arrows: Record<string, Point> = {
      ArrowLeft: [-1, 0],
      ArrowRight: [1, 0],
      ArrowUp: [0, -1],
      ArrowDown: [0, 1],
    };
    const dir = arrows[e.key];
    if (dir) {
      const step = GRID * (e.shiftKey ? 5 : 1);
      if (part) {
        const now = store.getState().project.parts.find((p) => p.id === part.id)!;
        s.movePart(part.id, now.x + dir[0] * step, now.y + dir[1] * step);
      } else setView((v) => ({ ...v, x: v.x - dir[0] * step * 4, y: v.y - dir[1] * step * 4 }));
    } else if (e.key === "Delete" || e.key === "Backspace") s.deleteSelection();
    else if ((e.key === "r" || e.key === "R") && part) s.rotatePart(part.id);
    else if (e.key === "Escape") {
      if (pending) setPending(null);
      else s.select(null);
    } else if (e.key === "+" || e.key === "=") zoomCenter(1.25);
    else if (e.key === "-") zoomCenter(0.8);
    else if (e.key === "0") setView({ x: 40, y: 40, scale: 1 });
    else return;
    e.preventDefault();
  };

  /** Tracks a pointer; returns true when it is the second finger and a pinch begins. */
  const track = (e: PointerEvent): boolean => {
    pointers.current.set(e.pointerId, local(e.clientX, e.clientY));
    box.current!.setPointerCapture(e.pointerId);
    if (pointers.current.size !== 2) return false;
    const [a, b] = [...pointers.current.values()] as [Point, Point];
    gesture.current = {
      kind: "pinch",
      dist: Math.hypot(a[0] - b[0], a[1] - b[1]),
      mid: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2],
    };
    return true;
  };

  const onPointerDown = (e: PointerEvent) => {
    const p = local(e.clientX, e.clientY);
    box.current!.focus({ preventScroll: true });
    if (track(e)) return;
    if (pending && e.pointerType !== "touch") {
      const [wx, wy] = toWorld(view, ...p);
      setPending({ ...pending, points: [...pending.points, [snap(wx), snap(wy)]] });
      return;
    }
    store.getState().select(null);
    gesture.current = { kind: "pan", sx: p[0], sy: p[1], vx: view.x, vy: view.y };
  };

  const startDrag = (e: PointerEvent, part: Part) => {
    e.stopPropagation();
    if (running && INTERACTIVE.has(part.type)) {
      store.getState().select({ kind: "part", id: part.id });
      return;
    }
    if (track(e)) return;
    store.getState().select({ kind: "part", id: part.id });
    const p = local(e.clientX, e.clientY);
    gesture.current = {
      kind: "drag",
      id: part.id,
      start: toWorld(view, ...p),
      x: part.x,
      y: part.y,
      key: `${e.pointerId}:${e.timeStamp}`,
    };
  };

  /** Pressing on a wire selects it; dragging slides the segment under the pointer sideways. */
  const startWireDrag = (e: PointerEvent, wire: Wire) => {
    e.stopPropagation();
    store.getState().select({ kind: "wire", id: wire.id });
    const path = routes.get(wire.id);
    if (!path || track(e)) return;
    const start = toWorld(view, ...local(e.clientX, e.clientY));
    gesture.current = {
      kind: "wire",
      id: wire.id,
      path,
      seg: nearestSegment(path, start),
      start,
      key: `${e.pointerId}:${e.timeStamp}`,
    };
  };

  const onPointerMove = (e: PointerEvent) => {
    const p = local(e.clientX, e.clientY);
    if (pointers.current.has(e.pointerId)) pointers.current.set(e.pointerId, p);
    if (pending) setCursor(toWorld(view, ...p));
    const g = gesture.current;
    if (!g) return;
    if (g.kind === "pan") setView((v) => ({ ...v, x: g.vx + p[0] - g.sx, y: g.vy + p[1] - g.sy }));
    else if (g.kind === "drag") {
      setDragging((d) => (d?.id === g.id ? d : { id: g.id, base: store.getState().project }));
      const [wx, wy] = toWorld(view, ...p);
      store
        .getState()
        .movePart(g.id, snap(g.x + wx - g.start[0]), snap(g.y + wy - g.start[1]), g.key);
    } else if (g.kind === "wire") {
      const [wx, wy] = toWorld(view, ...p);
      const [a, b] = [g.path[g.seg]!, g.path[g.seg + 1]!];
      const delta = snap(a[1] === b[1] ? wy - g.start[1] : wx - g.start[0]);
      store
        .getState()
        .setWirePoints(
          g.id,
          delta ? moveSegment(g.path, g.seg, delta) : g.path.slice(1, -1),
          g.key,
        );
    } else if (pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()] as [Point, Point];
      const dist = Math.hypot(a[0] - b[0], a[1] - b[1]);
      const mid: Point = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
      setView((v) => {
        const z = zoomAt(v, g.mid[0], g.mid[1], dist / g.dist);
        return { ...z, x: z.x + mid[0] - g.mid[0], y: z.y + mid[1] - g.mid[1] };
      });
      gesture.current = { kind: "pinch", dist, mid };
    }
  };

  const onPointerUp = (e: PointerEvent) => {
    pointers.current.delete(e.pointerId);
    gesture.current = null;
    setDragging(null);
  };

  const clickPin = (ref: PinRef) => {
    if (!pending) return setPending({ from: ref, points: [] });
    store.getState().addWire(pending.from, ref, pending.points);
    setPending(null);
  };

  const onDrop = (e: React.DragEvent) => {
    const type = e.dataTransfer.getData(PART_MIME);
    if (!type) return;
    e.preventDefault();
    const def = partDef(type);
    const [wx, wy] = toWorld(view, ...local(e.clientX, e.clientY));
    store.getState().addPart(type, snap(wx - def.width / 2), snap(wy - def.height / 2));
    box.current!.focus({ preventScroll: true });
  };

  const s = view.scale;
  const minor = GRID * s;
  const major = GRID * 5 * s;
  const line = (c: string, dir: string) => `linear-gradient(${dir}, ${c} 1px, transparent 1px)`;
  const pendingFrom = pending && project.parts.find((p) => p.id === pending.from.part);
  const pendingStart = pendingFrom && pinPosition(pendingFrom, pending.from.pin);

  return (
    <div className="relative h-full w-full">
      <div
        ref={box}
        data-testid="canvas"
        data-scale={s}
        tabIndex={0}
        role="application"
        aria-label="Circuit canvas"
        aria-describedby="canvas-help"
        className="relative h-full w-full touch-none overflow-hidden bg-ink outline-none select-none focus-visible:ring-2 focus-visible:ring-sprout"
        style={{
          backgroundImage: [
            line("rgba(250,250,249,0.10)", "to right"),
            line("rgba(250,250,249,0.10)", "to bottom"),
            line("rgba(250,250,249,0.04)", "to right"),
            line("rgba(250,250,249,0.04)", "to bottom"),
          ].join(","),
          backgroundSize: `${major}px ${major}px, ${major}px ${major}px, ${minor}px ${minor}px, ${minor}px ${minor}px`,
          backgroundPosition: `${view.x}px ${view.y}px`,
          cursor: pending ? "crosshair" : "grab",
        }}
        onKeyDown={onKeyDown}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onDragOver={(e) => {
          if (e.dataTransfer.types.includes(PART_MIME)) e.preventDefault();
        }}
        onDrop={onDrop}
      >
        <div
          data-testid="world"
          className="absolute top-0 left-0 isolate origin-top-left"
          style={{ transform: `translate(${view.x}px, ${view.y}px) scale(${s})` }}
        >
          {project.parts.map((part) => {
            const def = partDef(part.type);
            const selected = selection?.kind === "part" && selection.id === part.id;
            const interactive = running && INTERACTIVE.has(part.type);
            return (
              <div
                key={part.id}
                data-part={part.id}
                tabIndex={0}
                role="button"
                aria-label={`${def.label} ${part.id}`}
                aria-pressed={selected}
                className={`absolute outline-offset-4 ${selected ? "outline-1 outline-sprout outline-dashed" : "focus-visible:outline-1 focus-visible:outline-signal"}`}
                style={{
                  left: part.x,
                  top: part.y,
                  width: def.width,
                  height: def.height,
                  transform: part.rotation ? `rotate(${part.rotation}deg)` : undefined,
                  cursor: interactive ? "pointer" : "move",
                }}
                onPointerDown={(e) => startDrag(e, part)}
                onFocus={() => store.getState().select({ kind: "part", id: part.id })}
              >
                {/* The drawing only takes input (and focus) when it can be operated. */}
                <div inert={!interactive} style={{ pointerEvents: interactive ? "auto" : "none" }}>
                  <PartView part={part} live={live?.[part.id]} onInput={onPartInput?.(part)} />
                </div>
              </div>
            );
          })}

          {/* Drawn over the parts so every wire stays visible; the router keeps wires off parts
              where it can, so a part is still easy to grab. */}
          <svg
            className="pointer-events-none absolute top-0 left-0 overflow-visible"
            width={1}
            height={1}
          >
            {project.wires.map((w) => {
              const pts = routes.get(w.id);
              if (!pts) return null;
              const d = toSvgPath(pts);
              const selected = selection?.kind === "wire" && selection.id === w.id;
              const label = `Wire from ${w.from.part} ${w.from.pin} to ${w.to.part} ${w.to.pin}`;
              return (
                <g key={w.id} data-wire={w.id}>
                  {selected && (
                    <path
                      d={d}
                      fill="none"
                      stroke="var(--color-sprout)"
                      strokeWidth={7}
                      strokeLinejoin="round"
                    />
                  )}
                  <path
                    d={d}
                    fill="none"
                    stroke={wireColor(w.color)}
                    strokeWidth={3}
                    strokeLinejoin="round"
                    strokeLinecap="round"
                  />
                  <path
                    d={d}
                    fill="none"
                    stroke="transparent"
                    strokeWidth={12}
                    // The svg is pointer-events none; only this wide stroke takes clicks.
                    style={{ pointerEvents: "stroke" }}
                    className="cursor-pointer outline-none"
                    tabIndex={0}
                    role="button"
                    aria-label={label}
                    aria-pressed={selected}
                    onPointerDown={(e) => startWireDrag(e, w)}
                    onFocus={() => store.getState().select({ kind: "wire", id: w.id })}
                  />
                </g>
              );
            })}
            {pendingStart && (
              <path
                data-testid="wire-preview"
                d={toSvgPath(
                  orthogonal([pendingStart, ...pending.points, ...(cursor ? [cursor] : [])]),
                )}
                fill="none"
                stroke="var(--color-signal)"
                strokeWidth={2}
                strokeDasharray="4 3"
              />
            )}
          </svg>

          {project.parts.flatMap((part) =>
            partDef(part.type).pins.map((pin) => {
              const [x, y] = pinPosition(part, pin.name)!;
              const key = `${part.id}:${pin.name}`;
              const active = pending?.from.part === part.id && pending.from.pin === pin.name;
              return (
                <div
                  key={key}
                  data-pin={key}
                  title={`${part.id} ${pin.name}`}
                  className={`absolute h-2 w-2 cursor-crosshair rounded-full ring-sprout hover:bg-sprout/60 hover:ring-2 ${active ? "bg-sprout ring-2" : ""}`}
                  style={{ left: x - 4, top: y - 4 }}
                  onPointerDown={(e) => e.stopPropagation()}
                  onClick={() => clickPin({ part: part.id, pin: pin.name })}
                />
              );
            }),
          )}
        </div>
      </div>

      <div className="absolute right-3 bottom-3 flex gap-1 rounded-md bg-stone-900/90 p-1 text-sm">
        <CanvasButton label="Zoom out" onClick={() => zoomCenter(0.8)}>
          −
        </CanvasButton>
        <span
          className="w-12 self-center text-center font-mono text-xs text-stone-300"
          data-testid="zoom"
        >
          {Math.round(s * 100)}%
        </span>
        <CanvasButton label="Zoom in" onClick={() => zoomCenter(1.25)}>
          +
        </CanvasButton>
        <CanvasButton label="Reset view" onClick={() => setView({ x: 40, y: 40, scale: 1 })}>
          ⟲
        </CanvasButton>
      </div>
      {pending && (
        <p className="pointer-events-none absolute top-3 left-1/2 -translate-x-1/2 rounded-md bg-stone-900/90 px-3 py-1 text-sm text-signal">
          Click another pin to finish the wire. Click the grid to add a bend. Esc cancels.
        </p>
      )}
      <p id="canvas-help" className="sr-only">
        Tab to a part to select it. Arrow keys move it, Shift with arrows moves further, R rotates,
        Delete removes. Plus and minus zoom. Ctrl or Cmd with Z undoes, with Shift and Z redoes.
      </p>
    </div>
  );
}

function CanvasButton({
  label,
  onClick,
  children,
}: {
  label: string;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={onClick}
      className="h-8 w-8 rounded text-stone-100 hover:bg-stone-700 focus-visible:ring-2 focus-visible:ring-sprout focus-visible:outline-none"
    >
      {children}
    </button>
  );
}
