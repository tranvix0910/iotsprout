import type { PhysicsTelemetry, ReplayResult } from "@iotsprout/sim-core";
import { replay } from "./lockstep";
import { initPhysics } from "./rapier";
import { newMarks } from "./forces/tools";
import { telemetry } from "./telemetry";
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
  /** Chassis state, sensor rays and force vectors for the page (see telemetry.ts). */
  telemetry(): PhysicsTelemetry;
  /**
   * Re-runs the recorded inputs from the start in a fresh world, without the firmware, and
   * compares trajectory hashes: equal hashes prove the stored run replays exactly.
   */
  replay(): Promise<ReplayResult>;
  /** The world itself, for bridges and tests. */
  readonly world: World;
}

export function createSession(load: RobotLoad, plugins: WorldPlugin[] = []): PhysicsSession {
  const world = new World(load.robot, load.world, { seed: load.seed, plugins });
  // How many mark points per stroke the page has already been sent.
  const cursor = new Map<string, number[]>();
  return {
    world,
    bodies: world.streamed,
    step: () => world.step(),
    poses: () => world.poses(),
    setInput: (id, value) => world.setInput(id, value),
    free: () => world.free(),
    telemetry: () => {
      const t = telemetry(world);
      const marks = newMarks(world, cursor);
      return marks.length ? { ...t, marks } : t;
    },
    async replay() {
      const steps = world.steps;
      const recording = [...world.recording];
      const again = await replay(
        { robot: load.robot, world: load.world, seed: load.seed, ms: steps },
        recording,
      );
      const result = {
        steps,
        inputs: recording.length,
        liveHash: world.trajectoryHash,
        replayHash: again.trajectoryHash,
      };
      again.free();
      return result;
    },
  };
}

export { initPhysics };
