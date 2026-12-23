import type { Project } from "@iotsprout/circuit";
import {
  blimp,
  coaxial,
  gimbalRig,
  hexa550,
  quad450,
  robotSpec,
  tricopter,
  type RobotSpecInput,
} from "@iotsprout/robot";
import { swarmField, type WorldSpecInput } from "@iotsprout/world/spec";
import {
  blimpSketch,
  coaxSketch,
  gimbalSketch,
  hexaSketch,
  quadSketch,
  triSketch,
} from "./droneSketches";
import type { RobotExample, RobotProject } from "./samples";

/*
 * Drone starter projects (T15.21), opened from their /robotics pages: a Nano with the ESCs, the
 * MPU6050 and the other sensors on the canvas, the airframe from packages/robot, a sandbox and a
 * sketch that flies. The motors in the RobotSpec link to the canvas ESCs by id ("esc1"…), and
 * the world's rotor model reads each ESC's throttle.
 *
 * The board is a Nano: an ATmega328P like the Uno, light enough to fly, and what the grader
 * runs. The same sketches build for a Mega (I2C on D20/D21) or a Pico (arduino-pico core).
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
const wire = (from: string, to: string, color: string) => {
  const ref = (s: string) => {
    const [p = "", pin = ""] = s.split(/:(.*)/s);
    return { part: p, pin };
  };
  return { id: "", from: ref(from), to: ref(to), color, points: [] };
};

/** An I2C module on the Nano (A4 SDA, A5 SCL), powered from 5 V. */
function i2c(id: string, type: string, x: number, y: number, props: Part["props"] = {}) {
  return {
    parts: [part(id, type, x, y, props)],
    wires: [
      wire(`${id}:VCC`, "nano:5V", "red"),
      wire(`${id}:GND`, "nano:GND.1", "black"),
      wire(`${id}:SDA`, "nano:A4", "blue"),
      wire(`${id}:SCL`, "nano:A5", "yellow"),
    ],
  };
}

interface Circuit {
  parts: Part[];
  wires: ReturnType<typeof wire>[];
}

/**
 * The flight-controller circuit: a Nano, `escs` ESCs on the given pins (ESC VBAT from the pack,
 * shown as the Nano's VIN), an MPU6050, and extra modules.
 */
function fcCircuit(pins: number[], extra: Circuit[] = []): Circuit {
  const c: Circuit = { parts: [part("nano", "arduino-nano", 0, 260)], wires: [] };
  pins.forEach((pin, i) => {
    const id = `esc${i + 1}`;
    c.parts.push(
      part(id, "esc", 330 + (i % 3) * 170, Math.floor(i / 3) * 130, { kv: 920, volts: 11.1 }),
    );
    c.wires.push(
      wire(`${id}:SIG`, `nano:${pin}`, "orange"),
      wire(`${id}:GND`, "nano:GND.2", "black"),
      wire(`${id}:VBAT`, "nano:VIN", "red"),
    );
  });
  for (const e of [i2c("imu1", "mpu6050", 0, 60), ...extra]) {
    c.parts.push(...e.parts);
    c.wires.push(...e.wires);
  }
  return c;
}

function project(
  c: Circuit,
  code: string,
  robot: RobotSpecInput,
  world: WorldSpecInput,
): RobotProject {
  return {
    version: 1,
    board: "arduino-nano",
    parts: c.parts,
    // Modules are built before the circuit they join, so number the wires here, in order.
    wires: c.wires.map((w, i) => ({ ...w, id: `w${i + 1}` })),
    code,
    robot: robotSpec.parse(robot),
    world,
  };
}

/** A flat field `size` m square with the drone at the centre. */
export function droneField(
  name: string,
  extra: Partial<WorldSpecInput> = {},
  size = 20,
): WorldSpecInput {
  return { version: 1, name, floor: { kind: "flat", size: [size, size] }, ...extra };
}

/** The gates course: three gates 1.2 m wide at 0.6–1.6 m, along a gentle S. */
export function gatesCourse(): WorldSpecInput {
  return droneField("Gates course", {
    gates: [
      { id: "g1", center: [2, 0], width: 1.2, height: 1, elevation: 0.6 },
      { id: "g2", center: [4.5, 1.5], width: 1.2, height: 1, elevation: 0.6 },
      { id: "g3", center: [7, 0], width: 1.2, height: 1, elevation: 0.6 },
    ],
    goals: [{ id: "pad", center: [9, 0], radius: 0.6 }],
  });
}

