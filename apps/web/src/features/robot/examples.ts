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
