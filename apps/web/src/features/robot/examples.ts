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
];

export async function loadRobotExample(id: string): Promise<RobotProject | undefined> {
  const { ROBOT_EXAMPLES } = await import("./samples");
  return ROBOT_EXAMPLES.find((e) => e.id === id)?.project;
}
