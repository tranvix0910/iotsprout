"use client";
import {
  useEffect,
  useRef,
  useSyncExternalStore,
  type KeyboardEvent,
  type PointerEvent,
  type ReactNode,
  type RefObject,
} from "react";

const STEP = 16;

/** Keeps `size` between `min` and the parent's size minus `rest`, so the other side never vanishes. */
export function clampSize(size: number, min: number, parent: number, rest: number) {
  return Math.round(Math.max(min, Math.min(size, parent - rest)));
}

/** Dragging this far below `min` folds the panel to its rail. */
const COLLAPSE_PAST = 60;

/**
 * A drag handle that resizes `target` along one axis. It sets the target's `--size` CSS
 * variable (px), so the target's classes decide where that applies, for example
 * `lg:w-[var(--size,26rem)]`, and the stacked mobile layout stays as it is. The size is kept
 * in localStorage under `storageKey`. Mouse, touch and arrow keys all work. With
 * `onCollapse`, dragging the panel well past its minimum size folds it.
 */
export function Splitter({
  target,
  storageKey,
  label,
  axis = "x",
  invert = false,
  min = 160,
  rest = 240,
  className = "",
  onCollapse,
}: {
  target: RefObject<HTMLElement | null>;
  storageKey: string;
  label: string;
  /** x: drag left and right to change width; y: drag up and down to change height. */
  axis?: "x" | "y";
  /** True when the handle sits before the target (dragging toward the target grows it). */
  invert?: boolean;
  min?: number;
  /** Space left for the target's siblings. */
  rest?: number;
  className?: string;
  onCollapse?(): void;
}) {
  const handle = useRef<HTMLDivElement>(null);

  const measure = () => {
    const el = target.current;
    if (!el) return undefined;
    const r = el.getBoundingClientRect();
    const p = el.parentElement?.getBoundingClientRect();
    return { size: axis === "x" ? r.width : r.height, parent: axis === "x" ? p?.width : p?.height };
  };

  const apply = (size: number, save: boolean) => {
    const el = target.current;
    const m = measure();
    if (!el || !m) return;
    const v = clampSize(size, min, m.parent ?? Infinity, rest);
    el.style.setProperty("--size", `${v}px`);
    handle.current?.setAttribute("aria-valuenow", String(v));
    if (save) {
      try {
        localStorage.setItem(storageKey, String(v));
      } catch {
        // Private mode or full storage: the size just is not remembered.
      }
    }
  };

  useEffect(() => {
    let stored: number | undefined;
    try {
      stored = Number(localStorage.getItem(storageKey)) || undefined;
    } catch {
      stored = undefined;
    }
    if (stored) apply(stored, false);
    // Screen readers announce the size: give the separator a value before the first drag.
    else handle.current?.setAttribute("aria-valuenow", String(Math.round(measure()?.size ?? min)));
    // Only on mount: later sizes come from the handle itself.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [storageKey]);

  const sign = invert ? -1 : 1;

  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    const start = measure()?.size;
    if (start === undefined) return;
    e.preventDefault();
    const el = e.currentTarget;
    el.setPointerCapture(e.pointerId);
    const from = axis === "x" ? e.clientX : e.clientY;
    const move = (ev: globalThis.PointerEvent) =>
      apply(start + sign * ((axis === "x" ? ev.clientX : ev.clientY) - from), false);
    const up = (ev: globalThis.PointerEvent) => {
      const size = start + sign * ((axis === "x" ? ev.clientX : ev.clientY) - from);
      if (onCollapse && size < min - COLLAPSE_PAST) onCollapse();
      else apply(size, true);
      el.removeEventListener("pointermove", move);
      el.removeEventListener("pointerup", up);
      el.removeEventListener("pointercancel", up);
      document.body.style.removeProperty("cursor");
      document.body.style.removeProperty("user-select");
    };
    el.addEventListener("pointermove", move);
    el.addEventListener("pointerup", up);
    el.addEventListener("pointercancel", up);
    document.body.style.cursor = axis === "x" ? "col-resize" : "row-resize";
    document.body.style.userSelect = "none";
  };

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const grow = axis === "x" ? "ArrowRight" : "ArrowDown";
    const shrink = axis === "x" ? "ArrowLeft" : "ArrowUp";
    if (e.key !== grow && e.key !== shrink) return;
    e.preventDefault();
    const size = measure()?.size;
    if (size !== undefined) apply(size + (e.key === grow ? STEP : -STEP) * sign, true);
  };

  return (
    <div
      ref={handle}
      role="separator"
      tabIndex={0}
      aria-label={label}
      aria-orientation={axis === "x" ? "vertical" : "horizontal"}
      aria-valuemin={min}
      onPointerDown={onPointerDown}
      onKeyDown={onKeyDown}
      data-testid={`splitter-${storageKey}`}
      className={`group relative z-10 shrink-0 touch-none bg-stone-800 hover:bg-sprout/60 focus-visible:bg-sprout focus-visible:outline-none ${axis === "x" ? "w-1 cursor-col-resize" : "h-1 cursor-row-resize"} ${className}`}
    >
      {/* A wider invisible hit area than the 4px line. */}
      <span
        aria-hidden
        className={`absolute ${axis === "x" ? "inset-y-0 -inset-x-1.5" : "inset-x-0 -inset-y-1.5"}`}
      />
    </div>
  );
}

