import { STEP_S, World, type InputEvent, type WorldOptions } from "./world";
import { initPhysics } from "./rapier";
import type { AnyRobotSpecInput } from "@iotsprout/robot";
import type { WorldSpecInput } from "./worldSpec";

/** A CPU that can run for a number of simulated ms (sim-core's Engine, AvrRunner, PicoRunner). */
export interface Cpu {
  runFor(ms: number): void;
}

/**
 * Firmware and physics in lockstep: the CPU runs 1 ms, the world steps 1 ms (its plugins read
 * the CPU's outputs before the step and write sensor values after it), repeat. Time only moves
 * in whole milliseconds; fractions asked for by a wall-clock scheduler are carried to the next
 * call, so a run's result never depends on how fast the machine is.
 */
export class Lockstep {
  private owed = 0;

  constructor(
    readonly world: World,
    readonly cpu?: Cpu,
  ) {}

  runFor(ms: number): void {
    this.owed += ms;
    while (this.owed >= 1 - 1e-9) {
      this.cpu?.runFor(1);
      this.world.step();
      this.owed -= 1;
    }
  }
}

export interface HeadlessRun extends WorldOptions {
  robot: AnyRobotSpecInput;
  world: WorldSpecInput;
  /** Simulated time to run, ms. */
  ms: number;
  /** Firmware to run in lockstep; plugins bridge its pins to the world. */
  cpu?: Cpu;
  /** Input changes to apply at their steps (a recording from World.recording). */
  inputs?: InputEvent[];
  /** Called after every step, e.g. to sample a trajectory or check a grading rule. */
  onStep?(world: World): void;
}

/**
 * Builds a world and runs it with no rendering: for Node tests and grade.worker. Returns the
 * world so the caller can read its final state, recording and trajectory hash; call free() on it.
 */
export async function runHeadless(run: HeadlessRun): Promise<World> {
  await initPhysics();
  const world = new World(run.robot, run.world, run);
  const events = [...(run.inputs ?? [])].sort((a, b) => a.step - b.step);
  let next = 0;
  const loop = new Lockstep(world, run.cpu);
  for (let i = 0; i < run.ms; i++) {
    while (next < events.length && events[next]!.step <= world.steps) {
      const e = events[next++]!;
      world.setInput(e.id, e.value);
    }
    loop.runFor(1);
    run.onStep?.(world);
  }
  return world;
}

/**
 * Re-runs a recorded run: the same robot, world, seed and input changes give the same
 * trajectory (and trajectoryHash) as the original, without the firmware.
 */
export function replay(
  run: Omit<HeadlessRun, "cpu" | "inputs">,
  recording: InputEvent[],
): Promise<World> {
  return runHeadless({ ...run, inputs: recording });
}

export { STEP_S };
