import type { Project } from "@iotsprout/circuit";
import {
  followerCar,
  gpsRover,
  micromouse,
  odometryCar,
  robotSpec,
  rockerBogie,
} from "@iotsprout/robot";
import { followTrack, gpsPark, marsTerrain, maze, odometryFloor } from "@iotsprout/world/spec";
import {
  FOLLOWER_SKETCH,
  GPS_SKETCH,
  MICROMOUSE_SKETCH,
  ODOMETRY_SKETCH,
  ROVER_SKETCH,
} from "./navigationSketches";
import type { RobotExample, RobotProject } from "./samples";

/*
 * Starter projects of the navigation robots (A4–A7, W8), opened from their /robotics pages: the
 * circuit (an Uno, an L298N and the sensors), the robot from packages/robot, a sandbox and a
 * sketch that does the job. The plan's Mega rover (W8) runs on an Uno here: the grader and the
 * sandbox run AVR, and it needs only the Uno's pins.
 */

type Part = Project["parts"][number];
const part = (id: string, type: string, x: number, y: number, props: Part["props"] = {}): Part => ({
  id,
  type,
  x,
  y,
  rotation: 0,
  props,
});
const wires = (...specs: string[]): Project["wires"] =>
  specs.map((spec, i) => {
    const [from = "", to = "", color = "green"] = spec.split(" ");
    const ref = (s: string) => {
      const [p = "", pin = ""] = s.split(/:(.*)/s);
      return { part: p, pin };
    };
    return { id: `w${i + 1}`, from: ref(from), to: ref(to), color, points: [] };
  });

/** The L298N on the Uno, as in every 2WD sample: ENA 9, IN1 8, IN2 7, IN3 5, IN4 4, ENB 3. */
const L298N_PART = part("l298n1", "l298n", 230, 0, { enaJumper: false, enbJumper: false });
const L298N_WIRES = [
  "l298n1:ENA uno:9",
  "l298n1:IN1 uno:8 blue",
  "l298n1:IN2 uno:7 orange",
  "l298n1:IN3 uno:5 yellow",
  "l298n1:IN4 uno:4 white",
  "l298n1:ENB uno:3 purple",
  "l298n1:12V uno:VIN red",
  "l298n1:GND uno:GND.2 black",
];
const sonarWires = (id: string, trig: string, echo: string) => [
  `${id}:VCC uno:5V red`,
  `${id}:TRIG uno:${trig}`,
  `${id}:ECHO uno:${echo} blue`,
  `${id}:GND uno:GND.1 black`,
];
const ENCODER_PARTS = [
  part("encL", "wheel-encoder", 440, 260),
  part("encR", "wheel-encoder", 440, 330),
];
const ENCODER_WIRES = [
  "encL:VCC uno:5V red",
  "encL:GND uno:GND.1 black",
  "encL:A uno:2 yellow",
  "encL:B uno:6 white",
  "encR:VCC uno:5V red",
  "encR:GND uno:GND.1 black",
  "encR:A uno:10 yellow",
  "encR:B uno:13 white",
];
const COMPASS_WIRES = [
  "compass1:VCC uno:5V red",
  "compass1:GND uno:GND.1 black",
  "compass1:SDA uno:A4 blue",
  "compass1:SCL uno:A5 yellow",
];

function project(
  parts: Part[],
  wireSpecs: string[],
  code: string,
  robot: unknown,
  world: RobotProject["world"],
): RobotProject {
  return {
    version: 1,
    board: "arduino-uno",
    parts: [part("uno", "arduino-uno", 0, 200), ...parts],
    wires: wires(...wireSpecs),
    code,
    robot: robotSpec.parse(robot),
    world,
  };
}

/** The micromouse starter's maze: 16 × 16 Micromouse cells, seed 5, goal in the middle. */
export const MICROMOUSE_MAZE = { cells: 16, seed: 5, goal: "center" } as const;

