"use client";
import { PARTS, partDef, type PartDef, type PartGroup } from "@iotsprout/circuit";
import { memo, useId, useMemo, useRef, useState } from "react";
import { PART_MIME } from "./Canvas";
import { PartView } from "./PartView";
import type { CanvasStore } from "./store";

/** Palette sections in display order, with their headings. */
export const GROUPS: [PartGroup, string][] = [
  ["output", "Output"],
  ["input", "Input"],
  ["sensors", "Sensors"],
  ["displays", "Displays"],
  ["motors", "Motors"],
  ["communication", "Communication"],
  ["analog", "Analog"],
  ["power", "Power"],
  ["logic", "Logic"],
  ["wiring", "Wiring"],
];
const THUMB = 56;

/** Palette sections in the order the results list them, so the list reads top to bottom. */
const sections = (results: PartDef[]) =>
  [...new Set(results.map((d) => d.group))].flatMap((g) => GROUPS.filter(([id]) => id === g));

/** Every placeable part: boards are chosen with the Board picker, not placed. */
const PLACEABLE = Object.values(PARTS).filter((d) => !d.board);

/**
 * Parts matching a search, in palette order. Every word must appear in the part's label, type,
 * group or keywords, so "lcd i2c" or "sensor temp" narrow the list as the learner types. When a
 * part's type or label is exactly the query, its section comes first with that part on top
 * ("diode" lists the diode before the photodiode module).
 */
export function filterParts(query: string, parts: PartDef[] = PLACEABLE): PartDef[] {
  const q = query.trim().toLowerCase();
  const words = q.split(/\s+/).filter(Boolean);
  const isExact = (d: PartDef) => d.type === q || d.label.toLowerCase() === q;
  const matches = parts.filter((d) => {
    const text = `${d.label} ${d.type} ${d.group} ${d.keywords ?? ""}`.toLowerCase();
    return words.every((w) => text.includes(w));
  });
  const first = matches.find(isExact)?.group;
  const order = (d: PartDef) => (d.group === first ? -1 : GROUPS.findIndex(([g]) => g === d.group));
  return matches.sort((a, b) => order(a) - order(b) || Number(isExact(b)) - Number(isExact(a)));
}

/**
 * Parts sidebar, grouped by section, with a search box. Drag a part onto the canvas or click it
 * to add it near the top left. From the search box, the arrow keys move through the results and
 * Enter adds the highlighted part.
 */