/** The delivery field: a target circle 4 m ahead, light wind. */
export function deliveryField(): WorldSpecInput {
  return droneField("Delivery field", {
    goals: [{ id: "target", center: [4, 0], radius: 0.5, color: "#e74c3c" }],
    wind: { velocity: [0.5, 0, 0.3], gust: 0.3 },
  });
}

const tof = () => i2c("tof1", "vl53l0x", 170, 60, { distance: 100 });
const baro = () => i2c("baro1", "bmp280", 170, -40);

/** The NEO-6M's TX on the Nano's RX (D0), as Serial reads it. */
function gpsModule(): Circuit {
  return {
    parts: [part("gps1", "gps-neo6m", 0, -60)],
    wires: [
      wire("gps1:VCC", "nano:5V", "red"),
      wire("gps1:GND", "nano:GND.1", "black"),
      wire("gps1:TX", "nano:0", "green"),
    ],
  };
}

/** The parcel release servo on D3. */
function hookServo(): Circuit {
  return {
    parts: [part("servo1", "servo", 520, 260)],
    wires: [
      wire("servo1:PWM", "nano:3", "orange"),
      wire("servo1:V+", "nano:5V", "red"),
      wire("servo1:GND", "nano:GND.2", "black"),
    ],
  };
}

export function gimbalProject(): RobotProject {
  return project(fcCircuit([9, 10]), gimbalSketch(), gimbalRig(), droneField("Test bench", {}, 4));
}

/** The hover starter; `baro` adds the BMP280 the altitude lesson uses. */
export function hoverProject(o: { baro?: boolean } = {}): RobotProject {
  return project(
    fcCircuit([9, 10, 11, 6], o.baro ? [tof(), baro()] : [tof()]),
    quadSketch({
      title: "Quadcopter: take off, hover at 1 m, land",
      plan: [
        [0, 1],
        [15, 0],
      ],
    }),
    quad450({ altitude: true }),
    droneField("Flying field"),
  );
}

export function gatesProject(): RobotProject {
  return project(
    fcCircuit([9, 10, 11, 6], [tof(), gpsModule()]),
    quadSketch({
      title: "Quadcopter: fly through three gates with GPS waypoints",
      plan: [[0, 1.1]],
      // A point before and after each gate, on the line through it, so the drone crosses each
      // gate straight on (gates face along x); then the pad, where it lands.
      waypoints: [
        [1.2, 0],
        [2.8, 0],
        [3.7, 1.5],
        [5.3, 1.5],
        [6.2, 0],
        [7.8, 0],
        [9, 0],
      ],
      land: true,
    }),
    quad450({ altitude: true, gps: true, gpsNoise: 0.04 }),
    gatesCourse(),
  );
}

/** D13: drone 0's take-off place and the other two's, [east, south] m (swarmField's fleet). */
export const SWARM_START: [number, number][] = [
  [0, 0],
  [0, 1.5],
  [0, -1.5],
];
/** D13: a triangle 1.5 m behind and 1.2 m either side of drone 0. */
export const SWARM_OFFSETS: [number, number][] = [
  [0, 0],
  [-1.5, 1.2],
  [-1.5, -1.2],
];

/** D13: three GPS quads, one sketch, a triangle over MQTT behind drone 0. */
export function swarmProject(
  o: { offsets?: [number, number][]; shareMs?: number; feedforward?: boolean } = {},
): RobotProject {
  return project(
    fcCircuit([9, 10, 11, 6], [tof(), gpsModule()]),
    quadSketch({
      title: "Drone swarm: three quadcopters fly a triangle",
      plan: [[0, 1.5]],
      waypoints: [
        [3, 0],
        [6, 0],
      ],
      swarm: {
        start: SWARM_START,
        offsets: o.offsets ?? SWARM_OFFSETS,
        shareMs: o.shareMs,
        feedforward: o.feedforward,
      },
    }),
    quad450({ altitude: true, gps: true, gpsNoise: 0.04, name: "Swarm quadcopter" }),
    swarmField(),
  );
}

