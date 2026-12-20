/*
 * Block diagrams for lessons: a ```blocks code block in lesson.md, parsed here and drawn as SVG
 * by the web app (apps/web/src/features/lessons/BlockDiagram.tsx). The text stays readable as
 * plain text, and the parser rejects mistakes so a lesson with a broken diagram fails its tests.
 *
 * Syntax, one statement per line (# starts a comment):
 *
 *   title Cascaded angle and rate control
 *   row  in:"want angle" -> s1:sum -> kp:"ANGLE_KP" -> r:"want rate" -> s2:sum -> mix:"mixer"
 *   row  imu:"IMU"@2 gyro:"gyro rate"@4      # a second row; @n puts a node in column n
 *   edge mix -> drone "thrust"               # an extra edge, with an optional label
 *   back drone -> s2 "rate (gyro)"           # a feedback edge, drawn under the rows
 *   note s1 "error = want − measured"
 *
 * Node ids are lower-case words; a node is `id`, `id:"Label"` or `id:kind` / `id:kind:"Label"`,
 * with kind one of block (default), sum (a ⊕ junction), io (a rounded end), state (a state
 * machine's circle-ish box), store (a data store) or plant (the thing being controlled).
 * `->` between nodes on a row draws an arrow; `--` a line without one. A `back` edge, or an
 * `edge` that skips back to an earlier column, routes as a loop beneath the diagram.
 */

export type NodeKind = "block" | "sum" | "io" | "state" | "store" | "plant";

export interface DiagramNode {
  id: string;
  label: string;
  kind: NodeKind;
  row: number;
  col: number;
}

export interface DiagramEdge {
  from: string;
  to: string;
  label?: string;
  /** Drawn as a feedback loop under the rows (or over them with `over`). */
  back: boolean;
  arrow: boolean;
  /** For a sum junction: the sign at the input this edge arrives at. */
  sign?: "+" | "-";
}

export interface Diagram {
  title?: string;
  nodes: DiagramNode[];
  edges: DiagramEdge[];
  notes: { node: string; text: string }[];
  rows: number;
  cols: number;
}

const KINDS = new Set<NodeKind>(["block", "sum", "io", "state", "store", "plant"]);
const NODE = /^([a-z][a-z0-9_]*)(?::([a-z]+))?(?::"([^"]*)")?(?::"([^"]*)")?(?:@(\d+))?$/;

export class DiagramError extends Error {}

/** Splits a row into node tokens and the connectors between them, keeping quoted labels whole. */
function tokens(line: string): string[] {
  const out: string[] = [];
  let cur = "";
  let quoted = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i]!;
    if (ch === '"') quoted = !quoted;
    if (!quoted && (line.startsWith("->", i) || line.startsWith("--", i))) {
      if (cur.trim()) out.push(cur.trim());
      out.push(line.slice(i, i + 2));
      cur = "";
      i++;
      continue;
    }
    if (!quoted && /\s/.test(ch)) {
      if (cur.trim()) out.push(cur.trim());
      cur = "";
      continue;
    }
    cur += ch;
  }
  if (quoted) throw new DiagramError(`unclosed quote in "${line}"`);
  if (cur.trim()) out.push(cur.trim());
  return out;
}

function edgeArgs(
  rest: string,
  what: string,
): { from: string; to: string; label?: string; arrow: boolean; sign?: "+" | "-" } {
  const m =
    /^([a-z][a-z0-9_]*)\s*(->|--)\s*([a-z][a-z0-9_]*)(?:\s+([+-]))?(?:\s+"([^"]*)")?\s*$/.exec(
      rest,
    );
  if (!m)
    throw new DiagramError(`${what} needs "a -> b" with an optional sign and "label": ${rest}`);
  return {
    from: m[1]!,
    arrow: m[2] === "->",
    to: m[3]!,
    sign: m[4] as "+" | "-" | undefined,
    label: m[5],
  };
}

