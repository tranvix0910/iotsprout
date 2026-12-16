"use client";
import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { LINE_ENDINGS, type LineEnding, type SerialLog } from "./serial";

const ROW = 18; // px, matches leading-[18px]
const OVERSCAN = 20;

/**
 * Live serial output with input. Only the rows on screen are rendered, so long logs stay
 * fast. It follows new output while scrolled to the bottom and stops when the user scrolls up.
 */
export function SerialMonitor({
  log,
  version,
  onSend,
  onClear,
  canSend,
}: {
  log: SerialLog;
  /** Changes whenever the log does, to re-render. */
  version: number;
  onSend(text: string): void;
  onClear(): void;
  canSend: boolean;
}) {
  const id = useId();
  const box = useRef<HTMLDivElement>(null);
  const [follow, setFollow] = useState(true);
  const [scroll, setScroll] = useState({ top: 0, height: 0 });
  const [input, setInput] = useState("");
  const [ending, setEnding] = useState<LineEnding>("newline");

  const rows = log.partial ? [...log.lines, log.partial] : log.lines;
  const first = Math.max(0, Math.floor(scroll.top / ROW) - OVERSCAN);
  const last = Math.min(rows.length, Math.ceil((scroll.top + scroll.height) / ROW) + OVERSCAN);

  useLayoutEffect(() => {
    const el = box.current;
    if (el && follow) el.scrollTop = el.scrollHeight;
  }, [version, follow]);

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const measure = () => setScroll({ top: el.scrollTop, height: el.clientHeight });
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const send = (e: React.FormEvent) => {
    e.preventDefault();
    if (!canSend) return;
    onSend(input + LINE_ENDINGS[ending]);
    setInput("");
  };

  return (
    <div className="flex h-full min-h-0 flex-col gap-2 text-sm">
      <div className="flex items-center gap-3 text-xs text-stone-400">
        <span data-testid="serial-count">
          {log.count.toLocaleString("en")} {log.count === 1 ? "line" : "lines"}
        </span>
        <label className="flex items-center gap-1">
          <input type="checkbox" checked={follow} onChange={(e) => setFollow(e.target.checked)} />
          Auto-scroll
        </label>
        <button type="button" onClick={onClear} className={smallButton}>
          Clear
        </button>
      </div>
      <div
        ref={box}
        data-testid="serial"
        role="log"
        aria-label="Serial output"
        tabIndex={0}
        className="min-h-0 flex-1 overflow-auto rounded-md bg-stone-900 px-2 font-mono text-xs leading-[18px] text-stone-200 focus-visible:ring-2 focus-visible:ring-sprout focus-visible:outline-none"
        onScroll={(e) => {
          const el = e.currentTarget;
          setScroll({ top: el.scrollTop, height: el.clientHeight });
          const atBottom = el.scrollHeight - el.scrollTop - el.clientHeight < ROW;
          if (atBottom !== follow) setFollow(atBottom);
        }}
      >
        <div style={{ height: rows.length * ROW, position: "relative" }}>
          {rows.slice(first, last).map((line, i) => (
            <div
              key={first + i}
              data-line
              className="absolute right-0 left-0 whitespace-pre"
              style={{ top: (first + i) * ROW, height: ROW }}
            >
              {line || " "}
            </div>
          ))}
        </div>
      </div>
      <form onSubmit={send} className="flex gap-2">
        <label htmlFor={`${id}-in`} className="sr-only">
          Send to the board
        </label>
        <input
          id={`${id}-in`}
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder={canSend ? "Send to the board" : "Run the sketch to send"}
          disabled={!canSend}
          className="min-w-0 flex-1 rounded-md border border-stone-600 bg-stone-900 px-2 py-1 font-mono text-xs text-stone-100 disabled:opacity-50"
        />
        <label htmlFor={`${id}-end`} className="sr-only">
          Line ending
        </label>
        <select
          id={`${id}-end`}
          value={ending}
          onChange={(e) => setEnding(e.target.value as LineEnding)}
          className="rounded-md border border-stone-600 bg-stone-900 px-1 text-xs text-stone-100"
        >
          <option value="none">No line ending</option>
          <option value="newline">Newline</option>
          <option value="carriage">Carriage return</option>
          <option value="both">Both NL & CR</option>
        </select>
        <button type="submit" disabled={!canSend} className={`${smallButton} disabled:opacity-50`}>
          Send
        </button>
      </form>
    </div>
  );
}

const smallButton =
  "rounded-md border border-stone-600 px-2 py-0.5 text-xs text-stone-200 hover:border-sprout focus-visible:ring-2 focus-visible:ring-sprout focus-visible:outline-none";
