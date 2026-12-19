import type { Project } from "@iotsprout/circuit";
import {
  fourWheelCar,
  lineCar5,
  robotSpec,
  robotVacuum,
  scanCar,
  sonarCar,
  wallCar,
  warehouseAgv,
  type RobotSpecInput,
} from "@iotsprout/robot";
import type { WorldSpecInput } from "@iotsprout/world/spec";
import { corridor, lineHard, livingRoom, obstacleRoom, warehouse } from "@iotsprout/world/spec";
import type { RobotExample, RobotProject } from "./samples";
import {
  AGV_SKETCH,
  PID_LINE_SKETCH,
  SCAN_SKETCH,
  SKID_SKETCH,
  SQUARE_SKETCH,
  VACUUM_SKETCH,
  WALL_SKETCH,
} from "./wheeledSketches";

/*
 * Starter projects of the wheeled robots and self-driving behaviours (T15.13), opened from
 * their /robotics pages: an Uno and an L298N wired as in every car kit, the robot's sensors on
 * the canvas, the robot from packages/robot, a sandbox from packages/world and a sketch that
 * runs as is.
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

/** Wires from "part:pin part:pin [color]" lines. */
function wires(...specs: string[]): Project["wires"] {
  return specs.map((spec, i) => {
    const [from = "", to = "", color = "green"] = spec.split(" ");
    const ref = (s: string) => {
      const [p = "", pin = ""] = s.split(/:(.*)/s);
      return { part: p, pin };
    };
    return { id: `w${i + 1}`, from: ref(from), to: ref(to), color, points: [] };
  });
}

/** The Uno and the L298N, wired: ENA 9, IN1–IN4 8 7 5 4, ENB 3, the board on the driver's 5 V. */
export const MOTOR_WIRES = [
  "l298n1:ENA uno:9",
  "l298n1:IN1 uno:8 blue",
  "l298n1:IN2 uno:7 orange",
  "l298n1:IN3 uno:5 yellow",
  "l298n1:IN4 uno:4 white",
  "l298n1:ENB uno:3 purple",
  "l298n1:12V uno:VIN red",
  "l298n1:GND uno:GND.2 black",
];
const BASE_PARTS = [
  part("uno", "arduino-uno", 0, 200),
  part("l298n1", "l298n", 230, 0, { enaJumper: false, enbJumper: false }),
];

function project(
  code: string,
  robot: RobotSpecInput,
  world: WorldSpecInput,
  parts: Part[],
  extraWires: string[],
  motorWires = MOTOR_WIRES,
): RobotProject {
  return {
    version: 1,
    board: "arduino-uno",
    parts: [...BASE_PARTS, ...parts],
    wires: wires(...motorWires, ...extraWires),
    code,
    robot: robotSpec.parse(robot),
    world,
  };
}

const SONAR_WIRES = (id: string, trig: number, echo: number, gnd = "GND.1") => [
  `${id}:VCC uno:5V red`,
  `${id}:TRIG uno:${trig}`,
  `${id}:ECHO uno:${echo} blue`,
  `${id}:GND uno:${gnd} black`,
];

/** An empty 4 × 4 m floor with a 1 m square drawn on it, for the drive-a-square starter. */
export function squareFloor(): WorldSpecInput {
  const s: [number, number][] = [
    [0, 0],
    [1, 0],
    [1, -1],
    [0, -1],
  ];
  return {
    version: 1,
    name: "Practice floor with a 1 m square",
    floor: {
      kind: "flat",
      size: [4, 4],
      lines: [{ points: s, closed: true, color: "#9ca3af", width: 0.01 }],
    },
    spawn: { position: [0, 0], heading: 0 },
    goals: [{ id: "start", center: [0, 0], radius: 0.1 }],
  };
}

/** A clear 3 × 3 m floor for the 4WD spin test, with a target ring at the start. */
export function spinPad(): WorldSpecInput {
  return {
    version: 1,
    name: "Spin pad",
    floor: { kind: "flat", size: [3, 3], color: "#e5e7eb" },
    spawn: { position: [-0.5, 0], heading: 0 },
    goals: [{ id: "pad", center: [0, 0], radius: 0.25 }],
  };
}

