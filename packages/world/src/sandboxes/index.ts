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
import type { WorldSpecInput } from "../worldSpec";

export { lineTrack } from "./lineTrack";
export { maze, mazeOpenings, type MazeOptions } from "./maze";
export * from "./wheeled";

/** The sample sandboxes by id, for lessons and the sandbox picker. */
export const SANDBOXES: Record<string, () => WorldSpecInput> = {
  "line-track": lineTrack,
  maze: () => maze(),
  "micromouse-16": () => maze({ cells: 16 }),
  "line-easy": lineEasy,
  "line-medium": lineMedium,
  "line-hard": lineHard,
  "obstacle-room": obstacleRoom,
  corridor,
  "living-room": livingRoom,
  warehouse,
};
