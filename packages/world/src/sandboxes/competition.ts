import type { WorldSpecInput } from "../worldSpec";

/*
 * Competition sandboxes (T15.25). The sumo ring follows the mini sumo rules (Japan Robot
 * Sumo, the class most school contests use): a 77 cm black ring with a 2.5 cm white border,
 * the two robots starting 10 cm behind their start lines either side of the centre. The ring is
 * a goal zone ("ring", radius 0.385 m) so the grader and the opponent know where its edge is;
 * the white border is a floor line that line sensors see. The real dohyo stands 2.5 cm above
 * the floor; here the ring is painted on a flat floor, so a robot pushed out simply leaves the
 * zone.
 *
 * The line race is a closed loop of about 6.5 m with long straights, a hairpin and an S, timed
 * from the start gate round to the finish. The drone gate race flies the gates course of the
 * drone lessons (apps/web droneSamples.ts), so it has no sandbox of its own here.
 *
 * Known limits: the ring has no raised edge (robots do not fall off it), so the floor
 * around it is black like the ring and an edge sensor sees white only on the border line;
 * one opponent only.
 */

export const SUMO_RING_RADIUS = 0.385;
const BORDER = 0.025;

/** The ring's white border as a closed polyline of `n` points at radius r. */
function circle(r: number, n = 48): [number, number][] {
  return Array.from({ length: n }, (_, i) => {
    const a = (i / n) * 2 * Math.PI;
    // Rounded to 1 nm: Math.cos and Math.sin differ in the last bit between platforms, and the
    // lesson files built from this ring are compared exactly in CI.
    const nm = (v: number) => Math.round(v * 1e9) / 1e9;
    return [nm(r * Math.cos(a)), nm(r * Math.sin(a))] as [number, number];
  });
}

/**
 * The sumo ring with a built-in opponent. The learner's robot starts at x −0.2 facing +x;
 * the opponent starts at x +0.2 facing it. `ai` "hunter" pushes back, "passive" stands still.
 */
export function sumoRing(ai: "hunter" | "passive" = "hunter"): WorldSpecInput {
  return {
    version: 1,
    name: ai === "hunter" ? "Sumo ring" : "Sumo ring (passive opponent)",
    floor: {
      kind: "flat",
      size: [3, 3],
      // The ring and the floor around it are black; only the border is white.
      color: "#111111",
      lines: [
        {
          points: circle(SUMO_RING_RADIUS - BORDER / 2),
          closed: true,
          width: BORDER,
          color: "#ffffff",
        },
      ],
    },
    goals: [{ id: "ring", center: [0, 0], radius: SUMO_RING_RADIUS, color: "#111111" }],
    spawn: { position: [-0.2, 0], heading: 0 },
    opponents: [
      {
        id: "opponent",
        position: [0.2, 0],
        heading: 180,
        ai,
        // A 3 s start delay, as the rules require of both robots after the start signal.
        startMs: 3000,
        power: 0.5,
        ring: "ring",
      },
    ],
  };
}

/** Line race: a 6 m loop (3 × 1.6 m track) with a start and finish gate on the first straight. */
export function lineRace(): WorldSpecInput {
  return {
    version: 1,
    name: "Line race",
    floor: {
      kind: "flat",
      size: [3.6, 2.2],
      lines: [
        {
          points: [
            [-1.2, 0.7],
            [0, 0.7],
            [1.2, 0.7],
            [1.45, 0.35],
            [1.2, 0],
            [0.4, -0.05],
            [0.15, -0.35],
            [0.4, -0.7],
            [1.2, -0.7],
            [-1.2, -0.7],
            [-1.45, 0],
          ],
          closed: true,
          smooth: true,
        },
      ],
    },
    // The robot starts behind the start gate; a lap ends back in "finish" after passing "start".
    spawn: { position: [-0.9, 0.7], heading: 0 },
    gates: [{ id: "start", center: [-0.6, 0.7], width: 0.36, height: 0.2, color: "#16a34a" }],
    goals: [
      { id: "half", center: [0.4, -0.7], radius: 0.15, color: "#f59e0b" },
      { id: "finish", center: [-0.75, 0.7], radius: 0.12, color: "#16a34a" },
    ],
  };
}
