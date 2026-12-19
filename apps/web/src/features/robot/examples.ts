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
