import type { Engine, PhysicsFactory } from "@iotsprout/sim-core";
import { initPhysics } from "./rapier";
import { createSession, fleetSize, type RobotLoad } from "./session";
import { cameraPlugin } from "./sensors/camera";
import type { WorldPlugin } from "./world";

/**
 * Plugins that need the running board, e.g. an actuator bridge reading a driver's pins
 * (T15.2) or a sensor bridge feeding a model (T15.3). Later tracks add theirs here.
 */
export type BridgeFactory = (engine: Engine) => WorldPlugin[];

/** What SimulationHost uses to build sandboxes in the robot worker. */
export function physicsFactory(bridges: BridgeFactory[] = []): PhysicsFactory {
  return {
    init: initPhysics,
    fleet: (load) => fleetSize(load as RobotLoad),
    // Each robot's bridges read its own board (T15.27).
    // Camera frames (T15.29) go out on the sketch's network, when it has one.
    create: (load, engine, guests = [], publish) =>
      createSession(
        load as RobotLoad,
        [...bridges.flatMap((b) => b(engine)), cameraPlugin(publish)],
        guests.map((g) => [...bridges.flatMap((b) => b(g)), cameraPlugin(publish)]),
      ),
  };
}