export function parseDiagram(source: string): Diagram {
  const nodes = new Map<string, DiagramNode>();
  const edges: DiagramEdge[] = [];
  const notes: Diagram["notes"] = [];
  let title: string | undefined;
  let row = -1;
  for (const raw of source.split("\n")) {
    const line = raw
      .replace(/\s+#.*$/, "")
      .replace(/^#.*$/, "")
      .trim();
    if (!line) continue;
    const [word] = line.split(/\s+/, 1);
    const rest = line.slice(word!.length).trim();
    if (word === "title") {
      title = rest.replace(/^"|"$/g, "");
    } else if (word === "row") {
      row++;
      let col = 0;
      let pending: { arrow: boolean } | undefined;
      let prev: DiagramNode | undefined;
      for (const t of tokens(rest)) {
        if (t === "->" || t === "--") {
          if (!prev) throw new DiagramError(`row ${row + 1} starts with ${t}`);
          pending = { arrow: t === "->" };
          continue;
        }
        const m = NODE.exec(t);
        if (!m) throw new DiagramError(`not a node: ${t} (use id, id:"Label" or id:kind:"Label")`);
        const [, id, kindOrNothing, l1, l2, at] = m;
        let kind: NodeKind = "block";
        let label = id!;
        if (kindOrNothing) {
          if (!KINDS.has(kindOrNothing as NodeKind))
            throw new DiagramError(`unknown kind "${kindOrNothing}" for ${id}`);
          kind = kindOrNothing as NodeKind;
          label = kind === "sum" ? "" : id!;
        }
        if (l1 !== undefined) label = l2 ?? l1;
        if (at !== undefined) col = Number(at);
        if (nodes.has(id!)) throw new DiagramError(`node "${id}" appears twice`);
        const node: DiagramNode = { id: id!, label, kind, row, col };
        nodes.set(id!, node);
        if (pending && prev)
          edges.push({ from: prev.id, to: node.id, arrow: pending.arrow, back: false });
        pending = undefined;
        prev = node;
        col++;
      }
      if (pending) throw new DiagramError(`row ${row + 1} ends with an arrow`);
    } else if (word === "edge" || word === "back") {
      const e = edgeArgs(rest, word);
      edges.push({ ...e, back: word === "back" });
    } else if (word === "sign") {
      const m = /^([a-z][a-z0-9_]*)\s*->\s*([a-z][a-z0-9_]*)\s+([+-])$/.exec(rest);
      if (!m) throw new DiagramError(`sign needs "a -> b +" or "a -> b -": ${rest}`);
      const e = edges.find((x) => x.from === m[1] && x.to === m[2]);
      if (!e) throw new DiagramError(`sign: no edge ${m[1]} -> ${m[2]}`);
      e.sign = m[3] as "+" | "-";
    } else if (word === "note") {
      const m = /^([a-z][a-z0-9_]*)\s+"([^"]*)"$/.exec(rest);
      if (!m) throw new DiagramError(`note needs a node and "text": ${rest}`);
      notes.push({ node: m[1]!, text: m[2]! });
    } else {
      throw new DiagramError(
        `unknown statement "${word}" (use title, row, edge, back, sign or note)`,
      );
    }
  }
  if (!nodes.size) throw new DiagramError("a diagram needs at least one row");
  for (const e of edges)
    for (const end of [e.from, e.to])
      if (!nodes.has(end)) throw new DiagramError(`edge ${e.from} -> ${e.to}: no node "${end}"`);
  for (const n of notes)
    if (!nodes.has(n.node)) throw new DiagramError(`note on unknown node "${n.node}"`);
  // An edge into a sum junction from a back loop is negative feedback unless told otherwise.
  for (const e of edges) {
    if (e.sign) continue;
    if (nodes.get(e.to)!.kind === "sum") e.sign = e.back ? "-" : "+";
  }
  const list = [...nodes.values()];
  return {
    title,
    nodes: list,
    edges,
    notes,
    rows: row + 1,
    cols: Math.max(...list.map((n) => n.col)) + 1,
  };
}

/** Every ```blocks block in a lesson, parsed; throws with the block's number on the first error. */
export const BLOCKS_BLOCK = /^```blocks\n([\s\S]*?)\n```$/gm;

export function lessonDiagrams(markdown: string): Diagram[] {
  const out: Diagram[] = [];
  let i = 0;
  for (const m of markdown.matchAll(BLOCKS_BLOCK)) {
    i++;
    try {
      out.push(parseDiagram(m[1]!));
    } catch (e) {
      throw new DiagramError(`block diagram ${i}: ${(e as Error).message}`, { cause: e });
    }
  }
  return out;
}