// memo: the playground re-renders on every serial line and sim frame; ~200 part previews must not.
export const Palette = memo(function Palette({
  store,
  onAdd,
}: {
  store: CanvasStore;
  /** After a part is added; keep it stable, the palette is memoised. */
  onAdd?(): void;
}) {
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const id = useId();
  const list = useRef<HTMLDivElement>(null);
  const results = useMemo(() => filterParts(query), [query]);
  const current = results[Math.min(active, results.length - 1)];

  const add = (type: string) => {
    const n = store.getState().project.parts.length;
    store.getState().addPart(type, 320 + (n % 5) * 20, 40 + (n % 5) * 20);
    onAdd?.();
  };

  const move = (to: number) => {
    const next = Math.max(0, Math.min(results.length - 1, to));
    setActive(next);
    list.current
      ?.querySelector(`[data-palette="${results[next]?.type}"]`)
      ?.scrollIntoView({ block: "nearest" });
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    const step = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[e.key];
    if (step !== undefined) {
      // Left/right move the text cursor while typing; only the vertical keys always navigate.
      if ((e.key === "ArrowLeft" || e.key === "ArrowRight") && query) return;
      move(Math.min(active, results.length - 1) + step);
    } else if (e.key === "Home") move(0);
    else if (e.key === "End") move(results.length - 1);
    else if (e.key === "Enter" && current) add(current.type);
    else if (e.key === "Escape" && query) {
      setQuery("");
      setActive(0);
    } else return;
    e.preventDefault();
  };

  return (
    <div className="flex min-h-64 flex-1 flex-col gap-2 lg:min-h-0">
      <label htmlFor={`${id}-q`} className="sr-only">
        Search parts
      </label>
      <input
        id={`${id}-q`}
        type="search"
        role="combobox"
        aria-expanded
        aria-controls={`${id}-list`}
        aria-activedescendant={current ? `${id}-${current.type}` : undefined}
        aria-autocomplete="list"
        placeholder="Search parts"
        value={query}
        onChange={(e) => {
          setQuery(e.target.value);
          setActive(0);
        }}
        onKeyDown={onKeyDown}
        className="rounded-md border border-stone-600 bg-stone-900 px-2 py-1 text-sm text-stone-100 placeholder:text-stone-500 focus-visible:ring-2 focus-visible:ring-sprout focus-visible:outline-none"
      />
      <p className="sr-only" role="status" aria-live="polite">
        {results.length} {results.length === 1 ? "part" : "parts"}
      </p>
      <div
        ref={list}
        id={`${id}-list`}
        role="listbox"
        aria-label="Parts"
        className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto pr-1"
      >
        {sections(results).map(([group, heading]) => {
          const parts = results.filter((d) => d.group === group);
          if (!parts.length) return null;
          return (
            <div key={group} role="group" aria-labelledby={`${id}-g-${group}`}>
              {/* Inside a listbox only options may be exposed; the group carries the name. */}
              <h3
                id={`${id}-g-${group}`}
                role="presentation"
                className="mb-1 text-xs font-semibold text-stone-400"
              >
                {heading}
              </h3>
              <div className="flex gap-2 overflow-x-auto lg:grid lg:grid-cols-2">
                {parts.map((def) => (
                  <PaletteItem
                    key={def.type}
                    def={def}
                    optionId={`${id}-${def.type}`}
                    active={def === current}
                    onAdd={() => add(def.type)}
                  />
                ))}
              </div>
            </div>
          );
        })}
        {!results.length && <p className="text-sm text-stone-400">No parts match “{query}”.</p>}
      </div>
    </div>
  );
});

function PaletteItem({
  def,
  optionId,
  active,
  onAdd,
}: {
  def: PartDef;
  optionId: string;
  active: boolean;
  onAdd(): void;
}) {
  const k = Math.min(1, THUMB / Math.max(def.width, def.height));
  return (
    <div
      id={optionId}
      role="option"
      aria-selected={active}
      draggable
      tabIndex={-1}
      data-palette={def.type}
      title={`Drag ${def.label} onto the canvas, or click to add it`}
      onDragStart={(e) => {
        e.dataTransfer.setData(PART_MIME, def.type);
        e.dataTransfer.effectAllowed = "copy";
      }}
      onClick={onAdd}
      className={`flex h-24 w-24 shrink-0 cursor-grab flex-col items-center justify-between rounded-md border bg-stone-900 p-2 text-center text-xs text-stone-200 hover:border-sprout lg:w-auto ${active ? "border-sprout ring-1 ring-sprout" : "border-stone-700"}`}
    >
      {/* inert: the part's web component has focusable controls of its own. */}
      <span
        aria-hidden
        inert
        className="pointer-events-none flex h-12 items-center justify-center overflow-hidden"
        style={{ width: THUMB }}
      >
        <span style={{ width: def.width * k, height: def.height * k, display: "block" }}>
          <span
            className="block origin-top-left"
            style={{ transform: `scale(${k})`, width: def.width }}
          >
            <PartView
              part={{
                id: `palette-${def.type}`,
                type: def.type,
                x: 0,
                y: 0,
                rotation: 0,
                props: { ...partDef(def.type).defaults },
              }}
            />
          </span>
        </span>
      </span>
      <span className="line-clamp-2 leading-tight">{def.label}</span>
    </div>
  );
}
