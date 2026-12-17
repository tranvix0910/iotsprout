"use client";
import { useEffect, useRef, type KeyboardEvent, type PointerEvent, type RefObject } from "react";

const STEP = 16;

/** Keeps `size` between `min` and the parent's size minus `rest`, so the other side never vanishes. */
export function clampSize(size: number, min: number, parent: number, rest: number) {
  return Math.round(Math.max(min, Math.min(size, parent - rest)));
}

/**
 * A drag handle that resizes `target` along one axis. It sets the target's `--size` CSS
 * variable (px), so the target's classes decide where that applies, for example
 * `lg:w-[var(--size,26rem)]`, and the stacked mobile layout stays as it is. The size is kept
 * in localStorage under `storageKey`. Mouse, touch and arrow keys all work.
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
      apply(start + sign * ((axis === "x" ? ev.clientX : ev.clientY) - from), true);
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
