import { MECH_PARTS } from "@iotsprout/robot";
import type { PixelIconName } from "@/components/pixel";
import {
  ROBOT_COURSES,
  ROBOT_GROUPS,
  ROBOT_TYPES,
  robotLevel,
  type RobotGroup,
  type RobotLevel,
  type RobotType,
} from "@iotsprout/robot/robot-types";

/*
 * What the /robotics pages show, from the robot type data in @iotsprout/robot (plan section
 * 3). Plain data, no three.js: these pages stay as light as the rest of the site.
 */

export const GROUP_ICONS: Record<RobotGroup, PixelIconName> = {
  W: "car",
  A: "route",
  L: "walker",
  R: "arm",
  D: "drone",
  S: "boat",
  X: "gear",
};

export const LEVELS: { level: RobotLevel; title: string; text: string }[] = [
  {
    level: "beginner",
    title: "Beginner",
    text: "Start with a car on wheels, a pan-tilt and a plotter. You learn motors, servos, steppers and your first sensors, and your robot drives itself along a line or around obstacles.",
  },
  {
    level: "intermediate",
    title: "Intermediate",
    text: "Add feedback control: balancing robots, arms with kinematics, mazes and odometry, special wheels, the first quadcopter and boats. PID loops and coordinate frames become everyday tools.",
  },
  {
    level: "advanced",
    title: "Advanced",
    text: "Legged walkers, aircraft and helicopters, underwater robots, lidar mapping and cameras, swarms and machine learning, and special robots like climbers, snakes and assistive devices.",
  },
];

export const BOARD_NAMES: Record<string, string> = {
  U: "Uno / Nano",
  M: "Mega",
  P: "Pico",
  E: "ESP32",
};

/** "U + PCA9685, M" → "Uno / Nano + PCA9685, Mega". */
export function boardText(boards: string | undefined): string {
  if (!boards) return "Any board that drives the vehicle";
  return boards.replace(/\b([UMPE])\b/g, (b) => BOARD_NAMES[b] ?? b);
}

export const robotHref = (r: Pick<RobotType, "slug">) => `/robotics/${r.slug}`;

/** The playground example a robot type opens: its own starter, or the 2WD avoider for W1 and A2. */
export const starterOf = (r: RobotType) =>
  r.example ?? (r.id === "W1" || r.id === "A2" ? "robot-avoider" : undefined);

/** Opens a playground example straight in the 3D sandbox. */
export const sandboxHref = (example: string) => `/playground?example=${example}&view=sandbox`;

export const robotsByGroup = (): { group: RobotGroup; robots: RobotType[] }[] =>
  (Object.keys(ROBOT_GROUPS) as RobotGroup[]).map((group) => ({
    group,
    robots: ROBOT_TYPES.filter((r) => r.group === group),
  }));

export const robotsByLevel = (level: RobotLevel) =>
  ROBOT_TYPES.filter((r) => robotLevel(r.wave) === level);

export const coursesOf = (r: RobotType) =>
  r.courses.map((slug) => ROBOT_COURSES.find((c) => c.slug === slug)!);

export const partName = (id: string) => MECH_PARTS[id]?.name ?? id;

/** Every /robotics path, for the sitemap and the link check. */
export const roboticsPaths = () => [
  "/robotics",
  "/robotics/catalog",
  "/robotics/competitions",
  "/robotics/simulator",
  ...ROBOT_TYPES.map(robotHref),
];

export { ROBOT_COURSES, ROBOT_GROUPS, ROBOT_TYPES, robotLevel };