const listeners = new Set<() => void>();
const notify = () => listeners.forEach((l) => l());
const subscribe = (l: () => void) => {
  listeners.add(l);
  window.addEventListener("storage", l);
  return () => {
    listeners.delete(l);
    window.removeEventListener("storage", l);
  };
};

/** Whether a panel is folded to its rail, kept in localStorage so it survives a reload. */
export function useCollapsed(key: string): [boolean, (v: boolean) => void] {
  const k = `iotsprout:collapsed:${key}`;
  const value = useSyncExternalStore(
    subscribe,
    () => {
      try {
        return localStorage.getItem(k) === "1";
      } catch {
        return false;
      }
    },
    () => false,
  );
  const set = (v: boolean) => {
    try {
      if (v) localStorage.setItem(k, "1");
      else localStorage.removeItem(k);
    } catch {
      // Not remembered; the panel still folds for this page.
    }
    notify();
  };
  return [value, set];
}

/** The thin bar a folded panel leaves behind: an icon and a vertical title; click to open. */
export function PanelRail({
  label,
  icon,
  onOpen,
  side = "left",
  badge,
  className = "",
}: {
  label: string;
  icon: ReactNode;
  onOpen(): void;
  side?: "left" | "right";
  badge?: number;
  className?: string;
}) {
  return (
    <button
      type="button"
      onClick={onOpen}
      aria-label={`Open ${label}`}
      title={`Open ${label}`}
      data-testid={`rail-${label.toLowerCase().replace(/\s+/g, "-")}`}
      className={`flex w-10 shrink-0 flex-col items-center gap-3 bg-stone-900/60 py-3 text-stone-400 hover:bg-stone-800 hover:text-stone-100 focus-visible:ring-2 focus-visible:ring-sprout focus-visible:outline-none focus-visible:ring-inset ${side === "left" ? "border-r" : "border-l"} border-stone-800 ${className}`}
    >
      <span aria-hidden className="relative text-lg leading-none">
        {icon}
        {badge ? (
          <span className="absolute -top-1.5 -right-2 rounded-full bg-sprout px-1 text-[10px] font-semibold text-ink">
            {badge}
          </span>
        ) : null}
      </span>
      <span className="text-xs font-medium tracking-wide [writing-mode:vertical-rl]">{label}</span>
    </button>
  );
}

/** The small button in a panel's header that folds it. */
export function CollapseButton({
  label,
  onClick,
  side = "left",
}: {
  label: string;
  onClick(): void;
  side?: "left" | "right" | "down";
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={`Hide ${label}`}
      title={`Hide ${label}`}
      className="rounded px-1.5 text-stone-400 hover:bg-stone-800 hover:text-stone-100 focus-visible:ring-2 focus-visible:ring-sprout focus-visible:outline-none"
    >
      <span aria-hidden>{side === "left" ? "«" : side === "right" ? "»" : "▾"}</span>
    </button>
  );
}
