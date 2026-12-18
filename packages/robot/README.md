# @iotsprout/robot

Robot design for Phase 15 (`docs/ROBOTICS-PLAN.md`, T15.4): the `RobotSpec` schema, the
mechanical parts catalog, mass properties, and thrust-to-weight and run or flight time
estimates. Pure TypeScript with zod; no WebGL, no Rapier. `packages/world` builds its Rapier
bodies from this spec, and the 3D renderer will draw the same geometry.

## Pieces

- `spec.ts`: `robotSpec` (zod), version `ROBOT_SPEC_VERSION` (2). A robot is `bodies` made of
  catalog `parts` (plus optional `custom` shapes with their own mass) joined by `joints`
  (`revolute`, `prismatic`, `ball`, `fixed`) with optional limits and a `drive`. Parts can
  `mount` on another part's snap point and `link` to circuit parts by id, for example
  `{ motor: "m1", driver: "l298n1", channel: "A" }`. The schema checks ids, snap points, joint
  bodies, motor parts and battery parts, and caps every count (64 bodies, 64 joints, 64 parts
  per body) so a saved project cannot stall the worker.
- `catalog/`: `MECH_PARTS`, 171 parts for every robot in plan section 3 (chassis, wheels,
  mecanum, omni, tracks, casters, TT/N20/JGA25 gear motors, brushless motors and props, servos,
  steppers, links and brackets, grippers, linear axes, multirotor frames, wings and control
  surfaces, rotor heads, blimp envelope, hulls, keels, sails, thrusters, ballast, batteries,
  board outlines, sensor mounts). Each part has its mass, its computed size, snap points, the
  source of its numbers, and the datasheet parameters its force model needs.
- `geometry.ts`: the procedural shape of a part as primitives (box, cylinder, cone, sphere,
  capsule, torus, convex extrusion). The renderer and the colliders read the same list.
  `geometryMass` shares a part's mass over its primitives by volume × weight and returns the
  mass, centre of mass and inertia tensor (textbook solid formulas plus the parallel-axis
  theorem). `principal` gives Rapier's principal moments and axes per primitive.
- `mass.ts`: `placeParts` resolves every part's pose (snap mounts included), `bodyMass` and
  `robotMass` give mass properties in the robot frame, `bodyPrimitives` lists a body's placed
  primitives.
- `performance.ts`: `performance(spec)` gives mass, weight, pack voltage and energy, full-throttle
  thrust, thrust-to-weight, hover or driving current and the estimated minutes.
- `migrate.ts`: `parseRobotSpec` and `storedRobotSpec` upgrade older saved robots (the
  provisional v1 spec of `packages/world`) and validate them.
- `samples.ts`: `twoWheelCar` (W1), `quadX250` (D3), `twoDofArm` (R2).
- `robotTypes.ts`: `ROBOT_TYPES`, one entry for each of the 72 robot types of plan section 3
  (W1–W15, A1–A13, L1–L6, R1–R13, D1–D13, S1–S6, X1–X6): URL slug, name, group, wave, a plain
  summary, how it moves, how the simulator models it, the algorithm (behaviours), boards, its
  parts (`MECH_PARTS` ids), its starter project and the courses that teach it. `ROBOT_GROUPS`
  holds each group's title and its physics in plain words, `ROBOT_COURSES` the plan's section 7
  courses, and `robotLevel(wave)` maps a wave to beginner, intermediate or advanced. The
  `/robotics` pages read only this file; a robot track fills in its entries.

## Frames and units

SI units. The robot frame has +x forward, +y up and +z to the robot's right; the world puts it
on the floor at its spawn point. A body's `at` is its origin in the robot frame and bodies are
not rotated at rest, so a joint axis is the same vector in both bodies. Rotations are Euler
degrees in three.js's default XYZ order. Cylinders, cones and capsules run along their local
+y, as in three.js and Rapier.

## Storage

A project stores `robot` and `world` next to its circuit (`apps/web/src/features/projects/validate.ts`
uses `robotProjectFields` from `@iotsprout/world/spec`). Robot data lives inside the projects'
`data` JSON column, so no SQL migration is needed: `storedRobotSpec` upgrades old robots each
time a project is read. To change the schema, bump `ROBOT_SPEC_VERSION`, keep the old schema in
`migrate.ts` and add a step to `STEPS`.

## Tests

`pnpm --filter @iotsprout/robot test`:

- Mass, centre of mass and thrust-to-weight of the three sample robots against hand
  calculations written out in `samples.test.ts`.
- Every catalog part: valid geometry, size equals the geometry bounds, centre of mass inside,
  a positive-definite inertia that satisfies the triangle inequality, unit snap normals, convex
  extrusions; every robot in plan section 3 has its parts.
- Textbook inertia formulas, snap mounting, schema errors, save and load round-trips, the v1
  migration, propeller and hover estimates.
- In `packages/world`: each Rapier body's mass and centre of mass equal `bodyMass`, every
  catalog part builds colliders, a servo joint reaches its commanded angle.

## Known limits

- Mass is shared by volume over a part's primitives, as if each part were one material with
  per-primitive weights; overlapping primitives count twice. Real parts (a motor's copper
  versus its plastic gearbox) are approximated with weights.
- Bodies have no rest rotation; a part's rotation sits on the part instead.
- Thrust uses static propeller coefficients at 80% of KV × nominal voltage, with no forward
  speed, battery sag or ESC losses. Hover current uses momentum theory with a figure of merit
  of 0.6 and a motor efficiency of 0.8. Ground run time assumes a third of each motor's stall
  current and 0.25 A per servo. All are estimates for the stats panel, not flight logs.
- Usable capacity is 80% of the label; Peukert and temperature effects are ignored.
- Prismatic joints cannot be driven yet (belt and lead-screw drives, T15.17).
- Torus primitives are visual only (Rapier has no torus); extrusions must be convex.
- Catalog numbers are typical vendor or datasheet values for the common hobby part, listed in
  each part's `source`; real parts vary.
