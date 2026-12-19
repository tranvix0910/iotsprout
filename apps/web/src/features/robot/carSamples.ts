import type { Project } from "@iotsprout/circuit";
import {
  ackermannCar,
  carWithTrailer,
  raceCar,
  robotSpec,
  type CarOptions,
  type RobotSpecInput,
} from "@iotsprout/robot";
import { parkingLot, raceTrack, street } from "@iotsprout/world/spec";
import type { WorldSpecInput } from "@iotsprout/world/spec";
import {
  FIGURE_EIGHT_SKETCH,
  LANE_KEEPING_SKETCH,
  PARKING_SKETCH,
  RACE_SKETCH,
  TRAFFIC_LIGHT_SKETCH,
  TRAILER_SKETCH,
} from "./carSketches";
import type { RobotExample, RobotProject } from "./samples";

/*
 * Starter projects of the car-like robots (T15.14, T15.19), opened from their /robotics pages:
 * an Uno, the steering servo on D10, the rear motor on an L298N (or an ESC for the race car),
 * the sensors each behaviour needs, the robot from packages/robot, a sandbox and a sketch.
 * The same circuits and sketches are the reference solutions of the "Car-like steering"
 * course in content/courses/car-like-steering.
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
const wires = (...specs: string[]) =>
  specs.map((spec, i) => {
    const [from = "", to = "", color = "green"] = spec.split(" ");
    const ref = (s: string) => {
      const [p = "", pin = ""] = s.split(/:(.*)/s);
      return { part: p, pin };
    };
    return { id: `w${i + 1}`, from: ref(from), to: ref(to), color, points: [] };
  });

/** The W3 car's base circuit: the Uno, the steering servo and the L298N on the rear motor. */
export const carParts = (): Part[] => [
  part("uno", "arduino-uno", 0, 200),
  part("l298n1", "l298n", 230, 0, { enaJumper: false }),
  part("servo1", "servo", 460, 230),
];
export const carWires = [
  "l298n1:ENA uno:6",
  "l298n1:IN1 uno:8 blue",
  "l298n1:IN2 uno:7 orange",
  "l298n1:12V uno:VIN red",
  "l298n1:GND uno:GND.2 black",
  "servo1:PWM uno:10 orange",
  "servo1:V+ uno:5V red",
  "servo1:GND uno:GND.3 black",
];

/** QTR-8RC sensors 1–8 on D2–D5 and A0–A3, LEDON on 5 V. */
export const qtrWires = [
  "qtr1:VCC uno:5V red",
  "qtr1:GND uno:GND.1 black",
  "qtr1:LEDON uno:5V red",
  ...[2, 3, 4, 5, "A0", "A1", "A2", "A3"].map((pin, i) => `qtr1:${i + 1} uno:${pin} yellow`),
];

const tcsWires = [
  "rgb1:VCC uno:5V red",
  "rgb1:GND uno:GND.1 black",
  "rgb1:SCL uno:A5 blue",
  "rgb1:SDA uno:A4 white",
];

const sonarWires = (id: string, trig: number, echo: number) => [
  `${id}:VCC uno:5V red`,
  `${id}:GND uno:GND.1 black`,
  `${id}:TRIG uno:${trig}`,
  `${id}:ECHO uno:${echo} blue`,
];

/** The W3 car with a QTR-8RC under its front bumper, for the lane loop. */
export const QTR_MOUNT = {
  part: "qtr1",
  kind: "line" as const,
  position: [0.12, -0.01, 0] as [number, number, number],
  pitch: -90,
  eyes: 8,
  noise: 1,
};
const qtrPart = {
  id: "eyes",
  part: "sensor-qtr8",
  at: [0.125, -0.006, 0] as [number, number, number],
};

/** A TCS34725 on two standoffs at the car's right edge, looking right at the roadside lights. */
export const TCS_MOUNT = {
  part: "rgb1",
  kind: "color" as const,
  // 37 mm chassis height + 83 mm = 12 cm, the lamps' height.
  position: [0.1, 0.083, 0.08] as [number, number, number],
  yaw: -90,
  noise: 1,
};
const tcsPart = {
  id: "colour",
  part: "sensor-color",
  at: [0.1, 0.083, 0.08] as [number, number, number],
  rot: [0, -90, 0] as [number, number, number],
};
// The colour sensor sits on a post so it sees the lamps at their height.
const tcsPost = {
  id: "post",
  part: "mount-standoff",
  at: [0.1, 0.062, 0.08] as [number, number, number],
};
const tcsPost2 = {
  id: "post2",
  part: "mount-standoff",
  at: [0.1, 0.042, 0.08] as [number, number, number],
};

/** Side and rear HC-SR04s for parking. */
export const PARKING_SENSORS = [
  {
    part: "sonarSide",
    kind: "sonar" as const,
    position: [0.0, 0.03, 0.06] as [number, number, number],
    yaw: -90,
    noise: 1,
  },
  {
    part: "sonarRear",
    kind: "sonar" as const,
    position: [-0.135, 0.03, 0] as [number, number, number],
    yaw: 180,
    noise: 1,
  },
];
const parkingParts = [
  {
    id: "sideMount",
    part: "sensor-hcsr04",
    at: [0.0, 0.03, 0.06] as [number, number, number],
    rot: [0, -90, 0] as [number, number, number],
  },
  {
    id: "rearMount",
    part: "sensor-hcsr04",
    at: [-0.128, 0.03, 0] as [number, number, number],
    rot: [0, 180, 0] as [number, number, number],
  },
];

