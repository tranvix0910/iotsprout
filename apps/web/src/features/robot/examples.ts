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
