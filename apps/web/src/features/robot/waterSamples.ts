import type { Project } from "@iotsprout/circuit";
import {
  gpsBoat,
  robotFish,
  robotSpec,
  rov,
  rudderBoat,
  sailboat,
  twinBoat,
} from "@iotsprout/robot";
import { diveTank, fishTank, lake, pool, sailingLake } from "@iotsprout/world/spec";
import type { RobotExample, RobotProject } from "./samples";
import {
  FISH_SKETCH,
  GPS_BOAT_SKETCH,
  ROV_SKETCH,
  RUDDER_BOAT_SKETCH,
  SAILBOAT_SKETCH,
  TWIN_BOAT_SKETCH,
} from "./waterSketches";

/*
 * Starter projects of the boats and underwater robots (S1–S6), opened from their /robotics
 * pages: an Uno circuit, the robot from packages/robot, its water sandbox and a sketch that does
 * the job. The plan's Mega or Pico ROV (S5) runs on an Uno here: the grader and the sandbox run
 * AVR, and it needs only two ESC pins and I2C.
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

/** The L298N on the Uno, as in the 2WD samples: ENA 9, IN1 8, IN2 7, IN3 5, IN4 4, ENB 3. */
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
const i2cWires = (id: string) => [
  `${id}:VCC uno:5V red`,
  `${id}:GND uno:GND.1 black`,
  `${id}:SDA uno:A4 blue`,
  `${id}:SCL uno:A5 yellow`,
];
const servoWires = (id: string, pin: number) => [
  `${id}:PWM uno:${pin}`,
  `${id}:V+ uno:5V red`,
  `${id}:GND uno:GND.2 black`,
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

export const twinBoatProject = () =>
  project([L298N_PART], L298N_WIRES, TWIN_BOAT_SKETCH, twinBoat(), pool());

export const rudderBoatProject = () =>
  project(
    [L298N_PART, part("rudder", "servo", 440, 0)],
    [...L298N_WIRES, ...servoWires("rudder", 10)],
    RUDDER_BOAT_SKETCH,
    rudderBoat(),
    pool(),
  );

export const gpsBoatProject = () =>
  project(
    [L298N_PART, part("gps1", "gps-neo6m", 440, 0), part("compass1", "qmc5883l", 440, 140)],
    [
      ...L298N_WIRES,
      "gps1:VCC uno:5V red",
      "gps1:GND uno:GND.1 black",
      "gps1:TX uno:0 yellow",
      "gps1:RX uno:1 blue",
      ...i2cWires("compass1"),
    ],
    GPS_BOAT_SKETCH,
    gpsBoat(),
    lake(),
  );

export const sailboatProject = () =>
  project(
    [
      part("rudder", "servo", 240, 0),
      part("winch", "servo", 420, 0),
      part("wind1", "wind-sensor", 440, 160),
    ],
    [
      ...servoWires("rudder", 10),
      ...servoWires("winch", 11),
      "wind1:VANE uno:A0 blue",
      "wind1:SPEED uno:2 yellow",
      "wind1:GND uno:GND.1 black",
    ],
    SAILBOAT_SKETCH,
    sailboat(),
    sailingLake(),
  );

/** Four ESCs with T200-class motors: forward pair on D9/D10, vertical pair on D5/D6. */
const ESCS: [string, number][] = [
  ["escL", 9],
  ["escR", 10],
  ["escVL", 5],
  ["escVR", 6],
];

export const rovProject = () =>
  project(
    [
      ...ESCS.map(([id], i) =>
        part(id, "esc", 240 + (i % 2) * 170, Math.floor(i / 2) * 130, { kv: 1100, volts: 14.8 }),
      ),
      part("depth1", "ms5837", 600, 0),
    ],
    [
      ...ESCS.flatMap(([id, pin]) => [
        `${id}:SIG uno:${pin} orange`,
        `${id}:GND uno:GND.2 black`,
        `${id}:VBAT uno:VIN red`,
      ]),
      ...i2cWires("depth1"),
    ],
    ROV_SKETCH,
    rov(),
    diveTank(),
  );

export const fishProject = () =>
  project(
    [part("tail", "servo", 240, 0)],
    servoWires("tail", 9),
    FISH_SKETCH,
    robotFish(),
    fishTank(),
  );

export const WATER_EXAMPLES: RobotExample[] = [
  {
    id: "robot-twin-boat",
    title: "Robot: twin-propeller boat",
    summary: "A catamaran with two thrusters crosses the pool straight to the finish buoy.",
    project: twinBoatProject(),
  },
  {
    id: "robot-rudder-boat",
    title: "Robot: rudder-steered boat",
    summary: "One thruster and a rudder servo: the boat goes ahead and turns round a buoy.",
    project: rudderBoatProject(),
  },
  {
    id: "robot-gps-boat",
    title: "Robot: GPS autonomous boat",
    summary:
      "A catamaran visits three GPS buoys on a lake with a current, steering by its compass.",
    project: gpsBoatProject(),
  },
  {
    id: "robot-sailboat",
    title: "Robot: sailboat tacking upwind",
    summary: "An RG65-style sailboat steers by its wind vane and tacks to a buoy upwind.",
    project: sailboatProject(),
  },
  {
    id: "robot-rov",
    title: "Robot: underwater ROV depth hold",
    summary: "A 4-thruster ROV reads its MS5837 depth sensor and holds 1 m with a PI controller.",
    project: rovProject(),
  },
  {
    id: "robot-fish",
    title: "Robot: robot fish",
    summary: "A servo flaps a tail fin and the fish swims across the tank.",
    project: fishProject(),
  },
];