export const micromouseProject = () =>
  project(
    [
      L298N_PART,
      part("sonarF", "hc-sr04", 440, 0),
      part("sonarL", "hc-sr04", 600, 0),
      part("sonarR", "hc-sr04", 760, 0),
      ...ENCODER_PARTS,
      part("imu1", "mpu6050", 600, 260),
    ],
    [
      ...L298N_WIRES,
      "imu1:VCC uno:5V red",
      "imu1:GND uno:GND.1 black",
      "imu1:SDA uno:A4 blue",
      "imu1:SCL uno:A5 yellow",
      ...sonarWires("sonarF", "11", "12"),
      ...sonarWires("sonarL", "A0", "A1"),
      ...sonarWires("sonarR", "A2", "A3"),
      ...ENCODER_WIRES,
    ],
    MICROMOUSE_SKETCH,
    micromouse(),
    maze(MICROMOUSE_MAZE),
  );

export const odometryProject = () =>
  project(
    [L298N_PART, ...ENCODER_PARTS],
    [...L298N_WIRES, ...ENCODER_WIRES],
    ODOMETRY_SKETCH,
    odometryCar(),
    odometryFloor(),
  );

export const followerProject = () =>
  project(
    [L298N_PART, part("sonarL", "hc-sr04", 440, 0), part("sonarR", "hc-sr04", 600, 0)],
    [...L298N_WIRES, ...sonarWires("sonarL", "11", "12"), ...sonarWires("sonarR", "A0", "A1")],
    FOLLOWER_SKETCH,
    followerCar(),
    followTrack(),
  );

export const gpsProject = () =>
  project(
    [L298N_PART, part("gps1", "gps-neo6m", 440, 0), part("compass1", "qmc5883l", 440, 140)],
    [
      ...L298N_WIRES,
      "gps1:VCC uno:5V red",
      "gps1:GND uno:GND.1 black",
      "gps1:TX uno:0 yellow",
      "gps1:RX uno:1 blue",
      ...COMPASS_WIRES,
    ],
    GPS_SKETCH,
    gpsRover(),
    gpsPark(),
  );

export const roverProject = () =>
  project(
    [
      L298N_PART,
      part("compass1", "qmc5883l", 440, 0),
      ...(["FL", "FR", "RL", "RR"] as const).map((c, i) =>
        part(`servo${c}`, "servo", 560 + (i % 2) * 190, 120 + Math.floor(i / 2) * 130),
      ),
    ],
    [
      ...L298N_WIRES,
      ...COMPASS_WIRES,
      ...(["FL", "FR", "RL", "RR"] as const).flatMap((c, i) => [
        `servo${c}:PWM uno:${10 + i}`,
        `servo${c}:V+ uno:5V red`,
        `servo${c}:GND uno:GND.2 black`,
      ]),
    ],
    ROVER_SKETCH,
    rockerBogie(),
    marsTerrain(),
  );

export const NAVIGATION_EXAMPLES: RobotExample[] = [
  {
    id: "robot-micromouse",
    title: "Robot: Micromouse (flood fill)",
    summary:
      "A Micromouse explores a seeded 16×16 maze with three sonars and two encoders and finds the middle by flood fill.",
    project: micromouseProject(),
  },
  {
    id: "robot-odometry",
    title: "Robot: odometry to a coordinate",
    summary:
      "A 2WD car works out its position from its wheel encoders and drives to (1 m, 0.5 m left).",
    project: odometryProject(),
  },
  {
    id: "robot-follower",
    title: "Robot: follow a walking target",
    summary: "Two sonars keep a 2WD car 40 cm behind a target walking across the floor.",
    project: followerProject(),
  },
  {
    id: "robot-gps",
    title: "Robot: GPS waypoints with a compass",
    summary: "An outdoor rover visits three GPS waypoints in a park, steering by its compass.",
    project: gpsProject(),
  },
  {
    id: "robot-rover",
    title: "Robot: rocker-bogie Mars rover",
    summary:
      "A six-wheel rocker-bogie rover crosses a Mars rock field with all six wheels on the ground.",
    project: roverProject(),
  },
];
