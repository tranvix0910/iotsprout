import { initPhysics } from "./rapier";
import type { AnyRobotSpecInput } from "@iotsprout/robot";
import { World, type BodyInfo, type WorldPlugin } from "./world";
import type { WorldSpecInput } from "./worldSpec";

/** What the page sends to put a robot in the simulation worker. Untrusted: validated by World. */
export interface RobotLoad {
  robot: AnyRobotSpecInput;
  world: WorldSpecInput;
  seed?: number;
}

/**
 * The physics side of a worker simulation, stepped by sim-core's SimulationHost in lockstep
 * with the CPU. Kept as a small interface so sim-core does not depend on Rapier types.
 */
export interface PhysicsSession {
  /** Bodies in pose-buffer order, sent to the page once after load. */
  readonly bodies: BodyInfo[];
  /** One 1 ms physics step (plugins included). */
  step(): void;
  /** Current poses, a fresh buffer each call so it can be transferred. */
  poses(): Float32Array;
  /** An actuator command from the page or a bridge. */
  setInput(id: string, value: number): void;
  free(): void;
  /** The world itself, for bridges and tests. */
  readonly world: World;
}

export function createSession(load: RobotLoad, plugins: WorldPlugin[] = []): PhysicsSession {
  const world = new World(load.robot, load.world, { seed: load.seed, plugins });
  return {
    world,
    bodies: world.streamed,
    step: () => world.step(),
    poses: () => world.poses(),
    setInput: (id, value) => world.setInput(id, value),
    free: () => world.free(),
  };
}

export { initPhysics };
