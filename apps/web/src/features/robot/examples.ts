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
