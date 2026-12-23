import type { Project } from "@iotsprout/circuit";
import {
  CLIMBER_BELLY,
  HAND,
  cableClimber,
  exoArm,
  prostheticHand,
  robotSpec,
  snakeRobot,
  sphereRobot,
  wallClimber,
  type RobotSpecInput,
} from "@iotsprout/robot";
import type { WorldSpecInput } from "@iotsprout/world/spec";
import { pcaCircuit } from "./leggedSamples";
import {
  CABLE_SKETCH,
  CLIMBER_SKETCH,
  EXO_SKETCH,
  HAND_SKETCH,
  SNAKE_SKETCH,
  SPHERE_SKETCH,
} from "./specialRobotSketches";
import type { RobotExample, RobotProject } from "./samples";

/*
 * Starter projects of the special robots (T15.33, plan X1–X6), opened from their /robotics
 * pages: the circuit on the canvas, the robot from packages/robot (specials.ts), a sandbox and a
 * sketch that does what the page promises. specialRobots.compile.test.ts and
 * e2e/robot-specials.spec.ts run them; the special-robots course is built from them.
 */

type Part = Project["parts"][number];
type Wire = Project["wires"][number];
const part = (id: string, type: string, x: number, y: number, props: Part["props"] = {}): Part => ({
  id,
  type,
  x,
  y,
  rotation: 0,
  props,
});
/** Wires from "part:pin part:pin [colour]" lines. */
const wires = (...lines: string[]): Wire[] =>
  lines.map((l, i) => {
    const [a = "", b = "", color = "green"] = l.split(" ");
    const ref = (s: string) => {
      const [p = "", pin = ""] = s.split(/:(.*)/s);
      return { part: p, pin };
    };
    return { id: `w${i + 1}`, from: ref(a), to: ref(b), color, points: [] };
  });

function project(
  parts: Part[],
  wireList: Wire[],
  code: string,
  robot: RobotSpecInput,
  world: WorldSpecInput,
): RobotProject {
  return {
    version: 1,
    board: "arduino-uno",
    parts: [part("uno", "arduino-uno", 0, 220), ...parts],
    wires: wireList,
    code,
    robot: robotSpec.parse(robot),
    world,
  };
}

const L298N_A = ["l298n1:ENA uno:6", "l298n1:IN1 uno:8 blue", "l298n1:IN2 uno:7 orange"];
const L298N_POWER = ["l298n1:12V uno:VIN red", "l298n1:GND uno:GND.2 black"];

// ---------------------------------------------------------------------------------------------
// Sandboxes

/** X1: a 3 m tall wall with 1 m marked; the robot starts on its tail at the foot of the wall. */
export function climbingWall(): WorldSpecInput {
  const face = 0.2;
  return {
    version: 1,
    name: "Climbing wall",
    floor: { kind: "flat", size: [4, 4], color: "#d6d3d1" },
    walls: [
      {
        from: [face + 0.02, -1],
        to: [face + 0.02, 1],
        height: 3,
        thickness: 0.04,
        color: "#e7e5e4",
      },
    ],
    // The 1 m mark: a thin strip on the wall's face.
    obstacles: [
      {
        shape: "box",
        size: [0.004, 0.01, 0.6],
        // Set into the wall so it stands out only 0.5 mm: the wheels roll over it.
        position: [face + 0.0015, 1.1, 0],
        color: "#dc2626",
      },
    ],
    // Standing on its tail with its underside on the wall: wheels on the face, seal 2 mm off it.
    spawn: { position: [face - CLIMBER_BELLY - 0.001, 0], heading: 0, pitch: 90 },
  };
}

/** X2: a floor under a 2 m cable with a stop at the top (the cable itself is the force model). */
export function cableRig(): WorldSpecInput {
  return {
    version: 1,
    name: "Cable rig",
    floor: { kind: "flat", size: [3, 3], color: "#d6d3d1" },
    obstacles: [
      // The cable: a thin dark rod, and the stop plate at the top that the limit switch touches.
      { shape: "cylinder", radius: 0.003, height: 2.2, position: [0, 1.1, 0], color: "#2d3436" },
      { shape: "box", size: [0.12, 0.01, 0.06], position: [0.04, 1.6, 0], color: "#b45309" },
    ],
    spawn: { position: [0, 0], heading: 0 },
  };
}

/** X3: an open floor with a target spot 1.8 m ahead. */
export function sphereFloor(): WorldSpecInput {
  return {
    version: 1,
    name: "Rolling floor",
    floor: { kind: "flat", size: [8, 8], color: "#e7e5e4" },
    goals: [{ id: "target", center: [1.8, 0], radius: 0.3 }],
    spawn: { position: [0, 0], heading: 0 },
  };
}

/** X4: a long floor with the finish line 1 m ahead of the snake's head. */
export function snakeFloor(): WorldSpecInput {
  return {
    version: 1,
    name: "Snake floor",
    floor: { kind: "flat", size: [6, 3], color: "#d9c9a3" },
    goals: [{ id: "finish", center: [1.5, 0], halfSize: [0.5, 1] }],
    spawn: { position: [0, 0], heading: 0 },
  };
}

/** X5: an empty floor for the exoskeleton's stand. */
export function exoBench(): WorldSpecInput {
  return { version: 1, name: "Rehab bench", floor: { kind: "flat", size: [2, 2] } };
}