export const WHEELED_EXAMPLES: RobotExample[] = [
  {
    id: "robot-square",
    title: "Robot: 2WD car drives a square",
    summary: "The classic first program: forward, turn 90°, four times, on a practice floor.",
    project: project(
      SQUARE_SKETCH,
      sonarCar(),
      squareFloor(),
      [part("sonar1", "hc-sr04", 440, 40, { distance: 100 })],
      SONAR_WIRES("sonar1", 11, 12),
    ),
  },
  {
    id: "robot-4wd",
    title: "Robot: 4WD skid-steer car",
    summary: "Four driven wheels: drive, then spin in place both ways and see the tyres skid.",
    project: project(SKID_SKETCH, fourWheelCar(), spinPad(), [], []),
  },
  {
    id: "robot-pid-line",
    title: "Robot: PID line follower (5 eyes)",
    summary: "A 5-channel sensor bar and a PD controller follow the hard track's hairpins.",
    project: project(
      PID_LINE_SKETCH,
      lineCar5(),
      lineHard(),
      [part("line1", "line-sensor-5", 440, 40)],
      [
        "line1:VCC uno:5V red",
        "line1:GND uno:GND.1 black",
        "line1:OUT1 uno:A0 yellow",
        "line1:OUT2 uno:A1 blue",
        "line1:OUT3 uno:A2 white",
        "line1:OUT4 uno:A3 orange",
        "line1:OUT5 uno:A4 green",
      ],
    ),
  },
  {
    id: "robot-scanner",
    title: "Robot: obstacle avoider with a scanning sonar",
    summary: "An HC-SR04 on a servo looks left and right and the car turns toward open space.",
    project: project(
      SCAN_SKETCH,
      scanCar(),
      obstacleRoom(),
      [part("sonar1", "hc-sr04", 440, 40, { distance: 100 }), part("servo1", "servo", 440, 170)],
      [
        ...SONAR_WIRES("sonar1", 11, 12),
        "servo1:PWM uno:10 orange",
        "servo1:V+ uno:5V red",
        "servo1:GND uno:GND.3 black",
      ],
      // Servo.h takes Timer1 (PWM on 9 and 10), so ENA moves to pin 6.
      MOTOR_WIRES.map((w) => (w === "l298n1:ENA uno:9" ? "l298n1:ENA uno:6" : w)),
    ),
  },
  {
    id: "robot-wall",
    title: "Robot: wall follower",
    summary: "A side sonar and a PD controller keep the wall on the right at 15 cm.",
    project: project(
      WALL_SKETCH,
      wallCar(),
      corridor(),
      [
        part("side1", "hc-sr04", 440, 40, { distance: 100 }),
        part("front1", "hc-sr04", 440, 170, { distance: 100 }),
      ],
      [...SONAR_WIRES("side1", 11, 12), ...SONAR_WIRES("front1", 10, 2, "GND.3")],
    ),
  },
  {
    id: "robot-vacuum",
    title: "Robot: robot vacuum",
    summary: "A round robot bumps around a living room and stops at the top of the stairs.",
    project: project(
      VACUUM_SKETCH,
      robotVacuum(),
      livingRoom(),
      [
        part("bump1", "limit-switch", 440, 40),
        part("cliffL", "ir-obstacle", 440, 140, { distance: 2, range: 10 }),
        part("cliffR", "ir-obstacle", 440, 240, { distance: 2, range: 10 }),
      ],
      [
        "bump1:VCC uno:5V red",
        "bump1:GND uno:GND.1 black",
        "bump1:SIG uno:2 yellow",
        "cliffL:VCC uno:5V red",
        "cliffL:GND uno:GND.1 black",
        "cliffL:OUT uno:A0 blue",
        "cliffR:VCC uno:5V red",
        "cliffR:GND uno:GND.3 black",
        "cliffR:OUT uno:A1 white",
      ],
    ),
  },
  {
    id: "robot-agv",
    title: "Robot: warehouse AGV",
    summary: "A 4WD AGV follows the aisle line and reads the RFID tag at every station.",
    project: project(
      AGV_SKETCH,
      warehouseAgv(),
      warehouse(),
      [part("qtr1", "qtr-8", 440, 20, { kind: "rc" }), part("rfid1", "mfrc522", 440, 120)],
      [
        "qtr1:VCC uno:5V red",
        "qtr1:GND uno:GND.1 black",
        "qtr1:1 uno:2",
        "qtr1:2 uno:A0",
        "qtr1:3 uno:A1",
        "qtr1:4 uno:A2",
        "qtr1:5 uno:A3",
        "qtr1:6 uno:6",
        "qtr1:7 uno:A4",
        "qtr1:8 uno:A5",
        "rfid1:SDA uno:10 orange",
        "rfid1:SCK uno:13 blue",
        "rfid1:MOSI uno:11",
        "rfid1:MISO uno:12 yellow",
        "rfid1:GND uno:GND.3 black",
        "rfid1:3.3V uno:3.3V red",
      ],
    ),
  },
];
