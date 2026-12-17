import { SimulatorClient, type SimulatorEvents } from "@iotsprout/sim-core/client";

/**
 * A SimulatorClient on the robot worker (CPU + Rapier). Import this only from robot pages,
 * behind next/dynamic, so other pages never load the physics engine.
 */
export function createRobotSimulator(events?: SimulatorEvents): SimulatorClient {
  return new SimulatorClient(
    new Worker(new URL("./robot.worker.ts", import.meta.url), { type: "module" }),
    events,
  );
}
