# Plan: robots, self-driving vehicles and drones in a 3D simulator

Draft of 2026-12-18, approved by the owner. The tasks in section 8 are in `docs/TASKS.md` as
**Phase 15: Robotics and 3D** (milestone M6), one GitHub issue per task.

## 1. Goal

A learner completes a full loop in the browser:

1. **Design** a robot in 3D from mechanical parts (frames, wheels, joints, motors, propellers, hulls,
   batteries, sensor mounts). The page computes mass, centre of mass, thrust-to-weight ratio and
   estimated run or flight time.
2. **Wire** it on the existing circuit canvas (Uno, Nano, Mega, Pico, ESP32 plus drivers, servos,
   sensors).
3. **Write** Arduino code; the real firmware runs in the simulator, as in today's lessons.
4. **Run it in a 3D physics sandbox.** Motors, servos and ESCs take their signals from the firmware;
   sensors read their values from the sandbox.
5. **Get auto-graded** on what happens in the sandbox, for example "reach the goal within 30 s
   without a collision".

Every robot type shares one core: `packages/world` (physics), `packages/robot` (design) and
`features/robot` (3D UI). Each robot type only adds its parts, its own force models, sample
sandboxes and lessons.

## 2. What we can reuse (read from the code on `main`)

- `packages/sim-core`: firmware runs in a Web Worker (`runtime/worker.ts`, `SimulationHost.ts`),
  time is counted in 16 MHz cycles (`CLOCK_HZ`), and device models attach through the `ModelRunner`
  interface.
- Existing models useful for robots: `Hcsr04`, `Mpu6050`, `Bmp280`, `Gps`, `L293d` (already
  integrates motor speed from the PWM duty), `A4988`, `Stepper`, `RotaryEncoder`, `Hx711`, `Ir`
  (remote), `Pir`, `FlameSensor`, `Ws2812`. The boards and modules workflow is adding the line
  tracking module, DC motor, L298N, and 28BYJ-48 + ULN2003.
- `packages/grader`: grading rules on pins and part state, run headless in `grade.worker.ts`.
- `@iotsprout/mqtt` and `services/mqtt` (Phase 11): used for multi-robot lessons and ground
  control stations.
- `services/esp32-sim`: the ESP32 runs in QEMU on the server. **Limits:** the GPIO shim does not see
  I2C or SPI, and QEMU is not locked to simulated time. So robots that need a fast control loop run
  first on the Uno, Nano, Mega or Pico. Those boards run inside the worker, so they can run in
  **lockstep** with the physics: the CPU runs 1 ms, physics steps 1 ms, sensors update, repeat.

## 3. Catalog of robots, drones and self-driving vehicles

The "Wave" column matches section 9. Board column: U = Uno/Nano, M = Mega, P = Pico,
E = ESP32 (needed T15.30, which is a no-go: E rows move to U/M/P, or to MQTT telemetry only).

### 3.1 Wheeled vehicles and robots

| #   | Type                                      | Mechanism                                   | 3D simulation                                                                          | Board | Wave |
| --- | ----------------------------------------- | ------------------------------------------- | -------------------------------------------------------------------------------------- | ----- | ---- |
| W1  | Two-wheel differential drive (2WD)        | 2 TT motors + caster wheel, L298N           | 2 motorised revolute joints, rolling friction, the caster is a ball joint              | U     | B    |
| W2  | Four-wheel differential drive (4WD)       | 4 motors, skid steering                     | 4 revolute joints; tyre lateral friction decides how much it skids                     | U     | B    |
| W3  | Car-like steering (Ackermann)             | 1 steering servo + 1 drive motor via a diff | steering joints follow the servo angle, Ackermann geometry, spring suspension          | U     | B    |
| W4  | 1/10 scale race car (F1TENTH style)       | Ackermann + brushless ESC                   | like W3, plus ESC and a tyre model with slip (simplified Pacejka)                      | U, E  | D    |
| W5  | Mecanum wheel vehicle                     | 4 wheels with 45° rollers, moves sideways   | wheels are cylinders; friction force split along the roller direction (custom force)   | M     | C    |
| W6  | Three-wheel omni vehicle (kiwi drive)     | 3 omni wheels 120° apart                    | like W5, rollers at 90°                                                                | U     | C    |
| W7  | Tracked vehicle (tank)                    | 2 motors, 2 tracks                          | 5–7 hidden load wheels per side; the track is drawn with a texture scrolling at speed  | U     | C    |
| W8  | Six-wheel rocker-bogie (Mars rover style) | 6 motors + 4 steering servos                | free rocker and bogie joints, rough rocky terrain                                      | M     | E    |
| W9  | Two-wheel self-balancing robot            | 2 motors + MPU6050 + encoders               | inverted pendulum: tall body, centre of mass above the wheel axle                      | U     | C    |
| W10 | Ballbot                                   | 3 omni wheels driving a ball                | the ball is its own body; omni wheels touch the ball                                   | M     | E    |
| W11 | Car with trailer                          | Ackermann + towed trailer                   | ball joint hitch, reversing-with-trailer lesson                                        | U     | E    |
| W12 | Robot vacuum cleaner                      | round 2WD + bumper + cliff sensors          | bumper is a contact sensor, cliff sensors are raycasts to the floor, map of swept area | U     | C    |
| W13 | Warehouse patrol vehicle (AGV)            | 2WD or Mecanum + RFID or barcodes on floor  | RC522 tags placed on the floor, read when the vehicle passes over                      | U, M  | D    |
| W14 | Sumo / competition robot                  | heavy 2WD, line sensors at the edge         | round ring, 2 robots push each other, the opponent is a built-in AI                    | U     | D    |
| W15 | Self-balancing bicycle / motorbike        | 1 steering servo + motor + MPU6050          | balances by steering, single-track two-wheel model                                     | U     | E    |

