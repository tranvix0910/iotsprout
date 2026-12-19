import { lineTrack } from "./lineTrack";
import { maze } from "./maze";
import { parkingLot, raceTrack, street } from "./roads";
import type { WorldSpecInput } from "../worldSpec";

export { lineTrack } from "./lineTrack";
export { maze, mazeOpenings, type MazeOptions } from "./maze";
export { laneLoopPath, parkingLot, PARKING, raceTrack, raceTrackCentre, street } from "./roads";

/** The sample sandboxes by id, for lessons and the sandbox picker. */
export const SANDBOXES: Record<string, () => WorldSpecInput> = {
  "line-track": lineTrack,
  maze: () => maze(),
  "micromouse-16": () => maze({ cells: 16 }),
  street,
  "parking-lot": parkingLot,
  "race-track": raceTrack,
};
