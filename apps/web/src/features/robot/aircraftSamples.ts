import type { Project } from "@iotsprout/circuit";
import {
  flyingWing,
  helicopter450,
  quadPlane,
  robotSpec,
  trainerPlane,
  type RobotSpecInput,
} from "@iotsprout/robot";
import { airfield, helipad, launchField } from "@iotsprout/world/spec";
import type { WorldSpecInput } from "@iotsprout/world/spec";
import { heliSketch, trainerSketch, vtolSketch, wingSketch } from "./aircraftSketches";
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
const i2c = (
  id: string,
  type: string,
  x: number,
  y: number,
  props: Part["props"] = {},
): Circuit => ({
  parts: [part(id, type, x, y, props)],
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

/** D10: the flying wing's circuit. Pusher ESC D9, left elevon D3, right elevon D5. */
export const wingCircuit = () =>
  circuit(
    esc("esc1", 9, 330, 0),
    servo("servo1", 3, 520, 260),
    servo("servo2", 5, 680, 260),
    ...planeSensors(),
  );

/**
 * The launch field with the throw held back 5 s: the sketch calibrates its gyro and barometer
 * while the wing is still in the launcher's hand.
 */
export function wingLaunch(): WorldSpecInput {
  const w = launchField();
  return { ...w, spawn: { ...w.spawn!, launchMs: 5000 } };
}

export function wingProject(code = wingSketch()): RobotProject {
  return project(wingCircuit(), code, flyingWing(), wingLaunch());
}

/** D8: the heli's circuit. ESC D9, swashplate D3/D5/D6, tail D10, MPU6050 and VL53L0X. */
export const heliCircuit = () =>
  circuit(
    esc("esc1", 9, 330, 0, 3500),
    servo("servo1", 3, 520, 260),
    servo("servo2", 5, 680, 260),
    servo("servo3", 6, 840, 260),
    servo("servo4", 10, 1000, 260),
    i2c("imu1", "mpu6050", 0, 60),
    i2c("tof1", "vl53l0x", 170, 60, { distance: 100 }),
  );

export function heliProject(code = heliSketch()): RobotProject {
  return project(heliCircuit(), code, helicopter450(), helipad());
}

/** D11: the quad-plane's circuit. Lift ESCs D9, D10, D11, D6, pusher D5, ailerons D3, elevator D4. */
export const vtolCircuit = () =>
  circuit(
    esc("esc1", 9, 330, 0, 920, 14.8),
    esc("esc2", 10, 500, 0, 920, 14.8),
    esc("esc3", 11, 670, 0, 920, 14.8),
    esc("esc4", 6, 330, 130, 920, 14.8),
    esc("esc5", 5, 500, 130, 920, 14.8),
    servo("servo1", 3, 520, 260),
    servo("servo2", 4, 680, 260),
    ...planeSensors(),
  );

export function vtolProject(code = vtolSketch()): RobotProject {
  return project(vtolCircuit(), code, quadPlane(), airfield());
}

export const AIRCRAFT_EXAMPLES: RobotExample[] = [
  {
    id: "aircraft-trainer",
    title: "Aircraft: trainer plane circuit",
    summary:
      "A 1 m trainer takes off from the runway, flies a left-hand circuit on GPS and lands in the zone.",
    project: trainerProject(),
  },
  {
    id: "aircraft-flying-wing",
    title: "Aircraft: flying wing circuit",
    summary: "A hand-launched flying wing climbs to 10 m and circles left on elevon mixing.",
    project: wingProject(),
  },
  {
    id: "aircraft-helicopter",
    title: "Aircraft: 450 helicopter circuit",
    summary:
      "A collective-pitch helicopter spools up, hovers at 1 m holding its heading with the tail rotor, and lands.",
    project: heliProject(),
  },
  {
    id: "aircraft-vtol",
    title: "Aircraft: quad-plane VTOL circuit",
    summary:
      "A quad-plane takes off vertically to 8 m, then its pusher speeds it up until the wing carries it and the lift motors stop.",
    project: vtolProject(),
  },
];
