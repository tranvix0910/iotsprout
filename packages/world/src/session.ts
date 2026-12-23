import type { PhysicsTelemetry, ReplayResult } from "@iotsprout/sim-core";
import { initPhysics } from "./rapier";
import { newMarks } from "./forces/tools";
import { telemetry } from "./telemetry";
import type { AnyRobotSpecInput } from "@iotsprout/robot";
import { World, type BodyInfo, type InputEvent, type WorldPlugin } from "./world";
import { worldSpec, type WorldSpecInput } from "./worldSpec";
import { headingOf } from "./math";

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

/** How many robots besides the first a sandbox holds (its `fleet` places, T15.27). */
export function fleetSize(load: Pick<RobotLoad, "world">): number {
  const r = worldSpec.safeParse(load.world);
  return r.success ? r.data.fleet.length : 0;
}

/** Body ids of robot `index` in the pose stream: "r1:chassis" for robot 1, plain for robot 0. */
export const fleetBodyId = (index: number, id: string) => (index ? `r${index}:${id}` : id);

/**
 * A worker sandbox. With `guests` (one plugin list per extra robot, its bridges to its own
 * board), the sandbox's fleet places fill with copies of the robot (T15.27); their bodies
 * stream after the first robot's, with ids from fleetBodyId.
 */
export function createSession(
  load: RobotLoad,
  plugins: WorldPlugin[] = [],
  guests: WorldPlugin[][] = [],
): PhysicsSession {
  const world = new World(load.robot, load.world, { seed: load.seed, plugins });
  for (const g of guests) world.addGuest(g);
  const all = [world, ...world.guests];
  // How many mark points per stroke the page has already been sent.
  const cursor = new Map<string, number[]>();
  const bodies = all.flatMap((w) =>
    (w.index
      ? w.streamed.filter((b) => b.kind !== "movable" && b.kind !== "scripted")
      : w.streamed
    ).map((b) => ({ ...b, id: fleetBodyId(w.index, b.id) })),
  );
  return {
    world,
    bodies,
    step: () => world.step(),
    poses: () => {
      if (!world.guests.length) return world.poses();
      const parts = all.map((w) => w.poses());
      // A guest streams only its own bodies (the shared objects come with the first robot).
      const own = all.map((w) =>
        w.index
          ? w.streamed.filter((b) => b.kind !== "movable" && b.kind !== "scripted").length
          : w.streamed.length,
      );
      const out = new Float32Array(own.reduce((a, n) => a + n, 0) * 7);
      let at = 0;
      parts.forEach((p, i) => {
        out.set(p.subarray(0, own[i]! * 7), at);
        at += own[i]! * 7;
      });
      return out;
    },
    setInput: (id, value) => world.setInput(id, value),
    free: () => world.free(),
    telemetry: () => {
      const t = telemetry(world);
      const marks = newMarks(world, cursor);
      const fleet = world.guests.map((g) => {
        const p = g.chassis.translation(),
          v = g.chassis.linvel();
        return {
          position: [p.x, p.y, p.z] as [number, number, number],
          heading: headingOf(g.chassis.rotation()),
          speed: Math.hypot(v.x, v.z),
        };
      });
      return { ...t, ...(marks.length ? { marks } : {}), ...(fleet.length ? { fleet } : {}) };
    },
    async replay() {
      const steps = world.steps;
      const recordings = all.map((w) => [...w.recording]);
      const again = await replayFleet(load, recordings, steps);
      const result = {
        steps,
        inputs: recordings.reduce((n, r) => n + r.length, 0),
        liveHash: fleetHash(world),
        replayHash: fleetHash(again),
      };
      again.free();
      return result;
    },
  };
}

/** The trajectory hash of every robot in the sandbox, folded together. */
export function fleetHash(world: World): number {
  let h = world.trajectoryHash;
  for (const g of world.guests) h = (Math.imul(h ^ g.trajectoryHash, 0x01000193) >>> 0) as number;
  return h;
}

/**
 * Re-runs a sandbox's recorded inputs without firmware: one recording per robot, robot 0 first
 * (the world's own recording for a single robot).
 */
export async function replayFleet(
  load: RobotLoad,
  recordings: InputEvent[][],
  ms: number,
): Promise<World> {
  await initPhysics();
  const world = new World(load.robot, load.world, { seed: load.seed });
  for (let i = 1; i < recordings.length; i++) world.addGuest();
  const all = [world, ...world.guests];
  const queues = recordings.map((r) => [...r].sort((a, b) => a.step - b.step));
  const next = queues.map(() => 0);
  for (let i = 0; i < ms; i++) {
    all.forEach((w, k) => {
      const q = queues[k]!;
      while (next[k]! < q.length && q[next[k]!]!.step <= w.steps) {
        const e = q[next[k]!++]!;
        w.setInput(e.id, e.value);
      }
    });
    world.step();
  }
  return world;
}

export { initPhysics };
