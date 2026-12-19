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
