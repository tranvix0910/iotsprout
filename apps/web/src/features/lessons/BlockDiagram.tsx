import { parseDiagram, type Diagram, type DiagramNode } from "@iotsprout/content/blocks";
import type { ReactNode } from "react";

/*
 * A lesson's ```blocks diagram as SVG (syntax in packages/content/src/blocks.ts): blocks on a
 * grid, ⊕ junctions with their signs, arrows between neighbours, and feedback loops routed in
 * lanes under (or over) the rows, each with its label. Drawn on the server as plain SVG, with
 * a text alternative that reads the signal path in order.
 */

const GAP = 34; // space between columns, room for an arrow
const ROW = 92;
const PAD = 22;
const BOX_H = 40;
const SUM_R = 13;
const LANE = 26;

const STYLE: Record<DiagramNode["kind"], { fill: string; stroke: string; text: string }> = {
  block: { fill: "#292524", stroke: "#a8a29e", text: "#f5f5f4" },
  io: { fill: "#1c1917", stroke: "#57534e", text: "#d6d3d1" },
  sum: { fill: "#1c1917", stroke: "#facc15", text: "#facc15" },
  state: { fill: "#1e293b", stroke: "#60a5fa", text: "#e0f2fe" },
  store: { fill: "#1f2937", stroke: "#a78bfa", text: "#ede9fe" },
  plant: { fill: "#14532d", stroke: "#4ade80", text: "#dcfce7" },
};

function width(n: DiagramNode): number {
  if (n.kind === "sum") return SUM_R * 2;
  return Math.max(56, Math.min(170, n.label.length * 7.2 + 22));
}

interface Box {
  n: DiagramNode;
  cx: number;
  cy: number;
  w: number;
  h: number;
}

/** Each column as wide as its widest node, so long rows stay readable. */
function columns(d: Diagram): { x: number[]; width: number } {
  const w = Array.from({ length: d.cols }, (_, c) =>
    Math.max(26, ...d.nodes.filter((n) => n.col === c).map(width)),
  );
  // The gap after a column fits the longest label on a forward edge leaving it.
  const byId = new Map(d.nodes.map((n) => [n.id, n]));
  const gap = w.map((_, c) =>
    Math.max(
      GAP,
      ...d.edges
        .filter(
          (e) => !e.back && e.label && byId.get(e.from)!.col === c && byId.get(e.to)!.col === c + 1,
        )
        .map((e) => e.label!.length * 6.4 + 20),
    ),
  );
  const x: number[] = [];
  let at = PAD;
  w.forEach((cw, c) => {
    x.push(at + cw / 2);
    at += cw + gap[c]!;
  });
  at -= gap.at(-1)! - GAP;
  return { x, width: at - GAP + PAD };
}

function layout(d: Diagram, colX: number[]) {
  const boxes = new Map<string, Box>();
  for (const n of d.nodes) {
    const w = width(n);
    boxes.set(n.id, {
      n,
      cx: colX[n.col]!,
      cy: PAD + (d.title ? 26 : 0) + n.row * ROW + BOX_H / 2 + 6,
      w,
      h: n.kind === "sum" ? SUM_R * 2 : BOX_H,
    });
  }
  return boxes;
}

/** The point on a box's edge facing (tx, ty). */
function port(b: Box, side: "l" | "r" | "t" | "b"): [number, number] {
  if (b.n.kind === "sum") {
    return {
      l: [b.cx - SUM_R, b.cy],
      r: [b.cx + SUM_R, b.cy],
      t: [b.cx, b.cy - SUM_R],
      b: [b.cx, b.cy + SUM_R],
    }[side] as [number, number];
  }
  return {
    l: [b.cx - b.w / 2, b.cy],
    r: [b.cx + b.w / 2, b.cy],
    t: [b.cx, b.cy - b.h / 2],
    b: [b.cx, b.cy + b.h / 2],
  }[side] as [number, number];
}

const path = (pts: [number, number][]) =>
  pts.map(([x, y], i) => `${i ? "L" : "M"}${x},${y}`).join(" ");

/** A readable sentence of the main path and loops, for screen readers. */
function describe(d: Diagram): string {
  const label = (id: string) => {
    const n = d.nodes.find((x) => x.id === id)!;
    return n.kind === "sum" ? "a summing junction" : n.label;
  };
  const fwd = d.edges.filter((e) => !e.back).map((e) => `${label(e.from)} to ${label(e.to)}`);
  const back = d.edges
    .filter((e) => e.back)
    .map((e) => `${label(e.from)} fed back to ${label(e.to)}${e.label ? ` as ${e.label}` : ""}`);
  return [d.title, fwd.join(", "), back.length ? `Feedback: ${back.join("; ")}` : ""]
    .filter(Boolean)
    .join(". ");
}