### 3.2 Self-driving behaviours (apply to the vehicles in 3.1)

| #   | Behaviour                        | Sensors                                  | Algorithm taught                                        | 3D simulation                                        | Wave |
| --- | -------------------------------- | ---------------------------------------- | ------------------------------------------------------- | ---------------------------------------------------- | ---- |
| A1  | Line following                   | 2–5 IR eyes, 8-eye QTR array             | left/right compare, PID                                 | sample the floor colour under each eye from line map | B    |
| A2  | Obstacle avoidance               | HC-SR04, optionally on a scanning servo  | stop, turn, pick the free direction                     | raycasts in a 15° cone                               | B    |
| A3  | Wall following                   | 1–2 side HC-SR04 or VL53L0X              | PID on distance                                         | horizontal raycasts                                  | B    |
| A4  | Maze solving (Micromouse)        | 3–5 distance sensors + encoders          | left-hand rule, flood fill                              | seeded random 16×16 maze                             | C    |
| A5  | Odometry, drive to a coordinate  | encoders + MPU6050                       | position from distance travelled and turn angle         | compared with the true pose to grade the error       | C    |
| A6  | Follow an object or person       | HC-SR04 or IR sensor                     | hold distance and heading                               | target moves along a script                          | C    |
| A7  | GPS waypoint navigation          | GPS + QMC5883L compass                   | bearing and distance to the next waypoint               | large outdoor sandbox with geographic coordinates    | D    |
| A8  | 2D lidar, mapping, path planning | 360° scanning lidar (UART)               | occupancy grid, A\*, simple SLAM                        | 360 raycasts per revolution                          | E    |
| A9  | Camera lane keeping              | virtual camera                           | image thresholding, lane line detection                 | small image rendered from a car camera (section 5.5) | E    |
| A10 | Traffic signs and lights         | virtual camera or TCS34725 colour sensor | colour recognition, stop on red                         | scripted signs and traffic lights                    | D    |
| A11 | Automatic parking                | side and rear HC-SR04                    | find a gap, reverse along a path                        | car park with parked cars                            | D    |
| A12 | Behaviour cloning (end-to-end)   | virtual camera                           | record manual driving, run a model outside the firmware | record images + steering angle, run model over MQTT  | F    |
| A13 | Platooning and intersections     | the sensors above + MQTT                 | follow in a convoy, give way                            | several robots in one sandbox (T15.27)               | E    |

### 3.3 Legged robots

| #   | Type                             | Mechanism                   | 3D simulation                                           | Board       | Wave |
| --- | -------------------------------- | --------------------------- | ------------------------------------------------------- | ----------- | ---- |
| L1  | Small biped (Otto style)         | 4 SG90 servos               | chain of position-motor joints, flat feet with friction | U           | C    |
| L2  | Biped with 6–10 DOF              | 6–10 servos via PCA9685     | multibody joints, static balance on the centre of mass  | U, M        | E    |
| L3  | Quadruped, 8 servos              | 4 legs × 2 joints           | multibody, trot and crawl gaits                         | U + PCA9685 | D    |
| L4  | Quadruped, 12 servos (robot dog) | 4 legs × 3 joints + MPU6050 | like L3, 3-joint inverse kinematics                     | M + PCA9685 | E    |
| L5  | Hexapod, 12 / 18 servos          | 6 legs × 2–3 joints         | alternating tripod gait, walking on slopes              | M + PCA9685 | E    |
| L6  | Theo Jansen walker               | 1–2 motors + linkage        | closed kinematic chains with impulse joints             | U           | E    |

### 3.4 Arms and fixed robots

| #   | Type                                | Mechanism                               | 3D simulation                                                                                 | Board | Wave |
| --- | ----------------------------------- | --------------------------------------- | --------------------------------------------------------------------------------------------- | ----- | ---- |
| R1  | Pan-tilt                            | 2 servos, carries a sensor or laser     | 2 revolute joints; the laser draws a dot on the wall                                          | U     | B    |
| R2  | 2–3 DOF arm                         | 2–3 servos                              | multibody, forward and inverse kinematics                                                     | U     | C    |
| R3  | 4–6 DOF arm with gripper            | 4–6 servos, servo gripper               | gripper holds objects by contact friction, objects have mass                                  | U, M  | C    |
| R4  | SCARA                               | 2 revolute joints + vertical stepper    | revolute + prismatic joints                                                                   | U     | D    |
| R5  | XY plotter                          | 2 A4988 steppers + pen-lift servo       | 2 prismatic joints, pen strokes drawn on a paper texture                                      | U     | B    |
| R6  | Mini CNC / laser engraver           | 3 steppers, runs G-code                 | like R5 plus a Z axis, cuts show on the workpiece                                             | U     | D    |
| R7  | 3D printer (print head motion)      | 3–4 steppers + heater                   | the head lays filament layer by layer (mesh built from the path)                              | M     | E    |
| R8  | Delta robot                         | 3 servos + parallel arms                | closed chains, parallel kinematics                                                            | U     | E    |
| R9  | Sorting conveyor                    | motor + colour sensor + pusher servo    | the belt is a surface with velocity, objects ride on it                                       | U     | C    |
| R10 | Target-tracking turret (soft balls) | pan-tilt + launcher motor               | projectiles fly ballistic paths                                                               | U     | D    |
| R11 | Inverted pendulum on a cart         | 1 motor + encoder                       | cart on a rail, pendulum on a free joint                                                      | U     | C    |
| R12 | Ball on plate                       | 2 servos tilt a plate + position sensor | ball rolls on the tilted plate                                                                | U     | D    |
| R13 | Rubik's cube solver / chess robot   | several servos or steppers              | many small bodies (cubies, chess pieces) with scripted recognition; arm or gripper moves them | M     | F    |

