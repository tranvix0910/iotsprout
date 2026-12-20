import type { WorldSpecInput } from "../worldSpec";

/*
 * Aircraft sandboxes (T15.22). The airfield is a 400 × 300 m grass field with a 100 m mown
 * runway along x (painted as a wide line), the landing zone on its east half and markers at the
 * circuit's corners. Planes start at the west end facing east; the circuit is flown left-hand
 * (turns to the north, −z). Grass friction 0.6, and the planes' wheels add rolling resistance.
 */

/** Runway: centre line z = 0, from x = −60 to x = 40. */
export const RUNWAY = { from: -60, to: 40, width: 8 } as const;

/**
 * The left-hand circuit every plane lesson flies: climb out east, then the corners in order
 * (x, z, height above the field, m). Corners are visit zones in the WorldSpec.
 */
export const CIRCUIT: [number, number, number][] = [
  [40, 0, 8],
  [65, -44, 10],
  [-100, -44, 10],
  [-128, -25, 8],
];

/** The airfield with a takeoff spawn on the runway's west end. */
export function airfield(spawnSpeed?: number, elevation?: number): WorldSpecInput {
  return {
    version: 1,
    name: "Airfield",
    floor: {
      kind: "flat",
      size: [400, 300],
      color: "#6f9e4f",
      friction: 0.6,
      // The runway's edges and centre line; the strip itself is an obstacle slab (below).
      lines: [
        {
          points: [
            [RUNWAY.from, 0],
            [RUNWAY.to, 0],
          ],
          width: 0.3,
          color: "#f5f5f4",
        },
        {
          points: [
            [RUNWAY.from, -4],
            [RUNWAY.to, -4],
          ],
          width: 0.2,
          color: "#f5f5f4",
        },
        {
          points: [
            [RUNWAY.from, 4],
            [RUNWAY.to, 4],
          ],
          width: 0.2,
          color: "#f5f5f4",
        },
      ],
    },
    goals: [
      // Where a landing counts: the runway and 6 m either side of it, from its threshold
      // 100 m back west (planes come in from the west after the circuit).
      { id: "landing", center: [-60, 0], halfSize: [50, 10], color: "#facc15" },
      ...CIRCUIT.map(([x, z], i) => ({
        id: `corner${i + 1}`,
        center: [x, z] as [number, number],
        radius: 15,
        color: "#60a5fa",
      })),
    ],
    obstacles: [
      // The mown strip: a 2 mm slab, so wheels roll onto it without a bump.
      {
        id: "runway",
        shape: "box",
        size: [RUNWAY.to - RUNWAY.from, 0.002, RUNWAY.width],
        position: [(RUNWAY.from + RUNWAY.to) / 2, 0.001, 0],
        color: "#8db86b",
      },
      // A windsock mast and the field's hangar, well clear of the circuit.
      { shape: "cylinder", radius: 0.05, height: 4, position: [-60, 2, 15], color: "#e5e7eb" },
      { shape: "box", size: [12, 5, 10], position: [-20, 2.5, 40], color: "#9ca3af" },
    ],
    spawn: {
      position: [RUNWAY.from, 0],
      heading: 0,
      ...(spawnSpeed ? { speed: spawnSpeed } : {}),
      ...(elevation ? { elevation } : {}),
    },
  };
}

/** A hand launch for the flying wing: 1.8 m up at 10 m/s over the field's west end. */
export const launchField = (): WorldSpecInput => ({ ...airfield(10, 1.8), name: "Launch field" });

/**
 * The helipad: a flat 60 m square with a 2 m pad at the centre, a 6 m landing zone around it
 * (`apron`) and a target pad 10 m north.
 */
export function helipad(): WorldSpecInput {
  return {
    version: 1,
    name: "Helipad",
    floor: { kind: "flat", size: [60, 60], color: "#8fa98f" },
    goals: [
      { id: "pad", center: [0, 0], radius: 1, color: "#facc15" },
      { id: "apron", center: [0, 0], radius: 3, color: "#fde68a" },
      { id: "pad2", center: [0, -10], radius: 1, color: "#f97316" },
    ],
  };
}
