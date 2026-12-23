import type { SimulatorClient, SimulatorEvents } from "@iotsprout/sim-core";
import { createRobotSimulator } from "@iotsprout/world/client";
import { RobotRun } from "./run";

/**
 * Starts the robot worker (CPU + Rapier) for a robot project and puts the robot in its sandbox.
 * Loaded with a dynamic import from useSimulation, so pages without robots never fetch it.
 */
export function startRobot(
  events: SimulatorEvents,
  sandbox: { robot: unknown; world: unknown },
): { client: SimulatorClient; run: RobotRun } {
  const run = new RobotRun({ replay: () => client.replay() });
  const client = createRobotSimulator({
    ...events,
    onWorld: (bodies) => run.onWorld(bodies),
    onPoses: (poses, ms, telemetry) => run.onPoses(poses, ms, telemetry),
    onReplay: (r) => run.onReplay(r),
  });
  // Seed 1: the same code and sandbox always give the same run.
  client.robot(sandbox.robot, sandbox.world, 1);
  return { client, run };
}
