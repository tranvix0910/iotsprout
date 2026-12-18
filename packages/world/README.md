# @iotsprout/world

The 3D physics sandbox for robots (Phase 15, `docs/ROBOTICS-PLAN.md`). It builds a Rapier world
from a `RobotSpec` and a `WorldSpec`, steps it at a fixed 1 ms, and runs it in lockstep with the
simulated CPU. Pure TypeScript plus Rapier's WASM, so the same code runs in the browser worker,
in Node tests and in `grade.worker.ts`.

## Pieces

- `world.ts`: `World`. Builds the floor, walls, obstacles, movable and scripted objects, and
  the robot from a `@iotsprout/robot` `RobotSpec`: one Rapier body per robot body, one
  collider per geometry primitive with its share of the part's mass, and one impulse joint
  per joint. DC-driven revolute joints are `world.wheels`; servo and stepper drives add a
  `servoPlugin` or `stepperPlugin` (servos start centred). `step()` advances
  1 ms: plugins' `beforeStep`, the Rapier step, then plugins' `afterStep`. It also offers
  `setInput(id, value)` for actuator commands (recorded for replay), `poses()` (a `Float32Array`,
  7 floats per body), `trajectoryHash` and `rng`.
- `lockstep.ts`: `Lockstep` (CPU 1 ms, physics 1 ms, repeat; fractions of a ms carry over),
  `runHeadless` (no rendering, for tests and grading) and `replay` (re-run from a recording).
- `session.ts`, `physicsFactory.ts`, `robot.worker.ts`, `client.ts`: the worker hook.
  `SimulationHost` in sim-core takes an optional `PhysicsFactory`. With one, a
  `{ type: "robot", robot, world }` message builds a sandbox, CPU and physics step together, and
  the host posts `{ type: "world", bodies }` once, then `{ type: "poses", poses, ms }` about every
  16 simulated ms with the buffer transferred. Reset rebuilds the sandbox too.
  `createRobotSimulator()` from `@iotsprout/world/client` starts the robot worker. Plain
  `SimulatorClient.create()` stays Rapier-free, so pages without robots never load it.
- `worldSpec.ts`: the zod `WorldSpec` and floor queries (`floorColorAt`, `distanceToLine`,
  `inGoal`) for sensor bridges and grading.
- `spec.ts` (`@iotsprout/world/spec`): the Rapier-free schemas a saved project needs
  (`robotProjectFields`, `worldSpec`, the sample sandboxes), for pages and API routes.
- `forces/`: `dcMotor`, `servo`, `stepper`, `battery` and the `servoPlugin` / `stepperPlugin`
  joint drivers.
- `sandboxes/`: `lineTrack()`, `maze({ cells, cell, seed })`, and `SANDBOXES` by id.
- `rng.ts`: a seeded PRNG (mulberry32).
- `sensors/`: the sensor bridge (T15.3). `RobotSpec.sensors` mounts circuit parts on the chassis;
  `sensorPlugin` feeds their sim-core devices from raycasts, floor colour, the chassis motion,
  the atmosphere, water, the geographic origin, wheels, contacts and the battery every step.
  `sensorBridge` is the worker's `BridgeFactory`. The maths is in `sensors/physics.ts`.

## Frames and units

SI units: metres, kilograms, seconds, newtons. y is up and the floor is y = 0. A robot's body
frame has +x forward, +y up and +z to its right. Points on the floor are `[x, z]`. A heading is
degrees about +y, counter-clockwise seen from above, and heading 0 faces +x. The geographic
origin (`geoOrigin`) maps +x to east and −z to north.

## Plug-in API

Later tracks add behaviour without touching `World`:

```ts
const plugin: WorldPlugin = {
  name: "my-bridge",
  setup(world) {}, // once: create joints, colliders, look up bodies
  beforeStep(world) {}, // every ms: read firmware outputs, apply forces, set joint motors
  afterStep(world) {}, // every ms: read the world, feed sensor models
};
new World(robot, world, { plugins: [plugin] });
```

- **Force models** apply forces in `beforeStep` (`body.applyImpulse(f·STEP_S)` or a joint motor).
- **Actuator bridges** (T15.2) read a driver model's outputs and call `world.setInput(id, v)`.
  Wheel motors read inputs named by `wheel.motor.actuator`: duty −1…1, positive drives forward.
- **Sensor bridges** (T15.3) raycast with `world.physics` and use `floorColorAt` or the chassis
  pose in `afterStep`, then set a sim-core model's value.
- In the worker, bridges that need the board are `BridgeFactory`s,
  `physicsFactory([(engine) => [plugin]])`, and see `engine.models` and `engine.onPin`.

Plugins run in the order they were added. They must take randomness only from `world.rng` and
never read wall-clock time.

## Determinism

The step is fixed at 1 ms, noise comes from the seeded `world.rng`, plugins run in a fixed order,
and the CPU and physics advance whole milliseconds together. The same robot, world, seed and
inputs give the same `trajectoryHash` (FNV-1a over the chassis pose after each step) on the same
build. `world.recording` holds every input change. `replay()` re-runs it without the firmware.

## Force models

| Model     | Source                                        | Applied as                                                       |
| --------- | --------------------------------------------- | ---------------------------------------------------------------- |
| `dcMotor` | τ = k_t (V − k_e ω)/R from 4 datasheet values | velocity motor on the wheel joint (ω₀ = V/k_e, b = k_t k_e/R)    |
| `servo`   | pulse → angle, speed rating, stall torque     | position motor at the slewed set point, torque-limited           |
| `stepper` | step angle, holding torque, ±2-step sync rule | position motor at the field angle, slips 4 steps when overloaded |
| `battery` | OCV(soc)·cells − I·R, coulomb counting        | supply voltage of every wheel motor                              |

## The robot

`packages/robot` (T15.4) owns `RobotSpec`, the parts catalog and the mass calculations; the
world re-exports `robotSpec`, `twoWheelCar` and `TT_MOTOR` for its callers. `World` accepts any
saved version and migrates it (`parseRobotSpec`), so the provisional v1 spec (box chassis,
wheels, casters) still loads.

## Tests

`pnpm --filter @iotsprout/world test`:

- A 2WD car at half duty travels v·t within 2% (v = ω₀/2 · r).
- The same inputs and seed give the same trajectory hash, and a replay matches the live run.
- 1 s of a 2WD car on the line track simulates in under 100 ms on Node.
- Firmware lockstep on the Uno and the Pico runs through `SimulationHost` with a bridge plugin.
- Force models are checked against hand calculations. The servo and stepper are checked in
  Rapier, including missed steps at an end stop.
- WorldSpec validation, heightfield, line and goal queries, every sample sandbox builds, and the
  maze is a seeded spanning tree.

## Known limits

- Wheels are cylinders on revolute joints with Coulomb friction. There is no tyre slip model
  (T15.14), no roller or track model (T15.15) and no rolling resistance. Casters are
  frictionless colliders fixed to the chassis.
- The `dcMotor`, `servo`, `stepper` and `battery` limits are in each file's header.
- Heightfield floors, water, wind and `geoOrigin` are in the schema but no force model uses them
  yet (T15.20, T15.21, T15.23).
- Floor lines exist only as data for sensors and drawing. They have no collider.
- Determinism holds on the same Rapier build. Different WASM builds or CPUs may differ in the
  last bits (Rapier's `-deterministic` build can replace `-compat` if cross-machine replays are
  needed).
- In lockstep, AVR `millis` can end a few cycles past a whole ms, because `runFor` stops on an
  instruction boundary.
- The ESP32 runs in QEMU on the server and is not in lockstep (T15.30).