const robot = (r: RobotSpecInput, name: string) => robotSpec.parse({ ...r, name });

function example(
  id: string,
  title: string,
  summary: string,
  project: Omit<RobotProject, "version" | "board">,
): RobotExample {
  return { id, title, summary, project: { version: 1, board: "arduino-uno", ...project } };
}

/**
 * An open floor for the figure eight. A loop at 25° steering has a radius of
 * 0.18 / tan 25° = 0.39 m (0.42 m measured: the tyres creep) about a centre beside the start:
 * the left loop's centre is at z −0.42 (left of a car facing +x), the right loop's at z +0.42.
 * Each zone sits on the far side of its loop, so only a car that drives that loop reaches it.
 */
const openFloor = (): WorldSpecInput => ({
  version: 1,
  name: "Car park, empty",
  floor: { kind: "flat", size: [4, 4], color: "#3a3d42", friction: 0.9 },
  goals: [
    { id: "left-loop", center: [-0.1, -0.83], radius: 0.15 },
    { id: "right-loop", center: [-0.05, 0.82], radius: 0.15 },
  ],
  spawn: { position: [0, 0], heading: 0 },
});

export function laneCar(o: CarOptions = {}) {
  return ackermannCar({ extraParts: [qtrPart], sensors: [QTR_MOUNT], ...o });
}

export function trafficCar() {
  return ackermannCar({
    extraParts: [qtrPart, tcsPost2, tcsPost, tcsPart],
    sensors: [QTR_MOUNT, TCS_MOUNT],
  });
}

export function parkingCar() {
  return ackermannCar({ extraParts: parkingParts, sensors: PARKING_SENSORS });
}

export const CAR_EXAMPLES: RobotExample[] = [
  example(
    "robot-ackermann",
    "Robot: Ackermann car",
    "A car with servo steering and a rear motor drives a figure eight (open the Sandbox tab).",
    {
      parts: carParts(),
      wires: wires(...carWires),
      code: FIGURE_EIGHT_SKETCH,
      robot: robot(ackermannCar(), "Ackermann car"),
      world: openFloor(),
    },
  ),
  example(
    "robot-lane-keeping",
    "Robot: lane keeping car",
    "The Ackermann car follows the white lane line around a street block with a QTR-8RC.",
    {
      parts: [...carParts(), part("qtr1", "qtr-8", 460, 40, { kind: "rc" })],
      wires: wires(...carWires, ...qtrWires),
      code: LANE_KEEPING_SKETCH,
      robot: robot(laneCar(), "Lane keeping car"),
      world: street(),
    },
  ),
  example(
    "robot-traffic-lights",
    "Robot: traffic lights",
    "The lane keeping car stops at red lights and goes on green with a TCS34725 colour sensor.",
    {
      parts: [
        ...carParts(),
        part("qtr1", "qtr-8", 460, 40, { kind: "rc" }),
        part("rgb1", "tcs34725", 680, 60),
      ],
      wires: wires(...carWires, ...qtrWires, ...tcsWires),
      code: TRAFFIC_LIGHT_SKETCH,
      robot: robot(trafficCar(), "Traffic light car"),
      world: street(),
    },
  ),
  example(
    "robot-parking",
    "Robot: parallel parking",
    "The car measures the gap between parked cars with a side sonar and reverses into it.",
    {
      parts: [
        ...carParts(),
        part("sonarSide", "hc-sr04", 680, 40, { distance: 100 }),
        part("sonarRear", "hc-sr04", 680, 200, { distance: 100 }),
      ],
      wires: wires(
        ...carWires,
        ...sonarWires("sonarSide", 11, 12),
        ...sonarWires("sonarRear", 4, 5),
      ),
      code: PARKING_SKETCH,
      robot: robot(parkingCar(), "Parking car"),
      world: parkingLot(),
    },
  ),
  example(
    "robot-race-car",
    "Robot: 1/10 race car",
    "A 1/10 race car with an ESC and slipping tyres laps a track (open the Sandbox tab).",
    {
      parts: [
        part("uno", "arduino-uno", 0, 200),
        part("esc1", "esc", 260, 40, { kv: 3000, volts: 7.4 }),
        part("servo1", "servo", 460, 230),
      ],
      wires: wires(
        "esc1:SIG uno:9 orange",
        "esc1:GND uno:GND.2 black",
        "esc1:VBAT uno:VIN red",
        "servo1:PWM uno:10 orange",
        "servo1:V+ uno:5V red",
        "servo1:GND uno:GND.3 black",
      ),
      code: RACE_SKETCH,
      robot: robot(raceCar(), "1/10 race car"),
      world: raceTrack(),
    },
  ),
  example(
    "robot-trailer",
    "Robot: car with trailer",
    "The Ackermann car tows a trailer and reverses: see how the trailer swings away.",
    {
      parts: carParts(),
      wires: wires(...carWires),
      code: TRAILER_SKETCH,
      robot: robot(carWithTrailer(), "Car with trailer"),
      world: openFloor(),
    },
  ),
];
