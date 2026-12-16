"use client";
import { PARTS, partDef } from "@iotsprout/circuit";
import { PART_MIME } from "./Canvas";
import { PartView } from "./PartView";
import type { CanvasStore } from "./store";

// Boards are picked with the board selector, not dragged in: a circuit has exactly one.
const PALETTE = Object.keys(PARTS).filter((t) => !PARTS[t]!.board);
const THUMB = 56;

/** Parts sidebar. Drag a part onto the canvas, or press Enter on it to add it near the top left. */
export function Palette({ store }: { store: CanvasStore }) {
  return (
    <ul aria-label="Parts" className="flex gap-2 overflow-x-auto lg:grid lg:grid-cols-2">
      {PALETTE.map((type) => {
        const def = partDef(type);
        const k = Math.min(1, THUMB / Math.max(def.width, def.height));
        return (
          <li key={type} className="w-24 shrink-0 lg:w-auto">
            <button
              type="button"
              draggable
              data-palette={type}
              title={`Drag ${def.label} onto the canvas, or press Enter to add it`}
              onDragStart={(e) => {
                e.dataTransfer.setData(PART_MIME, type);
                e.dataTransfer.effectAllowed = "copy";
              }}
              onClick={() => {
                const n = store.getState().project.parts.length;
                store.getState().addPart(type, 320 + (n % 5) * 20, 40 + (n % 5) * 20);
              }}
              className="flex h-24 w-full cursor-grab flex-col items-center justify-between rounded-md border border-stone-700 bg-stone-900 p-2 text-xs text-stone-200 hover:border-sprout focus-visible:ring-2 focus-visible:ring-sprout focus-visible:outline-none"
            >
              <span
                aria-hidden
                className="pointer-events-none flex h-14 items-center justify-center"
                style={{ width: THUMB }}
              >
                <span style={{ width: def.width * k, height: def.height * k, display: "block" }}>
                  <span
                    className="block origin-top-left"
                    style={{ transform: `scale(${k})`, width: def.width }}
                  >
                    <PartView
                      part={{
                        id: `palette-${type}`,
                        type,
                        x: 0,
                        y: 0,
                        rotation: 0,
                        props: { ...def.defaults },
                      }}
                    />
                  </span>
                </span>
              </span>
              {def.label}
            </button>
          </li>
        );
      })}
    </ul>
  );
}
