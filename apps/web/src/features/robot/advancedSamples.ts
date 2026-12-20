import type { Project } from "@iotsprout/circuit";
import { cameraCar, crossroadsCar, lidarCar, robotSpec, sonarCar } from "@iotsprout/robot";
import { crossroads, laneLoop, lidarRoom, platoonRoad } from "@iotsprout/world/spec";
import {
  cloneSketch,
  intersectionSketch,
  laneSketch,
  lidarSketch,
  platoonSketch,
} from "./advancedSketches";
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

/** A13: two plain 2WD cars at a crossroads, one sketch, give way over MQTT. */
export function intersectionProject(code = intersectionSketch()): RobotProject {
  return {
    version: 1,
    board: "arduino-uno",
    parts: [
      part("uno", "arduino-uno", 0, 200),
      part("l298n1", "l298n", 230, 0, { enaJumper: false, enbJumper: false }),
    ],
    wires: wires(...L298N_WIRES),
    code,
    robot: robotSpec.parse(crossroadsCar()),
    world: crossroads(),
  };
}

/**
 * A8: the lidar car on a Mega (the map, the A* cost table and the scan take about 7 KB of
 * RAM, more than an Uno's 2 KB): the RPLIDAR on Serial1, encoders on D2/D6 and D3/D7, and the
 * L298N on ENA 9, IN1 8, IN2 13, IN3 5, IN4 4, ENB 10.
 */
export function lidarProject(code = lidarSketch()): RobotProject {
  const mega = (pin: string) => `mega:${pin}`;
  return {
    version: 1,
    board: "arduino-mega",
    parts: [
      part("mega", "arduino-mega", 0, 260),
      part("l298n1", "l298n", 330, 0, { enaJumper: false, enbJumper: false }),
      part("lidar1", "rplidar-a1", 560, 40),
      part("encL", "wheel-encoder", 560, 260),
      part("encR", "wheel-encoder", 560, 330),
    ],
    wires: wires(
      `l298n1:ENA ${mega("9")}`,
      `l298n1:IN1 ${mega("8")} blue`,
      `l298n1:IN2 ${mega("13")} orange`,
      `l298n1:IN3 ${mega("5")} yellow`,
      `l298n1:IN4 ${mega("4")} white`,
      `l298n1:ENB ${mega("10")} purple`,
      `l298n1:12V ${mega("VIN")} red`,
      `l298n1:GND ${mega("GND.2")} black`,
      `lidar1:VCC ${mega("5V")} red`,
      `lidar1:GND ${mega("GND.3")} black`,
      `lidar1:TX ${mega("19")} yellow`,
      `lidar1:RX ${mega("18")} blue`,
      `encL:VCC ${mega("5V.1")} red`,
      `encL:GND ${mega("GND.1")} black`,
      `encL:A ${mega("2")} yellow`,
      `encL:B ${mega("6")} white`,
      `encR:VCC ${mega("5V.2")} red`,
      `encR:GND ${mega("GND.4")} black`,
      `encR:A ${mega("3")} yellow`,
      `encR:B ${mega("7")} white`,
    ),
    code,
    robot: robotSpec.parse(lidarCar()),
    world: lidarRoom(),
  };
}

/**
 * A9: the camera car on an Uno. The camera is not on the circuit (an Uno has no camera bus):
 * its pictures arrive over MQTT, so the circuit is the 2WD car's L298N alone.
 */
export function laneProject(code = laneSketch()): RobotProject {
  return {
    version: 1,
    board: "arduino-uno",
    parts: [
      part("uno", "arduino-uno", 0, 200),
      part("l298n1", "l298n", 230, 0, { enaJumper: false, enbJumper: false }),
    ],
    wires: wires(...L298N_WIRES),
    code,
    robot: robotSpec.parse(cameraCar()),
    world: laneLoop(),
  };
}

export const ADVANCED_EXAMPLES: RobotExample[] = [
  {
    id: "robot-lidar-map",
    title: "Robot: lidar mapping and A* path planning (Mega)",
    summary:
      "A 2WD car with an RPLIDAR A1 maps a room in an occupancy grid, plans a path round a half wall with A* and drives it, correcting its heading against the map.",
    project: lidarProject(),
  },
  {
    id: "robot-lane-camera",
    title: "Robot: camera lane keeping",
    summary:
      "A 2WD car with a small camera drives round a lane loop: the simulator sends each 32 × 24 picture over MQTT and the Uno steers toward the middle between the two white lines.",
    project: laneProject(),
  },
  {
    id: "robot-platoon",
    title: "Robot: three-car platoon over MQTT",
    summary:
      "Three 2WD cars run one sketch: the leader drives a speed plan and shares it over MQTT, the followers hold a 20 cm gap with their sonars.",
    project: platoonProject(),
  },
  {
    id: "robot-crossroads",
    title: "Robot: two cars give way at a crossroads",
    summary:
      "Two 2WD cars meet at a crossroads they cannot see round: car 0 has priority and tells car 1 over MQTT when the box is clear; car 1 waits at its stop line.",
    project: intersectionProject(),
  },
  {
    id: "drone-swarm",
    title: "Drones: three-quadcopter swarm over MQTT",
    summary:
      "Three GPS quadcopters run one sketch: drone 0 flies two waypoints and shares its position, the others hold a triangle behind it.",
    project: swarmProject(),
  },
  {
    id: "robot-behaviour-cloning",
    title: "Robot: behaviour cloning from camera pictures",
    summary:
      "The camera car drives the lane loop while the Behaviour cloning panel records its pictures and steering; train a small model in the page and let it drive the car over MQTT.",
    project: laneProject(cloneSketch()),
  },
];
