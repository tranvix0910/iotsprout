import { storedRobotSpec } from "@iotsprout/robot";
import { worldSpec } from "./worldSpec";

/*
 * The schemas a saved project needs for its robot and sandbox, without Rapier: import this
 * subpath ("@iotsprout/world/spec") from pages and API routes, never the package root.
 */
export {
  linePoints,
  rampCorners,
  signalAt,
  worldSpec,
  type Gate,
  type Ramp,
  type Sheet,
  type Signal,
  type WorldSpec,
  type Opponent,
  type WorldSpecInput,
} from "./worldSpec";
export {
  SANDBOXES,
  followTrack,
  gpsPark,
  laneLoopPath,
  lineTrack,
  marsTerrain,
  maze,
  odometryFloor,
  LAKE_BUOYS,
  diveTank,
  fishTank,
  lake,
  pool,
  sailingLake,
  PARKING,
  parkingLot,
  raceTrack,
  street,
  CIRCUIT,
  RUNWAY,
  airfield,
  helipad,
  launchField,
  SUMO_RING_RADIUS,
  lineRace,
  sumoRing,
} from "./sandboxes";
export * from "./sandboxes/wheeled";
export * from "./sandboxes/advanced";
export { storedRobotSpec };

/**
 * Fields a project stores next to its circuit: the robot (any saved version, migrated on
 * read) and its sandbox. Both optional, so circuit-only projects are unchanged.
 */
export const robotProjectFields = {
  robot: storedRobotSpec.optional(),
  world: worldSpec.optional(),
};
