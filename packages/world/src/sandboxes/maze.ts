import { Rng } from "../rng";
import type { WorldSpecInput } from "../worldSpec";

export interface MazeOptions {
  /** Cells per side (Micromouse uses 16). */
  cells?: number;
  /** Cell size, m (Micromouse: 0.18). */
  cell?: number;
  seed?: number;
  /**
   * Where the goal is: the far corner cell, or the 2 × 2 cells in the middle as in Micromouse
   * (an even number of cells; the walls inside the 2 × 2 are removed).
   */
  goal?: "corner" | "center";
}

/**
 * A perfect maze (exactly one path between any two cells) carved by a depth-first search
 * with a seeded RNG, so the same seed always gives the same maze. The robot starts in the
 * corner cell (0, 0) facing +x; the goal is the far corner, or the middle 2 × 2 cells. Walls are
 * 5 cm high and 12 mm thick, as in Micromouse.
 */
export function maze({
  cells = 8,
  cell = 0.18,
  seed = 1,
  goal = "corner",
}: MazeOptions = {}): WorldSpecInput {
  if (goal === "center" && cells % 2) throw new Error("A centre goal needs an even maze size");
  const rng = new Rng(seed);
  const n = cells;
  // east[i][j]: wall on the +x side of cell (i, j); south[i][j]: wall on its +z side.
  const east = Array.from({ length: n }, () => Array<boolean>(n).fill(true));
  const south = Array.from({ length: n }, () => Array<boolean>(n).fill(true));
  const seen = Array.from({ length: n }, () => Array<boolean>(n).fill(false));
  const stack: [number, number][] = [[0, 0]];
  seen[0]![0] = true;
  while (stack.length) {
    const [i, j] = stack.at(-1)!;
    const next = (
      [
        [i + 1, j],
        [i - 1, j],
        [i, j + 1],
        [i, j - 1],
      ] as [number, number][]
    ).filter(([a, b]) => a >= 0 && b >= 0 && a < n && b < n && !seen[a]![b]);
    if (!next.length) {
      stack.pop();
      continue;
    }
    const [a, b] = next[rng.int(next.length)]!;
    if (a > i) east[i]![j] = false;
    else if (a < i) east[a]![j] = false;
    else if (b > j) south[i]![j] = false;
    else south[i]![b] = false;
    seen[a]![b] = true;
    stack.push([a, b]);
  }

  const mid = cells / 2;
  if (goal === "center") {
    // Open the Micromouse goal square: the walls between its four cells.
    east[mid - 1]![mid - 1] = east[mid - 1]![mid] = false;
    south[mid - 1]![mid - 1] = south[mid]![mid - 1] = false;
  }
  // Cell (i, j) spans x in [i, i+1]·cell and z in [j, j+1]·cell, origin at the maze corner.
  const walls: NonNullable<WorldSpecInput["walls"]> = [];
  const add = (x0: number, z0: number, x1: number, z1: number) =>
    walls.push({ from: [x0 * cell, z0 * cell], to: [x1 * cell, z1 * cell], height: 0.05 });
  add(0, 0, n, 0);
  add(0, 0, 0, n);
  for (let i = 0; i < n; i++)
    for (let j = 0; j < n; j++) {
      if (east[i]![j]) add(i + 1, j, i + 1, j + 1);
      if (south[i]![j]) add(i, j + 1, i + 1, j + 1);
    }
  const c = (k: number) => (k + 0.5) * cell;
  return {
    version: 1,
    name: `Maze ${n}×${n} (seed ${seed})`,
    // The floor is centred on the origin and the maze runs from 0 to n·cell: twice its size
    // plus a margin covers it.
    floor: { kind: "flat", size: [2 * n * cell + 1, 2 * n * cell + 1] },
    walls,
    spawn: { position: [c(0), c(0)], heading: 0 },
    goals: [
      goal === "center"
        ? { id: "goal", center: [mid * cell, mid * cell], halfSize: [cell, cell] }
        : { id: "goal", center: [c(n - 1), c(n - 1)], halfSize: [cell / 2, cell / 2] },
    ],
  };
}

/** Whether a wall blocks the way from cell (i, j) to its neighbour, read back from a spec. */
export function mazeOpenings(spec: WorldSpecInput, cells: number, cell: number) {
  // Walls are stored in metres; queries are in grid corner indices.
  const key = (a: [number, number], b: [number, number]) =>
    [a.join(","), b.join(",")].sort().join("|");
  const grid = (p: [number, number]): [number, number] => [
    Math.round(p[0] / cell),
    Math.round(p[1] / cell),
  ];
  const walls = new Set((spec.walls ?? []).map((w) => key(grid(w.from), grid(w.to))));
  return {
    east: (i: number, j: number) => i < cells - 1 && !walls.has(key([i + 1, j], [i + 1, j + 1])),
    south: (i: number, j: number) => j < cells - 1 && !walls.has(key([i, j + 1], [i + 1, j + 1])),
  };
}