### 3.5 Drones and aircraft

| #   | Type                                       | Mechanism                                   | 3D simulation                                                  | Board | Wave |
| --- | ------------------------------------------ | ------------------------------------------- | -------------------------------------------------------------- | ----- | ---- |
| D1  | Single-axis test rig (gimbal rig)          | 2 motors on a bar pivoting on 1 axis        | 1 revolute joint; introductory PID lesson for drones           | U, P  | C    |
| D2  | Blimp                                      | 2–3 small motors + servo                    | buoyancy close to weight, high drag, slow flight               | U     | C    |
| D3  | Quadcopter, X / + frame                    | 4 motors + ESCs, MPU6050                    | per-rotor thrust k·ω² and torque, motor lag, battery sag       | U, P  | D    |
| D4  | Quadcopter with altitude and position hold | D3 + BMP280 + downward VL53L0X + GPS        | ground effect, noisy wind                                      | P, E  | D    |
| D5  | Tricopter                                  | 3 motors + servo tilting the tail motor     | the servo tilts the thrust vector to yaw                       | P     | E    |
| D6  | Hexacopter / octocopter                    | 6–8 motors                                  | plus a lesson where one motor fails and it still lands         | P     | E    |
| D7  | Coaxial                                    | 2 counter-rotating propellers + tilt servos | balance torque between the 2 propellers                        | P     | E    |
| D8  | Single-rotor helicopter                    | main rotor + tail rotor + servos            | simplified: collective gives lift, cyclic gives tilt torque    | P, E  | E    |
| D9  | Fixed-wing aircraft                        | 1 motor + aileron, elevator, rudder servos  | lift and drag per surface from angle of attack, with stall     | P, E  | E    |
| D10 | Flying wing                                | 1 motor + 2 elevon servos                   | like D9, elevon mixing                                         | P, E  | E    |
| D11 | Hybrid VTOL                                | quad + forward pusher motor + wing          | combines the D3 and D9 models, transition between flight modes | E     | F    |
| D12 | Delivery drone                             | D4 + payload release servo                  | the parcel is a body on a joint, released when the servo opens | P, E  | E    |
| D13 | Drone swarm                                | several D3 + MQTT                           | formation flight, collision avoidance                          | E     | F    |

### 3.6 Surface and underwater

| #   | Type                        | Mechanism                               | 3D simulation                                                           | Board | Wave |
| --- | --------------------------- | --------------------------------------- | ----------------------------------------------------------------------- | ----- | ---- |
| S1  | Twin-propeller surface boat | 2 differential motors                   | buoyancy from sample points on the hull below the waterline, water drag | U     | D    |
| S2  | Rudder-steered boat         | 1 motor + rudder servo                  | like S1, the rudder makes a side force that grows with speed            | U     | D    |
| S3  | GPS autonomous boat         | S1 + GPS + compass                      | lake sandbox with a current                                             | U, E  | D    |
| S4  | Sailboat                    | sail servo + rudder servo + wind sensor | sail force from the apparent wind angle, sailing-upwind lesson          | U     | E    |
| S5  | Underwater ROV              | 4–6 thrusters + MS5837 depth sensor     | neutral buoyancy, 3-axis drag, water gets darker with depth             | M, P  | E    |
| S6  | Robot fish                  | 1–2 tail-flapping servos                | mean thrust from flap amplitude and frequency (simplified model)        | U     | E    |

### 3.7 Special robots

These were backlog in the first draft. The owner wants every robot type, so they are in scope.
The core is enough for all of them; each adds one force model or sensor.

| #   | Type                        | Mechanism                                               | 3D simulation                                                                                                | Board       | Wave |
| --- | --------------------------- | ------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ | ----------- | ---- |
| X1  | Wall climber                | 2WD + ducted suction fan (ESC)                          | `suction` force pushes the body onto the wall (pressure difference × skirt area); slips if friction < weight | U           | F    |
| X2  | Cable climber               | 2 motorised friction wheels clamped on a cable          | prismatic joint along a vertical cable, wheel grip from the clamp force                                      | U           | F    |
| X3  | Sphere robot (Sphero style) | internal 2WD or pendulum drive inside a shell + MPU6050 | the shell rolls; the inner drive shifts the centre of mass to make torque                                    | U           | F    |
| X4  | Snake robot                 | 6–12 servo segments via PCA9685                         | servo chain with `anisotropicFriction` (low along the body, high sideways), serpentine gait                  | M + PCA9685 | F    |
| X5  | Exoskeleton arm assist      | elbow servo + load cell / FSR + EMG sensor              | `humanArm` model (forearm mass, muscle torque from a script); the servo adds assist torque                   | U           | F    |
| X6  | EMG prosthetic hand         | 5 finger servos + EMG sensor                            | scripted muscle activation drives the EMG envelope; fingers close on objects by contact                      | U, M        | F    |