export function BlockDiagram({ source }: { source: string }) {
  let d: Diagram;
  try {
    d = parseDiagram(source);
  } catch (e) {
    // The content tests reject broken diagrams; show the text if one slips through.
    return (
      <pre className="my-3 overflow-x-auto rounded-md bg-stone-900 p-3 font-mono text-xs text-amber-300">
        {`Diagram error: ${(e as Error).message}\n\n${source}`}
      </pre>
    );
  }
  const cols = columns(d);
  const boxes = layout(d, cols.x);
  const span = (e: Diagram["edges"][number]) =>
    Math.abs(boxes.get(e.from)!.cx - boxes.get(e.to)!.cx);
  // Widest loop first: it takes the lowest lane, so nested loops never cross.
  const backs = d.edges
    .filter((e) => e.back || boxes.get(e.to)!.n.col < boxes.get(e.from)!.n.col)
    .sort((a, b) => span(b) - span(a));
  const lanesBelow = backs.length;
  const top = PAD + (d.title ? 26 : 0);
  const bottomOfRows = top + (d.rows - 1) * ROW + BOX_H + 12;
  const W = cols.width;
  const H = bottomOfRows + lanesBelow * LANE + PAD + (d.notes.length ? 18 : 0);
  const id = `bd-${Math.abs([...source].reduce((h, c) => (h * 31 + c.charCodeAt(0)) | 0, 7))}`;

  const lines: ReactNode[] = [];
  const labels: ReactNode[] = [];
  const signs: ReactNode[] = [];

  const sign = (b: Box, side: "l" | "t" | "b" | "r", s: "+" | "-" | undefined) => {
    if (!s || b.n.kind !== "sum") return;
    const [x, y] = port(b, side);
    const dx = side === "l" ? -9 : side === "r" ? 9 : -10;
    const dy = side === "b" ? 12 : side === "t" ? -6 : -7;
    signs.push(
      <text
        key={`s${signs.length}`}
        x={x + dx}
        y={y + dy}
        fontSize={13}
        fill="#facc15"
        textAnchor="middle"
        fontWeight={700}
      >
        {s === "-" ? "−" : "+"}
      </text>,
    );
  };

  // Forward edges: straight between neighbours on a row, an elbow between rows.
  d.edges
    .filter((e) => !backs.includes(e))
    .forEach((e, i) => {
      const a = boxes.get(e.from)!;
      const b = boxes.get(e.to)!;
      let pts: [number, number][];
      let side: "l" | "t" | "b" = "l";
      if (a.n.row === b.n.row) pts = [port(a, "r"), port(b, "l")];
      else if (a.n.col === b.n.col) {
        side = b.cy > a.cy ? "t" : "b";
        pts = [port(a, b.cy > a.cy ? "b" : "t"), port(b, side)];
      } else {
        const [x1, y1] = port(a, "r");
        const [x2, y2] = port(b, "l");
        const mx = (x1 + x2) / 2;
        pts = [
          [x1, y1],
          [mx, y1],
          [mx, y2],
          [x2, y2],
        ];
      }
      lines.push(
        <path
          key={`f${i}`}
          d={path(pts)}
          fill="none"
          stroke="#d6d3d1"
          strokeWidth={1.6}
          markerEnd={e.arrow ? `url(#${id}-a)` : undefined}
        />,
      );
      if (e.label) {
        // On an elbow, label the last leg (next to the target) so a fan-out's labels stay apart.
        const [x1, y1] = pts.length > 2 ? pts.at(-2)! : pts[0]!;
        const [x2, y2] = pts.at(-1)!;
        labels.push(
          <text
            key={`fl${i}`}
            x={(x1 + x2) / 2}
            y={Math.min(y1, y2) - 6}
            fontSize={10.5}
            fill="#a8a29e"
            textAnchor="middle"
          >
            {e.label}
          </text>,
        );
      }
      sign(b, side, e.sign);
    });

  // Feedback edges: down from the source, along a lane under the rows, up into the target.
  backs.forEach((e, i) => {
    const a = boxes.get(e.from)!;
    const b = boxes.get(e.to)!;
    const laneY = bottomOfRows + (lanesBelow - 1 - i) * LANE + LANE * 0.6;
    const [ax, ay] = port(a, "b");
    const [bx, by] = port(b, "b");
    // Leave from the right of the source when it is the last block on its row, as a tap off its output.
    const tapX = ax + (a.n.kind === "sum" ? 0 : Math.min(a.w / 2 - 10, 18 + i * 8));
    const pts: [number, number][] = [
      [tapX, ay],
      [tapX, laneY],
      [bx, laneY],
      [bx, by],
    ];
    lines.push(
      <path
        key={`b${i}`}
        d={path(pts)}
        fill="none"
        stroke="#facc15"
        strokeWidth={1.6}
        strokeOpacity={0.9}
        markerEnd={`url(#${id}-ay)`}
      />,
    );
    lines.push(<circle key={`bt${i}`} cx={tapX} cy={ay} r={2.6} fill="#facc15" />);
    if (e.label)
      labels.push(
        <g key={`bl${i}`}>
          <rect
            x={(tapX + bx) / 2 - e.label.length * 3.3 - 6}
            y={laneY - 9}
            width={e.label.length * 6.6 + 12}
            height={17}
            rx={4}
            fill="#1c1917"
          />
          <text x={(tapX + bx) / 2} y={laneY + 4} fontSize={11} fill="#fde68a" textAnchor="middle">
            {e.label}
          </text>
        </g>,
      );
    sign(b, "b", e.sign ?? "-");
  });

  return (
    <figure
      className="my-4 overflow-x-auto rounded-lg border border-stone-800 bg-stone-950/60 p-2 focus-visible:outline-2 focus-visible:outline-sprout"
      data-testid="block-diagram"
      // Wide diagrams scroll sideways: keyboard users need a focus stop to scroll them.
      tabIndex={0}
      aria-label={d.title ?? "Block diagram"}
    >
      <svg
        viewBox={`0 0 ${W} ${H}`}
        width={W}
        height={H}
        role="img"
        aria-label={describe(d)}
        className="mx-auto block h-auto max-w-full"
        // Shrink to fit, but never so far that the labels get unreadable; scroll instead.
        style={{ minWidth: Math.round(W * 0.8) }}
        fontFamily="ui-sans-serif, system-ui, sans-serif"
      >
        <defs>
          {[
            ["a", "#d6d3d1"],
            ["ay", "#facc15"],
          ].map(([k, c]) => (
            <marker
              key={k}
              id={`${id}-${k}`}
              viewBox="0 0 10 10"
              refX={9}
              refY={5}
              markerWidth={7}
              markerHeight={7}
              orient="auto-start-reverse"
            >
              <path d="M0,0 L10,5 L0,10 z" fill={c} />
            </marker>
          ))}
        </defs>
        {d.title && (
          <text x={PAD} y={PAD + 6} fontSize={13} fontWeight={600} fill="#e7e5e4">
            {d.title}
          </text>
        )}
        {lines}
        {[...boxes.values()].map((b) => {
          const s = STYLE[b.n.kind];
          if (b.n.kind === "sum")
            return (
              <g key={b.n.id}>
                <circle
                  cx={b.cx}
                  cy={b.cy}
                  r={SUM_R}
                  fill={s.fill}
                  stroke={s.stroke}
                  strokeWidth={1.8}
                />
                <path
                  d={`M${b.cx - 7},${b.cy} H${b.cx + 7} M${b.cx},${b.cy - 7} V${b.cy + 7}`}
                  stroke={s.stroke}
                  strokeWidth={1.6}
                />
              </g>
            );
          const rx = b.n.kind === "io" ? BOX_H / 2 : b.n.kind === "state" ? 14 : 6;
          return (
            <g key={b.n.id}>
              <rect
                x={b.cx - b.w / 2}
                y={b.cy - b.h / 2}
                width={b.w}
                height={b.h}
                rx={rx}
                fill={s.fill}
                stroke={s.stroke}
                strokeWidth={1.4}
              />
              {b.n.kind === "store" && (
                <path
                  d={`M${b.cx - b.w / 2},${b.cy - b.h / 2 + 6} H${b.cx + b.w / 2}`}
                  stroke={s.stroke}
                  strokeWidth={1}
                />
              )}
              <text
                x={b.cx}
                y={b.cy + 4.5}
                fontSize={12.5}
                fill={s.text}
                textAnchor="middle"
                fontFamily={/^[A-Z0-9_]+$/.test(b.n.label) ? "ui-monospace, monospace" : undefined}
              >
                {b.n.label}
              </text>
            </g>
          );
        })}
        {labels}
        {signs}
        {d.notes.map((note, i) => {
          const b = boxes.get(note.node)!;
          return (
            <text
              key={`n${i}`}
              x={b.cx}
              y={b.cy - b.h / 2 - (b.n.kind === "sum" ? 14 : 8)}
              fontSize={10.5}
              fill="#a8a29e"
              textAnchor="middle"
              fontStyle="italic"
            >
              {note.text}
            </text>
          );
        })}
      </svg>
    </figure>
  );
}
