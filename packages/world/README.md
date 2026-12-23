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
- `telemetry.ts`: `telemetry(world)`, what the page shows about a run, sent with every pose
  frame: chassis position, velocity, heading, pitch and roll, the robot's centre of mass, the
  actuator inputs, the battery, each sensor mount's axis ray cast again (hit and range), and the
  forces force models put in `world.forces` (thrust and lift overlays). It is read-only and
  never draws from `world.rng`, so sending it does not change the run.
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
- `forces/`: `dcMotor`, `servo` (SG90, MG90S, MG996R), `stepper`, `battery`, `bldc`,
  `rollerWheel` (mecanum and omni) and `track`, the `servoPlugin` / `stepperPlugin` /
  `bldcPlugin` drivers, and `contact.ts` (contact points and impulses the two contact friction
  models share).
- `forces/rotor.ts`, `forces/wind.ts`, `flight.ts` (T15.21): every brushless motor with a prop
  on a robot is a rotor; `flightPlugin` spins it from its ESC's throttle and pushes its body,
  blows the WorldSpec's wind with seeded gusts, applies body drag and runs `rotorFailures`. A
  joint with `release` is removed once its input passes a threshold (a parcel hook).
  `forces/envelope.ts`: a gas envelope (a blimp's bag) lifts its body at the bag's centre and
  damps its turning.
- `actuators/bridge.ts`: `actuatorBridge()`, firmware outputs to world inputs (below).
- `sandboxes/`: `lineTrack()`, `maze({ cells, cell, seed })`, the wheeled-robot sandboxes of
  T15.13 (`lineEasy`, `lineMedium`, `lineHard`, `obstacleRoom`, `corridor`, `livingRoom`,
  `warehouse` with RFID floor tags), and `SANDBOXES` by id.
- `rng.ts`: a seeded PRNG (mulberry32).
- `sensors/`: the sensor bridge (T15.3). `RobotSpec.sensors` mounts circuit parts on the chassis,
  or on another robot body with `body` (a sonar on a servo-turned head sweeps with it);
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
- **Actuator bridges** read a driver model's outputs and call `world.setInput(id, v)`.
  Wheel motors read inputs named by `wheel.motor.actuator`: duty −1…1, positive drives forward.
- **Sensor bridges** (T15.3) raycast with `world.physics` and use `floorColorAt` or the chassis
  pose in `afterStep`, then set a sim-core model's value.
- In the worker, bridges that need the board are `BridgeFactory`s,
  `physicsFactory([(engine) => [plugin]])`, and see `engine.models` and `engine.onPin`.

Plugins run in the order they were added. They must take randomness only from `world.rng` and
never read wall-clock time.

## Actuator bridge

`actuatorBridge()` (in the robot worker by default) reads every sim-core device model that has
`actuators()` once per 1 ms step, before physics, and sets world inputs named after the part:

| Part                       | Input            | Value                                | Read by                |
| -------------------------- | ---------------- | ------------------------------------ | ---------------------- |
| L298N, L293D, TB6612FNG    | `drv:A`, `drv:B` | motor drive −1…1, averaged over 1 ms | `wheel.motor.actuator` |
| DC motor (any terminals)   | `motor`          | duty −1…1 (average volts / 5 V)      | `wheel.motor.actuator` |
| servo (board pin, PCA9685) | `servo`          | pulse width, µs                      | `servoPlugin`          |
| PCA9685 outputs            | `pca:0`…`pca:15` | HIGH time per cycle, µs              | `servoPlugin`          |
| A4988, 28BYJ-48 + ULN2003  | `drv`, `step`    | rotor position, full steps           | `stepperPlugin`        |
| ESC                        | `esc`            | throttle 0–1 once armed              | `bldcPlugin`           |

The driver chips only report their electrical drive; the speed, angle or rpm comes from the
world's force models, so a heavy load slows a motor or a servo as it would on the bench. Pass
`invert: ["drv:B"]` for a motor mounted mirrored. Until `packages/robot` (T15.4) links wheels to
parts, a RobotSpec names the input in `wheel.motor.actuator`.

## Determinism

Inputs a plugin sets during a step (the actuator bridge, in `beforeStep`) are held until the
step ends and recorded at the next step, the first one that uses them; so the order of plugins
does not change when an input takes effect, and a replay applies every input exactly when the
live run did. `session.replay()` (the `replay` worker message) re-runs the recording in a fresh
world without the firmware and returns both trajectory hashes.

The step is fixed at 1 ms, noise comes from the seeded `world.rng`, plugins run in a fixed order,
and the CPU and physics advance whole milliseconds together. The same robot, world, seed and
inputs give the same `trajectoryHash` (FNV-1a over the chassis pose after each step) on the same
build. `world.recording` holds every input change. `replay()` re-runs it without the firmware.

## Force models

| Model                 | Source                                                              | Applied as                                                                                                               |
| --------------------- | ------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| `dcMotor`             | τ = k_t (V − k_e ω)/R from 4 datasheet values                       | velocity motor on the wheel joint (ω₀ = V/k_e, b = k_t k_e/R)                                                            |
| `servo`               | pulse → angle, speed rating, stall torque                           | position motor at the slewed set point, torque-limited                                                                   |
| `stepper`             | step angle, holding torque, ±2-step sync rule                       | position motor at the field angle, slips 4 steps when overloaded                                                         |
| `battery`             | OCV(soc)·cells − I·R, coulomb counting                              | supply voltage of every wheel motor                                                                                      |
| `rollerWheel`         | grip only along the touching roller's axis (mecanum ±45°, omni 90°) | friction impulse at each contact on a frictionless wheel, ≤ μN; on the floor or on another robot body (a ballbot's ball) |
| `track`               | belt speed state; motor, belt and ground solved implicitly          | traction and side friction impulses at each contact, ≤ μN                                                                |
| prismatic drive       | servo or stepper through `lead` m/turn                              | x = θ/g, k_x = k_θ·g², F = T·g with g = 2π/lead                                                                          |
| `conveyor`            | DC motor belt speed, Coulomb friction                               | tangential impulse on bodies touching the belt top                                                                       |
| `launcher`            | first-order flywheel, v0 = η·ω·r                                    | ball impulse, quadratic drag, rolling resistance on the floor                                                            |
| `tools`               | tip ray to a sheet within the tool range                            | strokes of [x, y, z, ms] points (no material removed)                                                                    |
| `rotor`               | T = k_T ω² (1 − J/J₀)·GE(z), Q = k_Q ω², lag τ                      | impulse at the prop along its axis, reaction torque, rotor drag                                                          |
| `wind`                | Gauss-Markov gusts, ½ρC_d A v\|v\| body drag                        | air velocity for the rotors; drag impulse on the root body                                                               |
| `envelope`            | (ρ_air − ρ_gas)·g·V, cross-flow drag ρC_nDL⁴ω\|ω\|/64               | lift impulse at the bag's centre; turning damping torque                                                                 |
| --------------------- | ------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| `suction`             | fan pressure Δp = u²·Δp_max (fan laws), first-order lag             | F = Δp·A·(1 − gap/leakGap) at the skirt seal, toward the surface                                                         |
| `cable`               | clamp grip n·μ·N, DC motor wheels                                   | lift along a vertical cable, rolling or slipping                                                                         |
| `anisotropicFriction` | Coulomb, μ along and across a skid                                  | friction impulses along and across each segment, ≤ μN each                                                               |
| `humanArm`            | scripted muscle activation, τ = a·τ_max − c·ω                       | joint torque, and the activation EMG sensors read                                                                        |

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
- Every T15.2 driver goes from a compiled sketch to the world: L298N and L293D (through a DC
  motor part) wheel speeds with PWM, TB6612FNG on a stand, a Servo.h SG90 at its rated speed, an
  MG996R on a PCA9685 output, A4988 and 28BYJ-48 joint angles, and an ESC's arming and rotor
  spin-up with its time constant (`actuators/bridge.test.ts`).
