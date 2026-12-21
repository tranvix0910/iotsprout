import type { Project } from "@iotsprout/circuit";
import {
  hexapod,
  humanoidBiped,
  jansenWalker,
  ottoBiped,
  quadruped8,
  robotDog,
  robotSpec,
  type RobotSpecInput,
} from "@iotsprout/robot";
import type { WorldSpecInput } from "@iotsprout/world/spec";
import {
  HEXAPOD_SKETCH,
  HUMANOID_SKETCH,
  JANSEN_SKETCH,
  OTTO_SKETCH,
  QUADRUPED_SKETCH,
  ROBOT_DOG_SKETCH,
} from "./leggedSketches";
import type { RobotExample, RobotProject } from "./samples";

/*
 * Starter projects of the legged robots (T15.16), opened from their /robotics pages: the
 * circuit (an Uno, a PCA9685 with one servo per joint, or servos on pins, or an L298N), the
 * robot from packages/robot, a sandbox and a sketch that walks. The PCA9685 legs listen to the
 * board's channels directly ("pca1:0"…), so the servo parts on the canvas are what the learner
 * wires; their PWM pins go to the PCA9685's outputs.
 *
 * The canvas board is an Uno: the grader and the sandbox both run AVR, and the plan's Mega
 * robots (L4, L5) need only its pins here. On a real Mega, SDA and SCL are D20 and D21.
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
const wire = (i: number, from: string, to: string, color: string) => {
  const ref = (s: string) => {
    const [p = "", pin = ""] = s.split(/:(.*)/s);
    return { part: p, pin };
  };
  return { id: `w${i}`, from: ref(from), to: ref(to), color, points: [] };
};

/**
 * A flat floor `size` × `width` m, the robot 1.5 m from its back edge, and a goal zone `goal`
 * m ahead. Walls 5 cm inside the edges stop a robot that keeps walking (or drifts sideways, as
 * the Jansen walker does) before it falls off the floor.
 */
export function walkFloor(name: string, goal: number, size = 4, width = 3): WorldSpecInput {
  const x = -size / 2 + 1.5;
  const a = size / 2 - 0.05,
    b = width / 2 - 0.05;
  const wall = (from: [number, number], to: [number, number]) => ({
    from,
    to,
    height: 0.15,
    thickness: 0.02,
  });
  return {
    version: 1,
    name,
    floor: { kind: "flat", size: [size, width] },
    walls: [
      wall([-a, -b], [a, -b]),
      wall([a, -b], [a, b]),
      wall([a, b], [-a, b]),
      wall([-a, b], [-a, -b]),
    ],
    spawn: { position: [x, 0], heading: 0 },
    goals: [{ id: "finish", center: [x + goal, 0], radius: 0.15 }],
  };
}

/** A PCA9685 on the Uno's I2C pins, with `n` servos on its first outputs and V+ from VIN. */
export function pcaCircuit(n: number): Pick<Project, "parts" | "wires"> {
  const parts: Part[] = [part("uno", "arduino-uno", 0, 260), part("pca1", "pca9685", 300, 300)];
  const wires = [
    wire(1, "pca1:VCC", "uno:5V", "red"),
    wire(2, "pca1:GND", "uno:GND.1", "black"),
    wire(3, "pca1:SDA", "uno:A4", "blue"),
    wire(4, "pca1:SCL", "uno:A5", "yellow"),
    wire(5, "pca1:V+", "uno:VIN", "orange"),
  ];
  for (let i = 0; i < n; i++) {
    const id = `servo${i + 1}`;
    parts.push(part(id, "servo", 560 + (i % 4) * 190, (Math.floor(i / 4) - 1) * 130 + 40));
    wires.push(
      wire(6 + 3 * i, `${id}:PWM`, `pca1:PWM${i}`, "green"),
      wire(7 + 3 * i, `${id}:V+`, "uno:VIN", "red"),
      wire(8 + 3 * i, `${id}:GND`, "uno:GND.2", "black"),
    );
  }
  return { parts, wires };
}

function project(
  circuit: Pick<Project, "parts" | "wires">,
  code: string,
  robot: RobotSpecInput,
  world: WorldSpecInput,
): RobotProject {
  return {
    version: 1,
    board: "arduino-uno",
    ...circuit,
    code,
    robot: robotSpec.parse(robot),
    world,
  };
}