## 4. Tools and frameworks

### Chosen

| Need                     | Library                                                                           | License      | Why                                                                                                               |
| ------------------------ | --------------------------------------------------------------------------------- | ------------ | ----------------------------------------------------------------------------------------------------------------- |
| 3D rendering             | **three.js**                                                                      | MIT          | the standard for WebGL/WebGPU on the web                                                                          |
| 3D in React              | **@react-three/fiber** + **@react-three/drei**                                    | MIT          | the web app is Next 16 + React 19                                                                                 |
| Post-processing          | **@react-three/postprocessing** (only in the high-quality mode)                   | MIT          | soft shadows, SSAO                                                                                                |
| Physics                  | **Rapier** (`@dimforge/rapier3d-compat`, WASM)                                    | Apache-2.0   | fast, runs in a worker, deterministic on the same build, has raycasts, impulse joints, motorised multibody joints |
| Aero- and hydrodynamics  | our own code in `packages/world`                                                  | MIT (ours)   | Rapier has none; forces are applied to rigid bodies each step                                                     |
| Water surface            | our own water shader, or `Water` from the three.js examples                       | MIT          | for S1–S6                                                                                                         |
| Terrain                  | Rapier heightfield collider + mesh from a height map                              |              | for W8, A7, D4                                                                                                    |
| Robot and part visuals   | **procedural meshes from three.js primitives**, built in code                     | MIT (ours)   | no downloaded models, no licence risk, tiny bundle; see decision below                                            |
| Manual control input     | browser **Gamepad API** + keyboard                                                | web standard | virtual RC transmitter for cars and drones                                                                        |
| Robot and sandbox schema | **zod** (already used)                                                            | MIT          | validation on save and load                                                                                       |
| UI state                 | **zustand** (already used)                                                        | MIT          |                                                                                                                   |
| Tests                    | vitest (physics headless on Node), Playwright + Chromium with WebGL (SwiftShader) |              |                                                                                                                   |
| URDF import (backlog)    | `urdf-loader`                                                                     | Apache-2.0   | for advanced learners                                                                                             |

Rapier runs **inside the simulation worker**, next to the CPU. The main thread only receives body
poses (a `Float32Array` sent as a transferable) and interpolates them for drawing. So the grader runs
the same physics code without rendering.

Decision (2026-12-18): every robot and part is drawn procedurally from primitives (boxes, cylinders,
spheres, extrusions, lathes) in code, clean and recognisable. The first draft planned Blender-made
glTF/.glb files optimised with gltf-transform (MIT); that stays an option for later polish but is
not needed for any task.

### Considered and not chosen

- **Babylon.js** (Apache-2.0): a full engine, but heavy and not React-style.
- **cannon-es**: not deterministic, little maintenance. **Jolt (WASM)**: fast but little React
  integration. **Ammo.js**: old.
- **MuJoCo WASM** (Apache-2.0): a very good fit for legged robots, but the WASM build is not stable
  yet and we would have to write the React bridge ourselves. Re-evaluate during the legged robots task
  (T15.16); if Rapier multibody cannot hold a stable gait, move only the legged lessons to MuJoCo.
- **Gazebo, Webots, Isaac Sim, AirSim**: desktop or server applications, they do not run in a
  learner's browser.
- **Never read or copy code** from ArduPilot, Betaflight, MultiWii or iNav (GPL). PX4 is BSD, but we
  still write the reference controllers ourselves from textbook theory, as rule 3 of `TASKS.md`
  requires.
- 3D models from Sketchfab or TurboSquid: licence risk. Not used (see the procedural decision above).
  Any CC-BY asset added later is credited in `docs/LICENSING.md`.

## 5. Architecture

```
apps/web  (main thread)
  features/robot/   RobotBuilder, WorldEditor, Scene3D (R3F), Telemetry, Gamepad
        ▲ poses, telemetry (every frame)        │ robot spec, world spec, commands, gamepad
        │                                       ▼
packages/sim-core  worker
  CPU (avr8js / rp2040js) ──PWM, servo, ESC, stepper──▶ packages/world (Rapier, fixed 1 ms step)
        ▲                                                   │ forces: motor, rotor, wing, water, wind
        └──── sensors (distance, line, IMU, compass, pressure, GPS, lidar, camera...) ◀──┘
packages/grader  uses packages/world headless for sandbox rules
```

### 5.1 New packages

- `packages/robot`: the `RobotSpec` schema (zod), the mechanical parts catalog, and mass, centre of
  mass, inertia, thrust-to-weight and run or flight time calculations. Pure TypeScript, no WebGL.
- `packages/world`: builds the Rapier world from `RobotSpec` + `WorldSpec`, the force models, the
  sensors and the lockstep loop. Pure TypeScript + WASM, runs on Node for tests.