- Force models are checked against hand calculations. The servo and stepper are checked in
  Rapier, including missed steps at an end stop.
- Mecanum strafing, the kiwi drive's spin, a tank's skid turn and ramp climb, and the
  roller and belt solvers (`forces/wheels.test.ts`).
- The ballbot balancing on its ball, the bicycle riding by steering into its fall and the
  ball-on-plate table centring its ball, each with a TypeScript controller, and each falling
  with bad gains; the touch panel mount reads where the ball rests (`forces/balance.test.ts`).
- WorldSpec validation, heightfield, line and goal queries, every sample sandbox builds, and the
  maze is a seeded spanning tree.

## Known limits

- Wheels are cylinders on revolute joints with Coulomb friction, with no rolling resistance.
  Mecanum and omni wheels and tracks use their own contact models instead. Casters are
  frictionless colliders fixed to the chassis.
- The `dcMotor`, `servo`, `stepper`, `battery`, `rollerWheel` and `track` limits are in each
  file's header.
- Heightfield floors, water, wind and `geoOrigin` are in the schema but no force model uses them
  yet (T15.20, T15.21, T15.23).
- Floor lines exist only as data for sensors and drawing. They have no collider.
- Movable objects (a ball on a plate) are marked as moved before every step so Rapier
  recomputes their contacts; otherwise it keeps a resting contact's normal while a plate tilts
  slowly under it and the ball never rolls. This costs one contact update per movable per step.
- The touch-panel mount reports the first outside dynamic body touching the panel's body,
  wherever on the body it touches; two balls on one panel are not averaged as a real panel would.
- Determinism holds on the same Rapier build. Different WASM builds or CPUs may differ in the
  last bits (Rapier's `-deterministic` build can replace `-compat` if cross-machine replays are
  needed).
- In lockstep, AVR `millis` can end a few cycles past a whole ms, because `runFor` stops on an
  instruction boundary.
- The ESP32 runs in QEMU on the server and is not in lockstep (T15.30).
- Tool marks remove no material and printed filament has no collider. The conveyor belt is a
  static collider with a friction impulse. Launcher balls are pre-created, with no spin or
  Magnus lift. The limits of each model are in its file header.
- RFID floor tags (`WorldSpec.tags`) are read by an `rfid` mount while the reader is within the
  tag's radius and under 5 cm above the floor. There is no read range falloff, no collision
  between two tags in the field (the first in the list wins) and no orientation effect; the
  card on the RC522 is a fresh MIFARE Classic 1K with that UID, so data written to one tag is
  lost when the reader leaves it.
- An `ir-obstacle` mount pitched below −45° is a cliff sensor: it sees the floor as well as
  objects. It has no colour or surface dependence, so a dark rug does not look like a drop as
  it does on some real robots.
