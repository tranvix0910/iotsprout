import type { Project } from "@iotsprout/circuit";
import { lineCar5, robotSpec, sumoRobot } from "@iotsprout/robot";
import { lineRace, sumoRing } from "@iotsprout/world/spec";
import { gatesProject } from "./droneSamples";
import { raceSketch, sumoSketch } from "./competitionSketches";
import type { RobotExample, RobotProject } from "./samples";
import { MOTOR_WIRES } from "./wheeledSamples";

/*
 * Competition starters (T15.25), opened from the W14 page and the Competitions page: a sumo
 * robot against the built-in opponent, a 5-eye line racer on the race loop, and the GPS quad on
 * the drone gate race. Each one can be submitted to its leaderboard (features/competitions).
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

function wires(specs: string[]): Project["wires"] {
  return specs.map((spec, i) => {
    const [from = "", to = "", color = "green"] = spec.split(" ");
    const ref = (s: string) => {
      const [p = "", pin = ""] = s.split(/:(.*)/s);
      return { part: p, pin };
    };
    return { id: `w${i + 1}`, from: ref(from), to: ref(to), color, points: [] };
  });
}

const BASE = [
  part("uno", "arduino-uno", 0, 200),
  part("l298n1", "l298n", 230, 0, { enaJumper: false, enbJumper: false }),
];

/** W14: Uno, L298N, the HC-SR04 on 11/12 and the 3-eye edge bar on A0–A2. */
export function sumoProject(code = sumoSketch()): RobotProject {
  return {
    version: 1,
    board: "arduino-uno",
    parts: [
      ...BASE,
      part("sonar1", "hc-sr04", 440, 40, { distance: 100 }),
      part("edge1", "line-sensor", 440, 200),
    ],
    wires: wires([
      ...MOTOR_WIRES,
      "sonar1:VCC uno:5V red",
      "sonar1:TRIG uno:11",
      "sonar1:ECHO uno:12 blue",
      "sonar1:GND uno:GND.1 black",
      "edge1:VCC uno:5V red",
      "edge1:GND uno:GND.1 black",
      "edge1:OUT1 uno:A0 yellow",
      "edge1:OUT2 uno:A1 white",
      "edge1:OUT3 uno:A2 orange",
    ]),
    code,
    robot: robotSpec.parse(sumoRobot()),
    world: sumoRing(),
  };
}

/** The line racer: the W1 5-eye car on the race loop. */
export function raceProject(code = raceSketch()): RobotProject {
  return {
    version: 1,
    board: "arduino-uno",
    parts: [...BASE, part("line1", "line-sensor-5", 440, 40)],
    wires: wires([
      ...MOTOR_WIRES,
      "line1:VCC uno:5V red",
      "line1:GND uno:GND.1 black",
      "line1:OUT1 uno:A0 yellow",
      "line1:OUT2 uno:A1 blue",
      "line1:OUT3 uno:A2 white",
      "line1:OUT4 uno:A3 orange",
      "line1:OUT5 uno:A4 green",
    ]),
    code,
    robot: robotSpec.parse(lineCar5()),
    world: lineRace(),
  };
}

export const COMPETITION_EXAMPLES: RobotExample[] = [
  {
    id: "robot-sumo",
    title: "Robot: mini sumo",
    summary:
      "A 500 g sumo robot finds the built-in opponent with its sonar and pushes it out of the ring.",
    project: sumoProject(),
  },
  {
    id: "robot-line-race",
    title: "Robot: line race",
    summary: "A fast 5-eye PD line follower laps the race loop against the clock.",
    project: raceProject(),
  },
  {
    id: "drone-gate-race",
    title: "Drone: gate race",
    summary: "The GPS quad flies through three gates and lands on the pad against the clock.",
    project: gatesProject(),
  },
];