export function quadrupedProject(): RobotProject {
  return project(pcaCircuit(8), QUADRUPED_SKETCH, quadruped8(), walkFloor("Walking floor", 1));
}

export function robotDogProject(): RobotProject {
  const c = pcaCircuit(12);
  // The MPU6050 shares the I2C bus (0x68, the PCA9685 is 0x40).
  c.parts.push(part("imu1", "mpu6050", 300, 120));
  c.wires.push(
    wire(100, "imu1:VCC", "uno:5V", "red"),
    wire(101, "imu1:GND", "uno:GND.3", "black"),
    wire(102, "imu1:SDA", "uno:A4", "blue"),
    wire(103, "imu1:SCL", "uno:A5", "yellow"),
  );
  return project(c, ROBOT_DOG_SKETCH, robotDog(), walkFloor("Walking floor", 1));
}

export function hexapodProject(): RobotProject {
  return project(pcaCircuit(12), HEXAPOD_SKETCH, hexapod(), walkFloor("Walking floor", 1));
}

export function ottoProject(): RobotProject {
  const parts: Part[] = [part("uno", "arduino-uno", 0, 260)];
  const wires = [];
  // Left hip D2, right hip D3, left ankle D4, right ankle D5 (the robot's servo1–servo4).
  for (let i = 0; i < 4; i++) {
    const id = `servo${i + 1}`;
    parts.push(part(id, "servo", 330 + (i % 2) * 190, Math.floor(i / 2) * 130));
    wires.push(
      wire(1 + 3 * i, `${id}:PWM`, `uno:${i + 2}`, "green"),
      wire(2 + 3 * i, `${id}:V+`, "uno:5V", "red"),
      wire(3 + 3 * i, `${id}:GND`, "uno:GND.1", "black"),
    );
  }
  return project({ parts, wires }, OTTO_SKETCH, ottoBiped(), walkFloor("Walking floor", 0.15));
}

export function humanoidProject(): RobotProject {
  return project(
    pcaCircuit(10),
    HUMANOID_SKETCH,
    humanoidBiped(),
    walkFloor("Walking floor", 0.35),
  );
}

export function jansenProject(): RobotProject {
  return project(
    {
      parts: [
        part("uno", "arduino-uno", 0, 200),
        part("l298n1", "l298n", 230, 0, { enaJumper: false, enbJumper: true }),
      ],
      wires: [
        wire(1, "l298n1:ENA", "uno:9", "green"),
        wire(2, "l298n1:IN1", "uno:8", "blue"),
        wire(3, "l298n1:IN2", "uno:7", "orange"),
        wire(4, "l298n1:12V", "uno:VIN", "red"),
        wire(5, "l298n1:GND", "uno:GND.2", "black"),
      ],
    },
    JANSEN_SKETCH,
    jansenWalker(),
    walkFloor("Walking floor", 1, 6),
  );
}

export const LEGGED_EXAMPLES: RobotExample[] = [
  {
    id: "robot-otto",
    title: "Robot: Otto biped",
    summary: "A 4-servo biped walks forward with a gait table (open the Sandbox tab).",
    project: ottoProject(),
  },
  {
    id: "robot-humanoid",
    title: "Robot: 10-servo humanoid",
    summary:
      "A 10-servo biped on a PCA9685 stands on one foot, then steps, by moving its centre of mass.",
    project: humanoidProject(),
  },
  {
    id: "robot-quadruped",
    title: "Robot: 8-servo quadruped",
    summary: "A quadruped on a PCA9685 walks with the crawl gait and inverse kinematics.",
    project: quadrupedProject(),
  },
  {
    id: "robot-dog",
    title: "Robot: 12-servo robot dog",
    summary: "A 12-servo robot dog trots with 3-joint legs on a PCA9685.",
    project: robotDogProject(),
  },
  {
    id: "robot-hexapod",
    title: "Robot: hexapod",
    summary: "A 12-servo hexapod walks with the alternating tripod gait.",
    project: hexapodProject(),
  },
  {
    id: "robot-jansen",
    title: "Robot: Theo Jansen walker",
    summary: "One motor and eight linkage legs: Theo Jansen's walking mechanism.",
    project: jansenProject(),
  },
];