export function deliveryProject(): RobotProject {
  return project(
    fcCircuit([9, 10, 11, 6], [tof(), gpsModule(), hookServo()]),
    quadSketch({
      title: "Delivery drone: fly to the target and drop the parcel",
      plan: [[0, 1.5]],
      waypoints: [[4, 0]],
      drop: true,
    }),
    quad450({ altitude: true, gps: true, parcel: true, gpsNoise: 0.04 }),
    deliveryField(),
  );
}

export function hexaProject(): RobotProject {
  return project(
    fcCircuit([3, 5, 6, 9, 10, 11], [tof()]),
    hexaSketch(),
    hexa550(),
    droneField("Flying field", { rotorFailures: [{ atMs: 8000, rotor: "esc1" }] }),
  );
}

/** A servo on the Nano (signal, 5 V, ground). */
function servoOn(id: string, pin: number, x: number, y: number): Circuit {
  return {
    parts: [part(id, "servo", x, y)],
    wires: [
      wire(`${id}:PWM`, `nano:${pin}`, "orange"),
      wire(`${id}:V+`, "nano:5V", "red"),
      wire(`${id}:GND`, "nano:GND.2", "black"),
    ],
  };
}

const compass = () => i2c("compass1", "qmc5883l", 170, -40);

/**
 * The blimp's hall, 30 m square: the lap's corners are marked on the floor about 9 m apart (a
 * leg of 10 s at 0.75 m/s plus the wide turn) as 2 m circles.
 */
export function blimpHall(): WorldSpecInput {
  return droneField(
    "Sports hall",
    {
      goals: [
        { id: "start", center: [0, 0], radius: 2, color: "#2e9e4f" },
        { id: "c1", center: [9, -0.5], radius: 2, color: "#f1c40f" },
        { id: "c2", center: [9, -8], radius: 2, color: "#f1c40f" },
        { id: "c3", center: [1, -8], radius: 2, color: "#f1c40f" },
      ],
    },
    30,
  );
}

export function blimpProject(): RobotProject {
  return project(
    fcCircuit([9, 10], [tof(), compass(), servoOn("servo1", 3, 520, 260)]),
    blimpSketch(),
    blimp(),
    blimpHall(),
  );
}

export function triProject(): RobotProject {
  return project(
    fcCircuit([9, 10, 11], [tof(), servoOn("servo1", 3, 520, 260)]),
    triSketch(),
    tricopter(),
    droneField("Flying field"),
  );
}

export function coaxProject(): RobotProject {
  return project(
    fcCircuit([9, 10], [tof(), servoOn("servo1", 5, 520, 260), servoOn("servo2", 6, 680, 260)]),
    coaxSketch(),
    coaxial(),
    droneField("Flying field"),
  );
}

export const DRONE_EXAMPLES: RobotExample[] = [
  {
    id: "drone-gimbal-rig",
    title: "Drone: single-axis test rig",
    summary: "Hold a bar level on two motors with a PID loop, the safe first step to flight.",
    project: gimbalProject(),
  },
  {
    id: "drone-quad-hover",
    title: "Drone: quadcopter hover",
    summary: "A 450 quad takes off, holds 1 m on its downward laser and lands.",
    project: hoverProject(),
  },
  {
    id: "drone-quad-gates",
    title: "Drone: quadcopter through gates",
    summary: "The quad flies GPS waypoints through three gates and lands on the pad.",
    project: gatesProject(),
  },
  {
    id: "drone-delivery",
    title: "Drone: parcel delivery",
    summary: "Fly to the target circle and open the hook to drop the parcel.",
    project: deliveryProject(),
  },
  {
    id: "drone-hexa-failure",
    title: "Drone: hexacopter motor failure",
    summary: "A hexacopter loses a motor at 8 s, notices it and lands upright on four.",
    project: hexaProject(),
  },
  {
    id: "drone-blimp",
    title: "Drone: indoor blimp",
    summary:
      "A helium blimp holds 1.5 m on its laser and flies a square lap of the hall on its compass.",
    project: blimpProject(),
  },
  {
    id: "drone-tricopter",
    title: "Drone: tricopter yaw",
    summary: "A Y3 tricopter hovers at 1 m and turns 90° by tilting its tail motor with a servo.",
    project: triProject(),
  },
  {
    id: "drone-coaxial",
    title: "Drone: coaxial hover",
    summary:
      "Two props on one axis: hover without spinning, yaw on the speed difference, lean by tilting the lower rotor.",
    project: coaxProject(),
  },
];
