/**
 * The competitions (T15.25), as pages and the playground show them. No robot, world or
 * physics imports here, so the Competitions page and the playground bundle stay small;
 * official.ts holds what the server grades.
 */
export interface Competition {
  id: "sumo" | "line-race" | "gate-race";
  title: string;
  summary: string;
  /** Robot type on /robotics (ROBOT_TYPES id). */
  robot: string;
  /** Starter project in the playground (`/playground?example=<id>`). */
  example: string;
  /** The arena's WorldSpec name: a project in this arena can be submitted. */
  worldName: string;
  /** What the time measures, for the leaderboard heading. */
  measures: string;
  /** Simulated run length, ms. */
  runMs: number;
}

export const COMPETITIONS: Competition[] = [
  {
    id: "sumo",
    title: "Mini sumo",
    summary:
      "Push the built-in opponent out of the 77 cm ring without leaving it yourself. Fastest push-out wins.",
    robot: "W14",
    example: "robot-sumo",
    worldName: "Sumo ring",
    measures: "Time until the opponent is out",
    runMs: 20_000,
  },
  {
    id: "line-race",
    title: "Line race",
    summary:
      "Follow the race loop with the 5-eye car: through the start gate, past the half-way mark, back to the finish.",
    robot: "W1",
    example: "robot-line-race",
    worldName: "Line race",
    measures: "Lap time from the start gate",
    runMs: 30_000,
  },
  {
    id: "gate-race",
    title: "Drone gate race",
    summary:
      "Fly the quadcopter through three gates in order without touching them, then reach the landing pad.",
    robot: "D3",
    example: "drone-gate-race",
    worldName: "Gates course",
    measures: "Time from takeoff to the pad",
    runMs: 40_000,
  },
];

export const competitionById = (id: string) => COMPETITIONS.find((c) => c.id === id);

/** The competition whose arena a project is in, if any. */
export const competitionOf = (world: unknown) => {
  const name = (world as { name?: unknown } | undefined)?.name;
  return COMPETITIONS.find((c) => c.worldName === name);
};