/** X6: a 50 mm foam ball resting on the palm against its heel. */
export function handBench(): WorldSpecInput {
  return {
    version: 1,
    name: "Grip bench",
    floor: { kind: "flat", size: [2, 2] },
    movables: [
      {
        id: "ball",
        shape: "sphere",
        radius: HAND.ballR,
        position: [HAND.heelX + HAND.ballR + 0.001, HAND.palmY + HAND.ballR + 0.001, 0],
        mass: 0.05,
        color: "#e67e22",
        friction: 0.8,
      },
    ],
    goals: [
      // Where the held ball must be: above the palm.
      { id: "palm", center: [0.02, 0], halfSize: [0.04, 0.04] },
    ],
  };
}

// ---------------------------------------------------------------------------------------------
// Projects

export const climberProject = () =>
  project(
    [
      part("l298n1", "l298n", 260, 0, { enaJumper: false, enbJumper: false }),
      part("esc1", "esc", 520, 40, { kv: 4500, volts: 7.4 }),
      part("tof1", "vl53l0x", 520, 200),
    ],
    wires(
      ...L298N_A,
      "l298n1:ENB uno:5",
      "l298n1:IN3 uno:4 yellow",
      "l298n1:IN4 uno:2 white",
      ...L298N_POWER,
      "esc1:SIG uno:10 orange",
      "esc1:GND uno:GND.3 black",
      "esc1:VBAT uno:VIN red",
      "tof1:VCC uno:5V red",
      "tof1:GND uno:GND.1 black",
      "tof1:SDA uno:A4 blue",
      "tof1:SCL uno:A5 yellow",
    ),
    CLIMBER_SKETCH,
    wallClimber(),
    climbingWall(),
  );

export const cableProject = () =>
  project(
    [
      part("l298n1", "l298n", 260, 0, { enaJumper: false, enbJumper: true }),
      part("limit1", "limit-switch", 520, 60),
    ],
    wires(
      ...L298N_A,
      ...L298N_POWER,
      "limit1:VCC uno:5V red",
      "limit1:GND uno:GND.1 black",
      "limit1:SIG uno:2",
    ),
    CABLE_SKETCH,
    cableClimber(),
    cableRig(),
  );

export const sphereProject = () =>
  project(
    [part("l298n1", "l298n", 260, 0, { enaJumper: false, enbJumper: true })],
    wires(...L298N_A, ...L298N_POWER),
    SPHERE_SKETCH,
    sphereRobot(),
    sphereFloor(),
  );

export function snakeProject(): RobotProject {
  const c = pcaCircuit(7);
  return {
    version: 1,
    board: "arduino-uno",
    ...c,
    code: SNAKE_SKETCH,
    robot: robotSpec.parse(snakeRobot()),
    world: snakeFloor(),
  };
}

export const exoProject = () =>
  project(
    [part("servo1", "servo", 300, -80), part("emg1", "emg-sensor", 300, 120, { activation: 0 })],
    wires(
      "servo1:PWM uno:9",
      "servo1:V+ uno:VIN red",
      "servo1:GND uno:GND.1 black",
      "emg1:VCC uno:5V red",
      "emg1:GND uno:GND.2 black",
      "emg1:SIG uno:A0",
    ),
    EXO_SKETCH,
    exoArm(),
    exoBench(),
  );

export const handProject = () => {
  const pins = [3, 5, 6, 9, 10];
  const servos = pins.map((_, i) =>
    part(`servo${i + 1}`, "servo", 300 + (i % 3) * 190, Math.floor(i / 3) * 130 - 140),
  );
  return project(
    [
      ...servos,
      part("emg1", "emg-sensor", 300, 160, { activation: 0 }),
      part("fsr1", "fsr", 520, 160, { force: 0 }),
    ],
    wires(
      ...pins.flatMap((pin, i) => [
        `servo${i + 1}:PWM uno:${pin}`,
        `servo${i + 1}:V+ uno:VIN red`,
        `servo${i + 1}:GND uno:GND.${(i % 3) + 1} black`,
      ]),
      "emg1:VCC uno:5V red",
      "emg1:GND uno:GND.2 black",
      "emg1:SIG uno:A0",
      "fsr1:VCC uno:5V red",
      "fsr1:GND uno:GND.3 black",
      "fsr1:OUT uno:A1",
    ),
    HAND_SKETCH,
    prostheticHand(),
    handBench(),
  );
};

export const SPECIAL_ROBOT_EXAMPLES: RobotExample[] = [
  {
    id: "robot-wall-climber",
    title: "Robot: wall climber",
    summary: "A ducted fan sucks a 2WD robot onto a wall, and it drives 1 m up it.",
    project: climberProject(),
  },
  {
    id: "robot-cable-climber",
    title: "Robot: cable climber",
    summary: "Two motorised wheels squeeze a vertical cable and climb it to the stop at the top.",
    project: cableProject(),
  },
  {
    id: "robot-sphere",
    title: "Robot: sphere robot",
    summary: "A pendulum inside a ball swings forward, and the ball rolls to a target spot.",
    project: sphereProject(),
  },
  {
    id: "robot-snake",
    title: "Robot: snake robot",
    summary: "Seven servos send a wave down an 8-segment snake, and it slithers 1 m forward.",
    project: snakeProject(),
  },
  {
    id: "robot-exoskeleton",
    title: "Robot: exoskeleton arm assist",
    summary: "An EMG sensor on the biceps tells an elbow servo when to help lift a 2 kg load.",
    project: exoProject(),
  },
  {
    id: "robot-prosthetic-hand",
    title: "Robot: EMG prosthetic hand",
    summary: "A muscle signal closes five servo fingers on a ball, stopping at a gentle grip.",
    project: handProject(),
  },
];
