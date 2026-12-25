import { useEffect, type KeyboardEvent as ReactKeyboardEvent } from "react";
import { GRID, type Point } from "./geometry";
import type { CanvasStore } from "./store";

export const isTyping = (t: EventTarget | null) =>
  t instanceof HTMLElement &&
  (t.isContentEditable ||
    /^(INPUT|SELECT|TEXTAREA)$/.test(t.tagName) ||
    // The code editor has its own undo.
    !!t.closest(".monaco-editor"));

export const ARROWS: Record<string, Point> = {
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
};

/** Undo and redo work wherever focus is, except while typing in a field. */
export function useUndoKeys(store: CanvasStore) {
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
}

/**
 * Arrows move the selected part, R turns it, Delete removes the selection. Returns false for
 * keys it does not use. `turn` maps an arrow's direction to the canvas, for a turned camera.
 */
export function editSelection(
  store: CanvasStore,
  e: Pick<ReactKeyboardEvent, "key" | "shiftKey">,
  turn: (dir: Point) => Point = (dir) => dir,
): boolean {
  const s = store.getState();
  const sel = s.selection;
  const part = sel?.kind === "part" ? s.project.parts.find((p) => p.id === sel.id) : undefined;
  const arrow = ARROWS[e.key];
  if (arrow && part) {
    const [dx, dy] = turn(arrow);
    const step = GRID * (e.shiftKey ? 5 : 1);
    s.movePart(part.id, part.x + dx * step, part.y + dy * step);
  } else if (e.key === "Delete" || e.key === "Backspace") s.deleteSelection();
  else if ((e.key === "r" || e.key === "R") && part) s.rotatePart(part.id);
  else return false;
  return true;
}
