import { lineTrack } from "./lineTrack";
import { maze } from "./maze";
import {
  corridor,
  lineEasy,
  lineHard,
  lineMedium,
  livingRoom,
  obstacleRoom,
  warehouse,
} from "./wheeled";
import { followTrack, gpsPark, marsTerrain, odometryFloor } from "./navigation";
import type { WorldSpecInput } from "../worldSpec";

export { lineTrack } from "./lineTrack";
export { maze, mazeOpenings, type MazeOptions } from "./maze";
export * from "./wheeled";
export {
  FOLLOW_PATH,
  PARK_WAYPOINTS,
  followTrack,
  gpsPark,
  marsTerrain,
  odometryFloor,
  type MarsOptions,
} from "./navigation";

/** The sample sandboxes by id, for lessons and the sandbox picker. */
export const SANDBOXES: Record<string, () => WorldSpecInput> = {
  "line-track": lineTrack,
  maze: () => maze(),
  "micromouse-16": () => maze({ cells: 16, goal: "center" }),
  "maze-4": () => maze({ cells: 4, seed: 3 }),
  // The micromouse lesson's maze: small enough to explore in under a minute of simulated time.
  "micromouse-6": () => maze({ cells: 6, seed: 4, goal: "center" }),
  "odometry-floor": odometryFloor,
  "follow-walker": followTrack,
  "gps-park": gpsPark,
  "mars-rocks": () => marsTerrain(),
  "line-easy": lineEasy,
  "line-medium": lineMedium,
  "line-hard": lineHard,
  "obstacle-room": obstacleRoom,
  corridor,
  "living-room": livingRoom,
  warehouse,
};
