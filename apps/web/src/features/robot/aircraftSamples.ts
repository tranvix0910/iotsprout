import type { Project } from "@iotsprout/circuit";
import { robotSpec, trainerPlane, type RobotSpecInput } from "@iotsprout/robot";
import { airfield } from "@iotsprout/world/spec";
import type { WorldSpecInput } from "@iotsprout/world/spec";
import { trainerSketch } from "./aircraftSketches";
import type { RobotExample, RobotProject } from "./samples";

/*
 * Aircraft starter projects (T15.22), opened from their /robotics pages: a Nano with the ESCs,
 * servos and sensors on the canvas, the airframe from packages/robot aircraft.ts, a sandbox
 * from packages/world sandboxes/airfield.ts and a sketch that flies (aircraftSketches.ts).
 * The airframe's servos and motors link to the canvas parts by id (servo1…, esc1…).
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

interface Circuit {
  parts: Part[];
  wires: ReturnType<typeof wire>[];
}

function add(c: Circuit, more: Circuit) {
  c.parts.push(...more.parts);
  c.wires.push(...more.wires);
}

/** An I2C module on the Nano (A4 SDA, A5 SCL), powered from 5 V. */
const i2c = (id: string, type: string, x: number, y: number): Circuit => ({
  parts: [part(id, type, x, y)],
  wires: [
    wire(`${id}:VCC`, "nano:5V", "red"),
    wire(`${id}:GND`, "nano:GND.1", "black"),
    wire(`${id}:SDA`, "nano:A4", "blue"),
    wire(`${id}:SCL`, "nano:A5", "yellow"),
  ],
});

const esc = (id: string, pin: number, x: number, y: number, kv = 920, volts = 11.1): Circuit => ({
  parts: [part(id, "esc", x, y, { kv, volts })],
  wires: [
    wire(`${id}:SIG`, `nano:${pin}`, "orange"),
    wire(`${id}:GND`, "nano:GND.2", "black"),
    wire(`${id}:VBAT`, "nano:VIN", "red"),
  ],
});

const servo = (id: string, pin: number, x: number, y: number): Circuit => ({
  parts: [part(id, "servo", x, y)],
  wires: [
    wire(`${id}:PWM`, `nano:${pin}`, "orange"),
    wire(`${id}:V+`, "nano:5V", "red"),
    wire(`${id}:GND`, "nano:GND.2", "black"),
  ],
});

/** The NEO-6M's TX on the Nano's RX (D0), as Serial reads it. */
const gps = (): Circuit => ({
  parts: [part("gps1", "gps-neo6m", 0, -60)],
  wires: [
    wire("gps1:VCC", "nano:5V", "red"),
    wire("gps1:GND", "nano:GND.1", "black"),
    wire("gps1:TX", "nano:0", "green"),
  ],
});

function circuit(...mods: Circuit[]): Circuit {
  const c: Circuit = { parts: [part("nano", "arduino-nano", 0, 260)], wires: [] };
  for (const m of mods) add(c, m);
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
    wires: c.wires.map((w, i) => ({ ...w, id: `w${i + 1}` })),
    code,
    robot: robotSpec.parse(robot),
    world,
  };
}

/** The plane avionics on the canvas: MPU6050, BMP280 and the GPS. */
const planeSensors = () => [i2c("imu1", "mpu6050", 0, 60), i2c("baro1", "bmp280", 170, 60), gps()];

/** D9: the trainer's circuit. ESC D9, ailerons D3, elevator D5, rudder D6. */
export const trainerCircuit = () =>
  circuit(
    esc("esc1", 9, 330, 0),
    servo("servo1", 3, 520, 260),
    servo("servo2", 5, 680, 260),
    servo("servo3", 6, 840, 260),
    ...planeSensors(),
  );

export function trainerProject(code = trainerSketch()): RobotProject {
  return project(trainerCircuit(), code, trainerPlane(), airfield());
}

export const AIRCRAFT_EXAMPLES: RobotExample[] = [
  {
    id: "aircraft-trainer",
    title: "Aircraft: trainer plane circuit",
    summary:
      "A 1 m trainer takes off from the runway, flies a left-hand circuit on GPS and lands in the zone.",
    project: trainerProject(),
  },
];
