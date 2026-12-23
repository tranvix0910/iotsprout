import { lineTrack } from "./lineTrack";
import { maze } from "./maze";
import { parkingLot, raceTrack, street } from "./roads";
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
export { LAKE_BUOYS, diveTank, fishTank, lake, pool, sailingLake } from "./water";
import { diveTank, fishTank, lake, pool, sailingLake } from "./water";
import { airfield, helipad, launchField } from "./airfield";
import { lineRace, sumoRing } from "./competition";
import type { WorldSpecInput } from "../worldSpec";
import { crossroads, laneLoop, lidarRoom, platoonRoad, swarmField } from "./advanced";
export {
  CROSSROADS,
  LIDAR_ROOM,
  crossroads,
  laneLoop,
  laneLoopCentre,
  lidarRoom,
  platoonRoad,
  swarmField,
} from "./advanced";

export { CIRCUIT, RUNWAY, airfield, helipad, launchField } from "./airfield";
export { lineTrack } from "./lineTrack";
export { SUMO_RING_RADIUS, lineRace, sumoRing } from "./competition";
export { maze, mazeOpenings, type MazeOptions } from "./maze";
export { laneLoopPath, parkingLot, PARKING, raceTrack, raceTrackCentre, street } from "./roads";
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
  street,
  "parking-lot": parkingLot,
  "race-track": raceTrack,
  "line-easy": lineEasy,
  "line-medium": lineMedium,
  "line-hard": lineHard,
  "obstacle-room": obstacleRoom,
  corridor,
  "living-room": livingRoom,
  warehouse,
  pool,
  lake,
  "sailing-lake": sailingLake,
  "dive-tank": diveTank,
  "fish-tank": fishTank,
  "platoon-road": platoonRoad,
  crossroads,
  "swarm-field": swarmField,
  "lidar-room": lidarRoom,
  "lane-loop": laneLoop,
  airfield: () => airfield(),
  "launch-field": launchField,
  helipad,
  "sumo-ring": () => sumoRing(),
  "sumo-ring-passive": () => sumoRing("passive"),
  "line-race": lineRace,
};