`RobotSpec` links to the circuit by id: for example the left wheel
`{ motor: "m1", driver: "l298n1", channel: "A" }` points to part `l298n1` on the canvas. A project
stores `robot` and `world` next to `circuit`, with a `version` so `packages/migrate` can upgrade it
later.

### 5.2 Force models (`packages/world/src/forces/`)

Each model is a function `apply(body, state, dt)` with its own tests and a "Known limits" note.

| Model                 | Used by                                  | What it does                                                                                          |
| --------------------- | ---------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| `dcMotor`             | W1–W15, R9, R11, X1–X3                   | torque = k·(V·duty − k_e·ω)/R, stall torque and no-load speed from the datasheet                      |
| `servo`               | W3, L1–L6, R1–R13, D5, D9, S2, S4, X4–X6 | 1–2 ms pulse to a target angle, rotation speed and torque limited per the datasheet                   |
| `stepper`             | R4–R7, R13                               | angle per step from the existing `A4988`/`Stepper` models, missed steps when overloaded               |
| `rollerWheel`         | W5, W6, W10                              | splits the friction force along the roller direction                                                  |
| `track`               | W7                                       | traction along the track's contact strip                                                              |
| `tire`                | W3, W4, W11, W15                         | lateral force from slip angle (simplified Pacejka)                                                    |
| `rotor`               | D1–D13                                   | thrust T = k_T·ω², yaw torque Q = k_Q·ω², motor time constant ~30 ms, ESC 1000–2000 µs, ground effect |
| `wing`                | D9–D11                                   | lift and drag from angle of attack per surface, stall above ~15°, control surfaces driven by servos   |
| `rotorHead`           | D8                                       | collective gives lift, cyclic gives tilt torque, the tail rotor cancels the main rotor torque         |
| `buoyancy`            | D2, S1–S6                                | buoyancy from submerged volume at sample points, linear + quadratic water drag                        |
| `thruster`            | S1, S3, S5                               | propeller thrust from PWM, different forward and reverse                                              |
| `sail`                | S4                                       | sail force from the apparent wind angle                                                               |
| `fin`                 | S6                                       | mean thrust from flap amplitude and frequency                                                         |
| `wind`                | D, S                                     | steady wind + seeded gusts                                                                            |
| `battery`             | all                                      | voltage sags with current and remaining charge; motors weaken as the battery drains                   |
| `suction`             | X1                                       | normal force = Δp·A from fan speed (fan pressure curve), lost when the skirt leaves the surface       |
| `anisotropicFriction` | X4                                       | Coulomb friction with different coefficients along and across each segment                            |
| `humanArm`            | X5                                       | forearm and hand as a rigid link with scripted muscle torque and a payload; reports the joint torque  |

### 5.3 Sensors in the sandbox

| Sensor                                    | Chip model exists?             | How the value comes from the sandbox                                        |
| ----------------------------------------- | ------------------------------ | --------------------------------------------------------------------------- |
| HC-SR04                                   | yes                            | raycasts in a 15° cone                                                      |
| Line tracking (TCRT5000, QTR-8 array)     | in progress (other workflow)   | floor colour right under each eye                                           |
| IR obstacle sensor                        | new                            | short raycast with a threshold                                              |
| VL53L0X / VL53L1X (ToF, I2C)              | **new**                        | narrow raycast                                                              |
| 360° scanning lidar (UART, RPLIDAR style) | **new**                        | 360 rays per revolution, UART packets defined from the protocol datasheet   |
| MPU6050                                   | yes                            | body specific force and angular rate, with seeded noise and bias            |
| QMC5883L / HMC5883L (compass)             | **new**                        | fixed Earth field per sandbox, rotated into the robot frame                 |
| BMP280                                    | yes                            | pressure from altitude (standard atmosphere)                                |
| MS5837 (depth)                            | **new**                        | water pressure from depth                                                   |
| GPS NEO-6M                                | yes                            | position, speed, course; the sandbox has a geographic origin                |
| Wheel encoder                             | yes (`RotaryEncoder`)          | pulses from wheel angle                                                     |
| Limit switch / bumper                     | yes (push button)              | Rapier contact events                                                       |
| TCS34725 (colour sensor)                  | **new**                        | colour of the surface or object in front of the sensor                      |
| HX711 + load cell                         | yes                            | contact force at a gripper or weight on a conveyor                          |
| INA219 (battery current and voltage)      | **new**                        | from the `battery` model                                                    |
| RC522 RFID                                | in progress (other workflow)   | tags placed on the floor, read when close                                   |
| Virtual camera                            | **new**, ESP32-S3 or MQTT only | see 5.5                                                                     |
| RC receiver (PPM/SBUS)                    | **new**                        | from the Gamepad API controller                                             |
| Wind sensor (for S4)                      | **new**                        | apparent wind direction and speed                                           |
| EMG sensor (MyoWare-style envelope)       | **new**                        | analog envelope from a scripted or slider-driven muscle activation (X5, X6) |
| FSR (force sensitive resistor)            | **new**                        | contact force at a fingertip or cuff, as a resistance into a divider        |

New drivers: **PCA9685** (16-channel servo, I2C), required for legged robots, snakes and many-DOF
arms; **ESC** (reads a servo pulse, has an arming sequence); **TB6612FNG** (a common small motor
driver for mini cars).

