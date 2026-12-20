import type { Project } from "@iotsprout/circuit";
import { robotSpec, sonarCar } from "@iotsprout/robot";
import { platoonRoad } from "@iotsprout/world/spec";
import { platoonSketch } from "./advancedSketches";
import { swarmProject } from "./droneSamples";
import type { RobotExample, RobotProject } from "./samples";

/*
 * Starter projects of the advanced robots (T15.27–T15.29), opened from their /robotics pages.
 * Several-robot sandboxes run the same circuit and sketch on every robot: one Uno each, its
 * robot number in EEPROM byte 0.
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
const SONAR_WIRES = [
  "sonar1:VCC uno:5V red",
  "sonar1:TRIG uno:11",
  "sonar1:ECHO uno:12 blue",
  "sonar1:GND uno:GND.1 black",
];

/** A13: three sonar cars on one road, one sketch, a convoy over MQTT. */
export function platoonProject(code = platoonSketch()): RobotProject {
  return {
    version: 1,
    board: "arduino-uno",
    parts: [
      part("uno", "arduino-uno", 0, 200),
      part("l298n1", "l298n", 230, 0, { enaJumper: false, enbJumper: false }),
      part("sonar1", "hc-sr04", 440, 40),
    ],
    wires: wires(...L298N_WIRES, ...SONAR_WIRES),
    code,
    robot: robotSpec.parse({ ...sonarCar(), name: "Platoon car" }),
    world: platoonRoad(),
  };
}

export const ADVANCED_EXAMPLES: RobotExample[] = [
  {
    id: "robot-platoon",
    title: "Robot: three-car platoon over MQTT",
    summary:
      "Three 2WD cars run one sketch: the leader drives a speed plan and shares it over MQTT, the followers hold a 20 cm gap with their sonars.",
    project: platoonProject(),
  },
  {
    id: "drone-swarm",
    title: "Drones: three-quadcopter swarm over MQTT",
    summary:
      "Three GPS quadcopters run one sketch: drone 0 flies two waypoints and shares its position, the others hold a triangle behind it.",
    project: swarmProject(),
  },
];
