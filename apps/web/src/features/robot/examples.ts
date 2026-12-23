import type { RobotProject } from "./samples";

/**
 * Robot examples in the playground's picker. Only the titles live here: the robot, sandbox and
 * parts catalog load when one is picked, so the playground bundle does not grow.
 */
export const ROBOT_EXAMPLE_LIST = [
  {
    id: "robot-avoider",
    title: "Robot: 2WD obstacle avoider",
    summary:
      "A 2WD car in a walled room drives forward and turns away from walls (open the Sandbox tab).",
  },
  {
    id: "robot-rc-car",
    title: "Robot: 2WD RC car",
    summary:
      "Drive a 2WD car with the virtual transmitter (W/S, A/D) through an RC receiver's PPM on D2.",
  },
  // Car-like robots (T15.14, T15.19): titles must match carSamples.ts (examples.test.ts).
  {
    id: "robot-ackermann",
    title: "Robot: Ackermann car",
    summary:
      "A car with servo steering and a rear motor drives a figure eight (open the Sandbox tab).",
  },
  {
    id: "robot-lane-keeping",
    title: "Robot: lane keeping car",
    summary: "The Ackermann car follows the white lane line around a street block with a QTR-8RC.",
  },
  {
    id: "robot-traffic-lights",
    title: "Robot: traffic lights",
    summary:
      "The lane keeping car stops at red lights and goes on green with a TCS34725 colour sensor.",
  },
  {
    id: "robot-parking",
    title: "Robot: parallel parking",
    summary: "The car measures the gap between parked cars with a side sonar and reverses into it.",
  },
  {
    id: "robot-race-car",
    title: "Robot: 1/10 race car",
    summary: "A 1/10 race car with an ESC and slipping tyres laps a track (open the Sandbox tab).",
  },
  {
    id: "robot-trailer",
    title: "Robot: car with trailer",
    summary: "The Ackermann car tows a trailer and reverses: see how the trailer swings away.",
  },
  {
    id: "robot-mecanum",
    title: "Robot: mecanum car",
    summary: "Four mecanum wheels drive a square without turning: forward, strafe, back, strafe.",
  },
  {
    id: "robot-kiwi",
    title: "Robot: kiwi drive",
    summary: "Three omni wheels 120° apart drive forward, spin and slide sideways.",
  },
  {
    id: "robot-tank",
    title: "Robot: tank",
    summary: "Two rubber tracks: turn on the spot, then climb a 15° ramp.",
  },
  {
    id: "robot-balance",
    title: "Robot: self-balancing robot",
    summary: "An MPU6050, a complementary filter and a PID loop keep a two-wheeled robot upright.",
  },
  {
    id: "robot-cartpole",
    title: "Robot: inverted pendulum on a cart",
    summary:
      "A cart drives under a free rod to keep it upright, with a PD loop on the pivot encoder.",
  },
  {
    id: "robot-bicycle",
    title: "Robot: self-balancing bicycle",
    summary: "A bike that stays up by steering into its fall, with an MPU6050 and a PD loop.",
  },
  {
    id: "robot-ballbot",
    title: "Robot: ballbot",
    summary: "Three omni wheels roll a ball under the robot to keep it standing on top.",
  },
  {
    id: "robot-ball-plate",
    title: "Robot: ball on plate",
    summary: "Two servos tilt a plate to hold a steel ball in the centre, read by a touch panel.",
  },
  {
    id: "robot-square",
    title: "Robot: 2WD car drives a square",
    summary: "The classic first program: forward, turn 90°, four times, on a practice floor.",
  },
  {
    id: "robot-4wd",
    title: "Robot: 4WD skid-steer car",
    summary: "Four driven wheels: drive, then spin in place both ways and see the tyres skid.",
  },
  {
    id: "robot-pid-line",
    title: "Robot: PID line follower (5 eyes)",
    summary: "A 5-channel sensor bar and a PD controller follow the hard track's hairpins.",
  },
  {
    id: "robot-scanner",
    title: "Robot: obstacle avoider with a scanning sonar",
    summary: "An HC-SR04 on a servo looks left and right and the car turns toward open space.",
  },
  {
    id: "robot-wall",
    title: "Robot: wall follower",
    summary: "A side sonar and a PD controller keep the wall on the right at 15 cm.",
  },
  {
    id: "robot-vacuum",
    title: "Robot: robot vacuum",
    summary: "A round robot bumps around a living room and stops at the top of the stairs.",
  },
  {
    id: "robot-agv",
    title: "Robot: warehouse AGV",
    summary: "A 4WD AGV follows the aisle line and reads the RFID tag at every station.",
  },
  {
    id: "robot-micromouse",
    title: "Robot: Micromouse (flood fill)",
    summary:
      "A Micromouse explores a seeded 16×16 maze with three sonars and two encoders and finds the middle by flood fill.",
  },
  {
    id: "robot-odometry",
    title: "Robot: odometry to a coordinate",
    summary:
      "A 2WD car works out its position from its wheel encoders and drives to (1 m, 0.5 m left).",
  },
  {
    id: "robot-follower",
    title: "Robot: follow a walking target",
    summary: "Two sonars keep a 2WD car 40 cm behind a target walking across the floor.",
  },
  {
    id: "robot-gps",
    title: "Robot: GPS waypoints with a compass",
    summary: "An outdoor rover visits three GPS waypoints in a park, steering by its compass.",
  },
  {
    id: "robot-rover",
    title: "Robot: rocker-bogie Mars rover",
    summary:
      "A six-wheel rocker-bogie rover crosses a Mars rock field with all six wheels on the ground.",
  },
  {
    id: "robot-otto",
    title: "Robot: Otto biped",
    summary: "A 4-servo biped walks forward with a gait table (open the Sandbox tab).",
  },
  {
    id: "robot-humanoid",
    title: "Robot: 10-servo humanoid",
    summary:
      "A 10-servo biped on a PCA9685 stands on one foot, then steps, by moving its centre of mass.",
  },
  {
    id: "robot-quadruped",
    title: "Robot: 8-servo quadruped",
    summary: "A quadruped on a PCA9685 walks with the crawl gait and inverse kinematics.",
  },
  {
    id: "robot-dog",
    title: "Robot: 12-servo robot dog",
    summary: "A 12-servo robot dog trots with 3-joint legs on a PCA9685.",
  },
  {
    id: "robot-hexapod",
    title: "Robot: hexapod",
    summary: "A 12-servo hexapod walks with the alternating tripod gait.",
  },
  {
    id: "robot-jansen",
    title: "Robot: Theo Jansen walker",
    summary: "One motor and eight linkage legs: Theo Jansen's walking mechanism.",
  },
  {
    id: "drone-gimbal-rig",
    title: "Drone: single-axis test rig",
    summary: "Hold a bar level on two motors with a PID loop, the safe first step to flight.",
  },
  {
    id: "drone-quad-hover",
    title: "Drone: quadcopter hover",
    summary: "A 450 quad takes off, holds 1 m on its downward laser and lands.",
  },
  {
    id: "drone-quad-gates",
    title: "Drone: quadcopter through gates",
    summary: "The quad flies GPS waypoints through three gates and lands on the pad.",
  },
  {
    id: "drone-delivery",
    title: "Drone: parcel delivery",
    summary: "Fly to the target circle and open the hook to drop the parcel.",
  },
  {
    id: "drone-hexa-failure",
    title: "Drone: hexacopter motor failure",
    summary: "A hexacopter loses a motor at 8 s, notices it and lands upright on four.",
  },
  {
    id: "drone-blimp",
    title: "Drone: indoor blimp",
    summary:
      "A helium blimp holds 1.5 m on its laser and flies a square lap of the hall on its compass.",
  },
  {
    id: "drone-tricopter",
    title: "Drone: tricopter yaw",
    summary: "A Y3 tricopter hovers at 1 m and turns 90° by tilting its tail motor with a servo.",
  },
  {
    id: "drone-coaxial",
    title: "Drone: coaxial hover",
    summary:
      "Two props on one axis: hover without spinning, yaw on the speed difference, lean by tilting the lower rotor.",
  },
  {
    id: "aircraft-trainer",
    title: "Aircraft: trainer plane circuit",
    summary:
      "A 1 m trainer takes off from the runway, flies a left-hand circuit on GPS and lands in the zone.",
  },
  {
    id: "aircraft-flying-wing",
    title: "Aircraft: flying wing circuit",
    summary: "A hand-launched flying wing climbs to 10 m and circles left on elevon mixing.",
  },
  {
    id: "aircraft-helicopter",
    title: "Aircraft: 450 helicopter circuit",
    summary:
      "A collective-pitch helicopter spools up, hovers at 1 m holding its heading with the tail rotor, and lands.",
  },
  {
    id: "aircraft-vtol",
    title: "Aircraft: quad-plane VTOL circuit",
    summary:
      "A quad-plane takes off vertically to 8 m, then its pusher speeds it up until the wing carries it and the lift motors stop.",
  },
  {
    id: "robot-twin-boat",
    title: "Robot: twin-propeller boat",
    summary: "A catamaran with two thrusters crosses the pool straight to the finish buoy.",
  },
  {
    id: "robot-rudder-boat",
    title: "Robot: rudder-steered boat",
    summary: "One thruster and a rudder servo: the boat goes ahead and turns round a buoy.",
  },
  {
    id: "robot-gps-boat",
    title: "Robot: GPS autonomous boat",
    summary:
      "A catamaran visits three GPS buoys on a lake with a current, steering by its compass.",
  },
  {
    id: "robot-sailboat",
    title: "Robot: sailboat tacking upwind",
    summary: "An RG65-style sailboat steers by its wind vane and tacks to a buoy upwind.",
  },
  {
    id: "robot-rov",
    title: "Robot: underwater ROV depth hold",
    summary: "A 4-thruster ROV reads its MS5837 depth sensor and holds 1 m with a PI controller.",
  },
  {
    id: "robot-fish",
    title: "Robot: robot fish",
    summary: "A servo flaps a tail fin and the fish swims across the tank.",
  },
  {
    id: "robot-pan-tilt",
    title: "Robot: pan-tilt laser",
    summary: "Two servos aim a laser: draw a square with the dot on the wall.",
  },
  {
    id: "robot-arm-2dof",
    title: "Robot: 2-DOF arm",
    summary: "Touch three points with the arm's tip using inverse kinematics.",
  },
  {
    id: "robot-arm",
    title: "Robot: 5-servo arm with gripper",
    summary: "Pick a cube by friction and place it in a box, with inverse kinematics.",
  },
  {
    id: "robot-chess",
    title: "Robot: chess robot",
    summary: "The 5-servo arm plays e2-e4 on a fixed board, knowing where every piece stands.",
  },
  {
    id: "robot-scara",
    title: "Robot: SCARA arm",
    summary: "Two servos in the horizontal plane and a lead-screw Z move a part between trays.",
  },
  {
    id: "robot-plotter",
    title: "Robot: XY plotter",
    summary: "Two steppers and a pen lift draw a square and a star on paper.",
  },
  {
    id: "robot-cnc",
    title: "Robot: mini CNC",
    summary: "A G-code program engraves letters into a wooden workpiece.",
  },
  {
    id: "robot-printer",
    title: "Robot: 3D printer",
    summary: "Four steppers print a small square tube, layer by layer.",
  },
  {
    id: "robot-delta",
    title: "Robot: delta robot",
    summary: "Three arms and closed chains move the effector around a circle.",
  },
  {
    id: "robot-conveyor",
    title: "Robot: sorting conveyor",
    summary: "A colour sensor spots red blocks on the belt and a servo pushes them into a bin.",
  },
  {
    id: "robot-turret",
    title: "Robot: ball turret",
    summary: "Spin up the flywheels, aim and fire soft balls at a target 2 m away.",
  },
  // Advanced robots (T15.27–T15.29): titles must match advancedSamples.ts (examples.test.ts).
  {
    id: "robot-lidar-map",
    title: "Robot: lidar mapping and A* path planning (Mega)",
    summary:
      "A 2WD car with an RPLIDAR A1 maps a room in an occupancy grid, plans a path round a half wall with A* and drives it, correcting its heading against the map.",
  },
  {
    id: "robot-lane-camera",
    title: "Robot: camera lane keeping",
    summary:
      "A 2WD car with a small camera drives round a lane loop: the simulator sends each 32 × 24 picture over MQTT and the Uno steers toward the middle between the two white lines.",
  },
  {
    id: "robot-platoon",
    title: "Robot: three-car platoon over MQTT",
    summary:
      "Three 2WD cars run one sketch: the leader drives a speed plan and shares it over MQTT, the followers hold a 20 cm gap with their sonars.",
  },
  {
    id: "robot-crossroads",
    title: "Robot: two cars give way at a crossroads",
    summary:
      "Two 2WD cars meet at a crossroads they cannot see round: car 0 has priority and tells car 1 over MQTT when the box is clear; car 1 waits at its stop line.",
  },
  {
    id: "drone-swarm",
    title: "Drones: three-quadcopter swarm over MQTT",
    summary:
      "Three GPS quadcopters run one sketch: drone 0 flies two waypoints and shares its position, the others hold a triangle behind it.",
  },
  {
    id: "robot-behaviour-cloning",
    title: "Robot: behaviour cloning from camera pictures",
    summary:
      "The camera car drives the lane loop while the Behaviour cloning panel records its pictures and steering; train a small model in the page and let it drive the car over MQTT.",
  },
  // Competitions (T15.25): titles must match competitionSamples.ts.
  {
    id: "robot-sumo",
    title: "Robot: mini sumo",
    summary:
      "A 500 g sumo robot finds the built-in opponent with its sonar and pushes it out of the ring.",
  },
  {
    id: "robot-line-race",
    title: "Robot: line race",
    summary: "A fast 5-eye PD line follower laps the race loop against the clock.",
  },
  {
    id: "drone-gate-race",
    title: "Drone: gate race",
    summary: "The GPS quad flies through three gates and lands on the pad against the clock.",
  },
  // Special robots (T15.33): titles must match specialRobotSamples.ts (examples.test.ts).
  {
    id: "robot-wall-climber",
    title: "Robot: wall climber",
    summary: "A ducted fan sucks a 2WD robot onto a wall, and it drives 1 m up it.",
  },
  {
    id: "robot-cable-climber",
    title: "Robot: cable climber",
    summary: "Two motorised wheels squeeze a vertical cable and climb it to the stop at the top.",
  },
  {
    id: "robot-sphere",
    title: "Robot: sphere robot",
    summary: "A pendulum inside a ball swings forward, and the ball rolls to a target spot.",
  },
  {
    id: "robot-snake",
    title: "Robot: snake robot",
    summary: "Seven servos send a wave down an 8-segment snake, and it slithers 1 m forward.",
  },
  {
    id: "robot-exoskeleton",
    title: "Robot: exoskeleton arm assist",
    summary: "An EMG sensor on the biceps tells an elbow servo when to help lift a 2 kg load.",
  },
  {
    id: "robot-prosthetic-hand",
    title: "Robot: EMG prosthetic hand",
    summary: "A muscle signal closes five servo fingers on a ball, stopping at a gentle grip.",
  },
];

export async function loadRobotExample(id: string): Promise<RobotProject | undefined> {
  const { ROBOT_EXAMPLES } = await import("./samples");
  return ROBOT_EXAMPLES.find((e) => e.id === id)?.project;
}

/**
 * A new robot project: an Uno and an L298N on the canvas, an empty robot to build in the Robot
 * tab, and an empty floor. Loaded on demand like the examples.
 */
export async function newRobotProject(): Promise<RobotProject> {
  const { newRobot } = await import("./samples");
  return newRobot();
}