### 5.4 World and sandboxes

`WorldSpec` holds: the floor (flat, heightfield, line texture), walls and obstacles, objects that can
be pushed or picked, goal zones, water (level, current), wind, the geographic origin, scripted
traffic lights and signs, objects moving along paths, and built-in opponent robots (for W14), plus
vertical walls and cables for X1 and X2. Sample sandboxes: line track, maze, living room (W12),
warehouse (W13), streets with an intersection and a car park (A10, A11), sumo ring, Mars terrain
(W8), drone field with gates to fly through (D3, D4), lake (S1–S4), dive tank (S5), climbing wall
(X1, X2), table with a cube or chessboard (R13).

### 5.5 Virtual camera

The worker uses `OffscreenCanvas` to render small images (for example 80×60 grayscale at 10 fps)
from a camera mounted on the robot. Images cannot reach an Uno or Nano. There are two paths:

1. The ESP32-S3 reads images through an emulated `esp_camera` API in the shim (needs T15.30).
2. Images go over MQTT to an outside program, and driving commands come back to the board.
   If rendering is not available, camera lessons show a clear error and do not hang.

### 5.6 Determinism

Fixed 1 ms step, noise from a seeded PRNG, a fixed order of applied forces. The same code and the
same sandbox always give the same trajectory, so the grader is fair and runs can be replayed.

## 6. 3D UI

- **"Sandbox" tab** next to the "Circuit" tab, lazy-loaded with `next/dynamic` (`ssr: false`).
  Pages without a robot do not load three.js or Rapier.
- **Camera:** orbit, chase, first person, and a top-down (2D) view for slow machines.
- **Robot Builder:** drag mechanical parts, attach at snap points, rotate, adjust joints; a stats
  panel (mass, thrust-to-weight with a warning below 2, estimated flight time).
- **World Editor:** draw lines with splines, place walls, obstacles, goal zones, water, wind.
- **Overlays:** sensor rays, thrust vectors, centre of mass, travelled path, PID plots over time.
- **Telemetry:** a text panel (position, speed, angles, sensor values) readable by screen readers.
- **Replay:** rewind a run (inputs are stored, not video, thanks to determinism).
- **Controller:** Gamepad API or keyboard, producing RC receiver signals for the firmware.
- **Light mode:** shadows off, capped pixel ratio, simple meshes; respects `prefers-reduced-motion`.

## 7. Lessons and grading

New rules in `packages/grader`: `reachZone`, `noCollision`, `followLine` (share of time on the
line), `withinTime`, `pathError` (error against a reference path), `holdAltitude`, `maxTilt`,
`hover`, `passGates` (fly through gates in order), `servoAngle`, `objectInZone` (object picked and
placed in the right spot), `drawingMatches` (pen strokes match a target shape), `stayAfloat`,
`depthHold`, `batteryLeft`.

Courses (5–8 lessons each, every lesson with a reference solution and a wrong solution to test the
grading rules). Every lesson teaches thoroughly: concept and intuition, the math, wiring, a full code
walkthrough, common mistakes, exercises, checkpoints, and "going further".

| Course                         | Robot types                               | Wave |
| ------------------------------ | ----------------------------------------- | ---- |
| Robotics fundamentals (theory) | none; see T15.34                          | B–E  |
| Self-driving basics            | W1, A1–A3                                 | B    |
| Plotters and pan-tilt          | R1, R5                                    | B    |
| Car-like steering              | W3, A10, A11                              | B–D  |
| Robot arms                     | R2, R3, R9                                | C    |
| Balance control (PID)          | W9, R11, R12, D1                          | C–D  |
| Localisation and mazes         | A4, A5, A6, W12                           | C    |
| Special wheels                 | W5, W6, W7                                | C    |
| Legged robots                  | L1, L3–L5                                 | C–E  |
| Drones: first flights          | D1–D4                                     | C–D  |
| Aircraft and helicopters       | D5–D11                                    | E–F  |
| Boats and underwater robots    | S1–S6                                     | D–E  |
| Outdoor autonomous vehicles    | A7, W8, S3                                | D–E  |
| Lidar, maps and cameras        | A8, A9                                    | E    |
| Multi-robot systems            | A13, D13                                  | E    |
| Competitions                   | W14, sumo, line racing, drone gate racing | D    |
| Swarms and machine learning    | A12                                       | F    |
| Puzzle and game robots         | R13                                       | F    |
| Special robots                 | X1–X6                                     | F    |

Built as two courses (T15.23, T15.24): "Boats and sailing" (S1–S4) and "Underwater robots" (S5, S6). T15.27–T15.29 split the lidar course: "Lidar, maps and cameras" (A8, A9) and "Multi-robot systems" (A13 platoon and crossroads, D13 swarm); A12 stays in "Swarms and machine learning", which is not built yet.

## 8. Task list

Sizes: S ≤ half a day, M ≈ 1–2 days, L ≈ 3–5 days (one developer). `[review]` = a person must check.

### 8.1 Core

- **T15.1 `packages/world` and the lockstep loop** (L)
  - Files: `packages/world/src/` (world, stepper, rng), hook in `packages/sim-core/src/runtime/worker.ts`.
  - Done when: a 2-wheel box robot at a fixed duty travels v·t (error < 2%); 2 runs with the same
    input give the same trajectory hash; 1 s of simulated 2WD runs on Node in < 100 ms.
