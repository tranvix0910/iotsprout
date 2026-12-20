import { partDef, type Part, type Project, type Wire } from "@iotsprout/circuit";
import { GRID, wirePath, type Point } from "./geometry";

/**
 * Automatic wire routing. A wire with no bend points of its own is routed on the grid: it
 * leaves its pin straight out of the part, goes around other parts, and keeps off the lanes
 * earlier wires already use, with as few corners as it can. Wires the learner bent by hand
 * keep their own path.
 */

interface Box {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

/** The part's outline on the canvas, after rotation about its centre. */
export function partBox(part: Part): Box {
  const def = partDef(part.type);
  const turned = part.rotation === 90 || part.rotation === 270;
  const [w, h] = turned ? [def.height, def.width] : [def.width, def.height];
  const cx = part.x + def.width / 2;
  const cy = part.y + def.height / 2;
  return { x0: cx - w / 2, y0: cy - h / 2, x1: cx + w / 2, y1: cy + h / 2 };
}

// Directions: 0 right, 1 left, 2 down, 3 up. -1 means any.
const DX = [1, -1, 0, 0];
const DY = [0, 0, 1, -1];
const reverse = (d: number) => d ^ 1;

/** A pin within this distance of its part's edge leaves the part through that edge. */
const EDGE = 2 * GRID;
/** How far past the two ends the search may wander. */
const MARGIN = 12 * GRID;
const BEND = 80; // extra cost per corner, in px: a few px of detour beats a jog
const INSIDE = 25; // cost multiplier for running over a part
const SHARED = 40; // extra cost per px on a lane another wire uses
const TOUCH = 10; // extra cost for a corner point another wire passes through
const MAX_STEPS = 300_000;
/** Wires run on lanes this far apart: wide enough to tell wires apart, and 4× fewer nodes. */
const LANE = 2 * GRID;

/**
 * Which way a pin deep inside its part faces: a pin in a column of pins faces sideways, away
 * from the part's other pins (the right header of a driver whose motor is drawn beside it).
 */
function facing(part: Part, pin: string): number {
  const def = partDef(part.type);
  const me = def.pins.find((x) => x.name === pin)!;
  const others = def.pins.filter((x) => x !== me);
  const meanX = others.reduce((s, x) => s + x.x, 0) / (others.length || 1);
  const meanY = others.reduce((s, x) => s + x.y, 0) / (others.length || 1);
  // The pin's header is the longer line of pins it sits in: a column faces sideways, a row
  // faces up or down.
  const column = others.filter((x) => x.x === me.x).length;
  const row = others.filter((x) => x.y === me.y).length;
  if (!column && !row) return -1;
  const local = column >= row ? (me.x >= meanX ? 0 : 1) : me.y >= meanY ? 2 : 3;
  // Turn the local direction with the part: 90° clockwise maps right→down→left→up.
  const ring = [0, 2, 1, 3];
  return ring[(ring.indexOf(local) + part.rotation / 90) % 4]!;
}

/** Where the wire starts on the grid: a little outside the edge the pin faces. */
function exit(p: Point, part: Part, pin: string): { at: Point; dir: number } {
  const b = partBox(part);
  const d = [b.x1 - p[0], p[0] - b.x0, b.y1 - p[1], p[1] - b.y0];
  let dir = d.indexOf(Math.min(...d));
  // A pin on the outline leaves through it. A pin in a header row or column leaves away
  // from the part's other pins, even when it sits near a corner.
  if (d[dir]! > 1) {
    if (part.type.startsWith("breadboard")) return { at: p, dir: -1 }; // holes leave any way
    // A pin in a header leaves away from the part's other pins, even near a corner.
    const f = facing(part, pin);
    if (f < 0 && d[dir]! > EDGE) return { at: p, dir: -1 };
    if (f >= 0) dir = f;
    // A header inside the drawing (a driver beside its motor): step one grid off the pin.
    if (d[dir]! > EDGE) return { at: [p[0] + DX[dir]! * GRID, p[1] + DY[dir]! * GRID], dir };
  }
  const out = [
    [Math.ceil((b.x1 + GRID) / GRID) * GRID, p[1]],
    [Math.floor((b.x0 - GRID) / GRID) * GRID, p[1]],
    [p[0], Math.ceil((b.y1 + GRID) / GRID) * GRID],
    [p[0], Math.floor((b.y0 - GRID) / GRID) * GRID],
  ] as Point[];
  return { at: out[dir]!, dir };
}

interface Used {
  /** Straight pieces of wires routed so far, with the net each belongs to. */
  segs: [Point, Point, number][];
  nodes: Set<string>;
}

/** Whether (x, y) lies on a wire routed so far. */
const onWire = (used: Used, net: number, x: number, y: number) =>
  used.segs.some(
    ([p, q, n]) =>
      (n !== net &&
        p[0] === q[0] &&
        x === p[0] &&
        y > Math.min(p[1], q[1]) &&
        y < Math.max(p[1], q[1])) ||
      (p[1] === q[1] && y === p[1] && x > Math.min(p[0], q[0]) && x < Math.max(p[0], q[0])),
  );

/** Grid lines every GRID px plus the exact lines of both ends, inside the search region. */
function lines(lo: number, hi: number, extra: number[]): number[] {
  const out = new Set(extra);
  for (let v = Math.floor(lo / LANE) * LANE; v <= hi; v += LANE) out.add(v);
  return [...out].sort((a, b) => a - b);
}

/** Cheapest corner path from a to b on the grid, or undefined if the search gives up. */
function search(
  a: { at: Point; dir: number },
  b: { at: Point; dir: number },
  boxes: Box[],
  used: Used,
  net: number,
): Point[] | undefined {
  const xs = lines(Math.min(a.at[0], b.at[0]) - MARGIN, Math.max(a.at[0], b.at[0]) + MARGIN, [
    a.at[0],
    b.at[0],
  ]);
  const ys = lines(Math.min(a.at[1], b.at[1]) - MARGIN, Math.max(a.at[1], b.at[1]) + MARGIN, [
    a.at[1],
    b.at[1],
  ]);
  const near = boxes
    .map((q) => ({
      x0: q.x0 - GRID / 2,
      y0: q.y0 - GRID / 2,
      x1: q.x1 + GRID / 2,
      y1: q.y1 + GRID / 2,
    }))
    .filter((q) => q.x1 > xs[0]! && q.x0 < xs.at(-1)! && q.y1 > ys[0]! && q.y0 < ys.at(-1)!);
  const inside = (x: number, y: number) =>
    near.some((q) => x > q.x0 && x < q.x1 && y > q.y0 && y < q.y1);

  const W = xs.length;
  const H = ys.length;
  const si = xs.indexOf(a.at[0]) + ys.indexOf(a.at[1]) * W;
  const ti = xs.indexOf(b.at[0]) + ys.indexOf(b.at[1]) * W;
  const want = b.dir < 0 ? -1 : reverse(b.dir); // arrive heading into the target part
  const tx = b.at[0];
  const ty = b.at[1];
  // Distance left plus one corner when not yet in line, a little overweighted: the search
  // then heads for the target first and gives up a few px of optimality for speed.
  const guess = (x: number, y: number) =>
    1.2 * (Math.abs(x - tx) + Math.abs(y - ty) + (x !== tx && y !== ty ? BEND : 0));

  // Cost of the step from node n to its right (hx) or down (vy) neighbour, worked out once.
  const hx = new Float64Array(W * H);
  const vy = new Float64Array(W * H);
  const bendAt = new Float64Array(W * H);
  for (let j = 0; j < H; j++)
    for (let i = 0; i < W; i++) {
      const n = i + j * W;
      const [x, y] = [xs[i]!, ys[j]!];
      bendAt[n] = BEND + (used.nodes.has(`${x},${y}`) ? TOUCH : 0);
      if (i + 1 < W) {
        const len = xs[i + 1]! - x;
        hx[n] =
          len +
          (inside(x + len / 2, y) ? len * INSIDE : 0) +
          (onWire(used, net, x + len / 2, y) ? len * SHARED : 0);
      }
      if (j + 1 < H) {
        const len = ys[j + 1]! - y;
        vy[n] =
          len +
          (inside(x, y + len / 2) ? len * INSIDE : 0) +
          (onWire(used, net, x, y + len / 2) ? len * SHARED : 0);
      }
    }

  // State = node * 4 + direction of travel into the node.
  const cost = new Float64Array(W * H * 4).fill(Infinity);
  const from = new Int32Array(W * H * 4).fill(-1);
  const done = new Uint8Array(W * H * 4);
  const heap = new MinHeap();
  const startDirs = a.dir < 0 ? [0, 1, 2, 3] : [a.dir];
  for (const d of startDirs) {
    cost[si * 4 + d] = 0;
    heap.push(si * 4 + d, guess(a.at[0], a.at[1]));
  }

  let steps = 0;
  let goal = -1;
  while (heap.size) {
    const s = heap.pop();
    if (done[s]) continue;
    done[s] = 1;
    if (++steps > MAX_STEPS) return undefined;
    const node = s >> 2;
    const dir = s & 3;
    if (node === ti) {
      goal = s;
      break;
    }
    const i = node % W;
    const j = (node / W) | 0;
    for (let d = 0; d < 4; d++) {
      if (d === reverse(dir)) continue;
      const ni = i + DX[d]!;
      const nj = j + DY[d]!;
      if (ni < 0 || nj < 0 || ni >= W || nj >= H) continue;
      const n = ni + nj * W;
      let c = cost[s]! + (d === 0 ? hx[node]! : d === 1 ? hx[n]! : d === 2 ? vy[node]! : vy[n]!);
      if (d !== dir) c += bendAt[node]!;
      if (n === ti && want >= 0 && d !== want) c += BEND;
      const t = n * 4 + d;
      if (c < cost[t]!) {
        cost[t] = c;
        from[t] = s;
        heap.push(t, c + guess(xs[ni]!, ys[nj]!));
      }
    }
  }
  if (goal < 0) return undefined;

  const out: Point[] = [];
  for (let s = goal; s >= 0; s = from[s]!) {
    const node = s >> 2;
    out.push([xs[node % W]!, ys[(node / W) | 0]!]);
  }
  return out.reverse();
}

/** Drop points that sit on a straight line between their neighbours. */
export function corners(path: Point[]): Point[] {
  const out: Point[] = [];
  for (const p of path) {
    const prev = out.at(-1);
    if (prev && prev[0] === p[0] && prev[1] === p[1]) continue;
    const prev2 = out.at(-2);
    if (
      prev &&
      prev2 &&
      ((prev2[0] === prev[0] && prev[0] === p[0]) || (prev2[1] === prev[1] && prev[1] === p[1]))
    )
      out.pop();
    out.push(p);
  }
  return out;
}

/** Corner points of every wire, by wire id. Same project in, same paths out. */
export function routeWires(project: Project): Map<string, Point[]> {
  const parts = new Map(project.parts.map((p) => [p.id, p]));
  const boxes = project.parts.filter((p) => !p.type.startsWith("breadboard")).map(partBox);
  const used: Used = { segs: [], nodes: new Set() };
  const paths = new Map<string, Point[]>();
  const auto: { wire: Wire; a: Point; b: Point }[] = [];
  // Wires joined pin to pin are one net; they may share a lane like a bus.
  const root = new Map<string, string>();
  const find = (k: string): string => {
    const r = root.get(k) ?? k;
    if (r === k) return k;
    const top = find(r);
    root.set(k, top);
    return top;
  };
  const key = (r: Wire["from"]) => `${r.part}:${r.pin}`;
  for (const w of project.wires) root.set(find(key(w.from)), find(key(w.to)));
  const nets = new Map<string, number>();
  const netOf = (w: Wire) => {
    const r = find(key(w.from));
    if (!nets.has(r)) nets.set(r, nets.size);
    return nets.get(r)!;
  };
  /** Note a routed path so later wires keep off it. */
  const mark = (path: Point[], net: number) => {
    for (let i = 0; i + 1 < path.length; i++) used.segs.push([path[i]!, path[i + 1]!, net]);
    for (const p of path) used.nodes.add(`${p[0]},${p[1]}`);
  };

  for (const w of project.wires) {
    const path = wirePath(project, w);
    if (!path) continue;
    if (w.points.length) {
      paths.set(w.id, path);
      mark(path, netOf(w));
    } else auto.push({ wire: w, a: path[0]!, b: path.at(-1)! });
  }
  // Short wires first: they have the fewest ways round, so they get the direct lanes.
  const span = (x: { a: Point; b: Point }) => Math.abs(x.a[0] - x.b[0]) + Math.abs(x.a[1] - x.b[1]);
  auto.sort((x, y) => span(x) - span(y) || (x.wire.id < y.wire.id ? -1 : 1));

  for (const { wire, a, b } of auto) {
    const ea = exit(a, parts.get(wire.from.part)!, wire.from.pin);
    const eb = exit(b, parts.get(wire.to.part)!, wire.to.pin);
    const mid = search(ea, eb, boxes, used, netOf(wire));
    const path = mid ? corners([a, ...mid, b]) : wirePath(project, wire)!;
    mark(path, netOf(wire));
    paths.set(wire.id, path);
  }
  return paths;
}

/** Binary min-heap of integer states keyed by priority. */
class MinHeap {
  private items: number[] = [];
  private keys: number[] = [];
  get size() {
    return this.items.length;
  }
  push(item: number, key: number) {
    const { items, keys } = this;
    let i = items.length;
    items.push(item);
    keys.push(key);
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (keys[p]! <= key) break;
      items[i] = items[p]!;
      keys[i] = keys[p]!;
      i = p;
    }
    items[i] = item;
    keys[i] = key;
  }
  pop(): number {
    const { items, keys } = this;
    const top = items[0]!;
    const item = items.pop()!;
    const key = keys.pop()!;
    const n = items.length;
    if (n) {
      let i = 0;
      for (;;) {
        let c = 2 * i + 1;
        if (c >= n) break;
        if (c + 1 < n && keys[c + 1]! < keys[c]!) c++;
        if (keys[c]! >= key) break;
        items[i] = items[c]!;
        keys[i] = keys[c]!;
        i = c;
      }
      items[i] = item;
      keys[i] = key;
    }
    return top;
  }
}
