import { lineTrack } from "./lineTrack";
import { maze } from "./maze";
import type { WorldSpecInput } from "../worldSpec";

export { lineTrack } from "./lineTrack";
export { maze, mazeOpenings, type MazeOptions } from "./maze";

/** The sample sandboxes by id, for lessons and the sandbox picker. */
export const SANDBOXES: Record<string, () => WorldSpecInput> = {
  "line-track": lineTrack,
  maze: () => maze(),
  "micromouse-16": () => maze({ cells: 16 }),
};