- **T15.2 Actuator bridge** (M), depends on T15.1
  - L298N, L293D, TB6612FNG, servo, PCA9685, A4988/28BYJ-48 and ESC output `{ duty, direction }`,
    `{ angle }` or `{ steps }` to `world`. Split out the motor speed code now inside `L293d`.
  - Done when: each driver has a unit test going from a compiled sketch to a speed or angle in `world`.
- **T15.3 Basic sensor bridge** (M), depends on T15.1
  - HC-SR04, line tracking, IR obstacle, MPU6050, encoder, bumper, BMP280, GPS.
  - Done when: with a wall at 50 cm the sketch prints 50 ± 1 cm; tilting the car 10° gives an MPU6050
    angle of 10 ± 0.5°.
- **T15.4 `packages/robot`: schema and calculations** (M)
  - Done when: mass, centre of mass and thrust-to-weight of 3 sample robots match hand calculations.
- **T15.5 Basic force models** (M), depends on T15.1: `dcMotor`, `servo`, `stepper`, `battery`.
- **T15.6 `WorldSpec` and the first sample sandboxes** (M): floor, line, walls, obstacles, goal
  zones; line track and maze sandboxes.

### 8.2 UI

- **T15.7 Scene3D and the Sandbox tab** (L) `[review]`, depends on T15.1
  - Done when: Playwright opens a sample lesson, presses Run and the telemetry changes; the bundle of
    pages without robots does not grow; ≥ 50 fps on the chosen reference machine; the 2D mode works
    without WebGL.
- **T15.8 Robot Builder** (L) `[review]`, depends on T15.4, T15.7
  - Done when: an e2e test builds a 2WD car from scratch, saves, reloads and runs it.
- **T15.9 World Editor** (M) `[review]`, depends on T15.6, T15.7
- **T15.10 Overlays, plots, replay** (M) `[review]`
- **T15.11 Controller and virtual RC receiver** (S): Gamepad API, keyboard, PPM/SBUS model.
- **T15.12 Sandbox grading rules** (M), depends on T15.1, T15.3
  - Done when: each rule has tests with a reference and a wrong solution, run headless in
    `grade.worker.ts`.

### 8.3 Per robot group

- **T15.13 Basic wheeled vehicles** (M): W1, W2, W12, parts and procedural visuals, the
  "Self-driving basics" course.
- **T15.14 Ackermann vehicles** (M): W3, W11, `tire` model, suspension; the "Car-like steering" course.
- **T15.15 Special wheels** (M): W5, W6, W7, `rollerWheel` and `track` models.
- **T15.16 Legged robots** (L): L1–L6, PCA9685, multibody joints. Start with a 1-day spike: L3 walks
  straight and stable on Rapier. If not, evaluate MuJoCo WASM (section 4).
  **Spike result: go on Rapier.** With 16 solver iterations for robots with servo joints or
  closed loops, L3 crawls 1 m straight within 10° of level and L5 walks 1 m with its tripod gait;
  MuJoCo WASM is not needed (details in TASKS.md, T15.16).
- **T15.17 Arms and fixed machines** (L): R1–R13, gripping, conveyor, pen strokes, layer-by-layer
  printing, and the R13 Rubik's cube solver and chess robot.
- **T15.18 Balance lessons** (M): W9, W15, R11, R12.
- **T15.19 Advanced self-driving** (M): A4–A6, A10, A11; TCS34725 model; street and car park sandboxes.
- **T15.20 Outdoors and GPS** (M): A7, W8, heightfield, QMC5883L model.
- **T15.21 Multirotor drones** (L), depends on T15.2, T15.3: D1–D7, D12, `rotor` and `wind` models,
  ESC, downward VL53L0X. Done when: the reference solution holds 1 m ± 10 cm altitude for 10 s; a
  wrong PID falls and fails the grade.
- **T15.22 Aircraft and helicopters** (L): D8–D11, `wing` and `rotorHead` models, D11 VTOL transition.
- **T15.23 Surface water** (L): S1–S4, S6, `buoyancy`, `thruster`, `sail`, `fin`, water shader.
- **T15.24 Underwater** (M): S5, MS5837 model, 3-axis drag.
- **T15.25 Competitions** (M): W14 with a built-in opponent, line racing, drone gate racing, leaderboard.

### 8.4 Advanced sensors, multiple robots, ESP32

- **T15.26 New sensor models** (M): VL53L0X, QMC5883L, MS5837, INA219, TCS34725, IR obstacle; each
  model follows its datasheet, has unit tests and an example, like the Phase 14 models.
- **T15.27 Several robots in one sandbox** (L): one CPU per robot sharing one `world`; communication
  over MQTT; D13 drone swarm and A13 platooning.
- **T15.28 360° lidar** (M): UART model + raycasts, occupancy grid and A\* lesson.
- **T15.29 Virtual camera** (L): OffscreenCanvas in the worker, the MQTT path; A9 lane keeping and A12
  behaviour cloning.
- **T15.30 ESP32 lockstep and I2C** (L): QEMU runs with `-icount` for determinism, the service pauses
  QEMU every 1 ms to exchange sensor data; the shim adds `Wire` so MPU6050 and BMP280 can be read.
  **Spike result (2026-12-18): no-go.** QMP `stop`/`cont` cannot stop at an exact simulated time; the
  gdbstub can (exact 1 ms steps) but runs at only 0.42–0.56x real time, and `-icount` runs still split
  into two boot timings. Robots that need a fast control loop support only the Uno, Nano, Mega and
  Pico; the playground says so when an ESP32 is selected. Measurements in `docs/TASKS.md` (T15.30).

### 8.5 Quality

- **T15.31 Performance, accessibility, security** (M) `[review]`: keyboard camera controls,
  screen-reader telemetry, size limits on robots and sandboxes when saving (zod + limits on number of
  bodies, joints and rays) so one project cannot hang the worker; a time budget per physics step.
- **T15.32 Procedural 3D visuals** (L) `[review]`: a procedural mesh builder for every part in
  section 3 (motors, wheels, frames, propellers, servos, hulls, sensors), shared materials, level of
  detail for the light mode; no downloaded models.

### 8.6 Special robots and theory

- **T15.33 Special robots** (L): X1–X6, `suction`, `anisotropicFriction` and `humanArm` models, EMG
  and FSR sensor models, climbing wall sandbox; the "Special robots" course.
- **T15.34 Robotics fundamentals courses** (L): theory courses with interactive checkpoints and small
  sandboxes: coordinate frames and transforms, forward and inverse kinematics, rigid body dynamics,
  motors, gearing and power, sensors and noise, filters (complementary, Kalman), control (PID,
  cascaded loops, tuning), path planning (BFS, A\*, potential fields), localisation and mapping.

### 8.7 Backlog

Custom model upload (glTF/STL, size checks, parsed in the worker) and URDF import. Every robot type
is in scope (sections 3.1–3.7).

## 9. Order and time estimate

| Wave     | Tasks                                                                                    | What learners get                                                    | Estimate (1 person) |
| -------- | ---------------------------------------------------------------------------------------- | -------------------------------------------------------------------- | ------------------- |
| A        | T15.1–T15.6                                                                              | nothing visible yet, tests only                                      | 2–3 weeks           |
| B        | T15.7, T15.9, T15.12, T15.13, T15.14 (W3 part), R1 and R5 in T15.17, first T15.34 course | 2WD car, Ackermann car, plotter, pan-tilt in 3D, with grading        | 3–4 weeks           |
| C        | T15.8, T15.10, T15.11, T15.15, T15.18, T15.19 (A4–A6), T15.17 (rest), L1, D1, D2         | design your own robot, arms, balancing robots, mazes, special wheels | 4–5 weeks           |
| D        | T15.21, T15.23 (S1–S3), T15.25, T15.26, T15.19 (A10, A11), T15.20, L3                    | quadcopter, boats, competitions, outdoors                            | 4–5 weeks           |
| E        | T15.16 (all), T15.22 (D8–D10), T15.23 (S4, S6), T15.24, T15.27–T15.30, rest of T15.34    | all legged robots, aircraft, underwater, lidar, camera, ESP32        | 6–8 weeks           |
| F        | T15.33, A12 (T15.29), D11 (T15.22), D13 (T15.27), R13 (T15.17)                           | special robots, VTOL, swarms, behaviour cloning, puzzle robots       | 3–4 weeks           |
| Parallel | T15.31, T15.32                                                                           | alongside the waves                                                  | 2–3 weeks           |

About 24–32 weeks in total for one person. Wave A is the shared base and must be done in order. From
wave B on, each robot group (T15.13–T15.25, T15.33) is nearly independent, so several agents or
people can work in parallel, one group each.

## 10. Risks

- **Bundle size and slow school machines:** three.js + Rapier WASM is about 2 MB. They load only on
  robot pages, there is a 2D fallback, and procedural visuals add almost nothing.
- **Simulation speed:** the AVR CPU plus 1 ms physics must keep up with real time. Robots with many
  joints (L4, L5, X4) and several robots (T15.27, D13) can be slow. If they cannot keep up, slow the
  display down (slow motion) instead of skipping steps, to stay deterministic.
- **Legged robots on Rapier:** multibody joints may jitter or slip. There is a spike and a MuJoCo
  fallback (T15.16).
- **Aero- and hydrodynamics:** the models are at an educational level and do not replace specialised
  simulators. Each model has a "Known limits" note like the existing models.
- **ESP32:** T15.30 spike was a no-go (see T15.30): no lockstep, so fast-loop robots use U/M/P.
- **Number of parts to draw:** about 150–200 mechanical parts. Start with simple shapes and refine
  them, since physics only needs colliders.

## 11. Owner decisions

1. Wave order: keep section 9 (vehicles first, drones in wave D) or move drones earlier?
2. Main board for drones: Nano/Pico (proposed) or ESP32 required? (The T15.30 spike found the ESP32 cannot run in lockstep.)
3. The 3D sandbox as its own tab next to the circuit canvas (proposed) or replacing the canvas in
   robot lessons?
4. May learners upload their own 3D models (needs moderation and size limits)?
5. Is online competition between learners needed (T15.25 + leaderboard)?

Answered on 2026-12-18: every robot type, basic to advanced, is in scope (section 3.7, wave F), and
robot visuals are procedural (section 4).
