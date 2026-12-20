import { ROBOT_SPEC_VERSION, type RobotSpecInput } from "./spec";

/*
 * Boats and underwater robots (plan S1–S6), built from catalog parts. Frames as in spec.ts:
 * +x forward (the bow), +y up, +z to the right (starboard). Each robot links its actuators to
 * circuit parts by id, as the starter projects in apps/web wire them:
 *
 * - DC thrusters on an L298N (`l298n1`): left on channel A, right on channel B;
 * - servos by part id (`rudder`, `winch`, `tail`);
 * - brushless thrusters through ESCs (`escL`, `escR`, `escVL`, `escVR`);
 * - sensors by part id (`gps1`, `compass1`, `wind1`, `depth1`).
 *
 * The world floats them with its buoyancy model (packages/world forces/buoyancy.ts), so the
 * waterline, heel and trim come out of the parts' volumes and masses.
 */

type Part = NonNullable<RobotSpecInput["bodies"][number]["parts"]>[number];

/** The electronics every surface boat carries on deck: an Uno, an L298N and a 2S pack. */
function deck(y: number): Part[] {
  return [
    { id: "uno", part: "board-uno", at: [0.04, y, 0] },
    { id: "driver", part: "driver-l298n", at: [-0.05, y, 0] },
    { id: "pack", part: "battery-18650-2s", at: [-0.12, y + 0.01, 0] },
  ];
}

/** A mini thruster under a hull at (x, y, z), linked to L298N channel `channel`. */
const thruster = (
  id: string,
  at: [number, number, number],
  motor: string,
  channel: string,
): Part => ({
  id,
  part: "thruster-mini",
  at,
  link: { motor, driver: "l298n1", channel },
});

/**
 * S1, a twin-propeller catamaran: two 600 mm pontoons, a mini thruster under each one at the
 * stern, steered by running them at different speeds like a 2WD car (left on L298N channel A,
 * right on B).
 */
export function twinBoat(): RobotSpecInput {
  return {
    version: ROBOT_SPEC_VERSION,
    name: "Twin-propeller boat",
    bodies: [
      {
        id: "hull",
        parts: [
          { id: "pontoons", part: "hull-catamaran-600" },
          ...deck(0.043),
          thruster("thrusterL", [-0.27, -0.045, -0.1], "m1", "A"),
          thruster("thrusterR", [-0.27, -0.045, 0.1], "m2", "B"),
        ],
      },
    ],
    battery: { part: "pack" },
  };
}

/**
 * S2, a monohull with one thruster under the stern and a rudder behind it on an SG90 (circuit
 * part `rudder`, 90° straight; more than 90° swings the trailing edge to starboard and turns
 * the boat right). The thruster runs on L298N channel B.
 */
export function rudderBoat(): RobotSpecInput {
  const stock: [number, number, number] = [-0.24, -0.04, 0];
  return {
    version: ROBOT_SPEC_VERSION,
    name: "Rudder-steered boat",
    bodies: [
      {
        id: "hull",
        parts: [
          { id: "monohull", part: "hull-mono-500" },
          ...deck(0.04),
          // On channel B: its enable pin is D3 (Timer2). The Servo library takes Timer1, which
          // stops analogWrite on D9 and D10, so channel A's enable (D9) cannot set a speed.
          thruster("thruster", [-0.17, -0.06, 0], "m2", "B"),
          // The rudder servo stands in the stern, shaft down to the rudder stock.
          {
            id: "rudderServo",
            part: "servo-sg90",
            at: [-0.22, 0.02, 0],
            rot: [180, 0, 0],
            link: { motor: "rudder" },
          },
        ],
      },
      { id: "rudderBlade", at: stock, parts: [{ id: "blade", part: "rudder-boat" }] },
    ],
    joints: [
      {
        id: "rudder",
        type: "revolute",
        parent: "hull",
        child: "rudderBlade",
        anchor: stock,
        axis: [0, 1, 0],
        limits: [-35, 35],
        drive: { motor: "rudderServo", input: "rudder" },
      },
    ],
    battery: { part: "pack" },
  };
}

/**
 * S3, the twin boat with a NEO-6M GPS and a QMC5883L compass on a 10 cm mast, away from the
 * thruster motors (circuit parts `gps1`, `compass1`). The GPS mount uses noise 0.4 (about 1 m
 * CEP) as the A7 rover does.
 */
export function gpsBoat(): RobotSpecInput {
  const boat = twinBoat();
  const hull = boat.bodies[0]!;
  return {
    ...boat,
    name: "GPS autonomous boat",
    bodies: [
      {
        ...hull,
        parts: [
          ...(hull.parts ?? []),
          { id: "mast", part: "mount-gps-mast", at: [0.12, 0.046, 0] },
          { id: "gpsMount", part: "sensor-gps", at: [0.12, 0.15, 0] },
          { id: "compassMount", part: "sensor-compass", at: [0.12, 0.1555, 0] },
        ],
      },
    ],
    sensors: [
      { part: "gps1", kind: "gps", position: [0.12, 0.15, 0], noise: 0.4 },
      { part: "compass1", kind: "compass", position: [0.12, 0.1555, 0] },
    ],
  };
}

/**
 * S4, an RG65-style sailboat: hull, fin keel with a lead bulb, a swing rig (mast and boom turn
 * together on the mast step) let out by a sail winch on its sheet (circuit part `winch`), a
 * rudder on an SG90 (`rudder`) and a wind vane and anemometer on the foredeck (`wind1`). Four AA
 * cells power it. It has no compass on purpose: heeled 30° a magnetometer without tilt
 * compensation reads tens of degrees off, so the boat steers by the wind itself.
 */
export function sailboat(): RobotSpecInput {
  const mast: [number, number, number] = [0.07, 0.03, 0];
  const stock: [number, number, number] = [-0.28, -0.03, 0];
  return {
    version: ROBOT_SPEC_VERSION,
    name: "Sailboat",
    bodies: [
      {
        id: "hull",
        parts: [
          { id: "shell", part: "hull-sail-650" },
          { id: "keel", part: "keel-bulb", at: [0, -0.03, 0] },
          { id: "uno", part: "board-uno", at: [-0.05, 0.03, 0] },
          { id: "pack", part: "battery-aa-4", at: [0.02, 0.04, 0] },
          {
            id: "winchServo",
            part: "servo-sail-winch",
            at: [-0.13, 0.04, 0],
            link: { motor: "winch" },
          },
          {
            id: "rudderServo",
            part: "servo-sg90",
            at: [-0.26, 0.04, 0],
            rot: [180, 0, 0],
            link: { motor: "rudder" },
          },
          { id: "windMount", part: "sensor-wind", at: [0.2, 0.07, 0] },
        ],
      },
      { id: "rig", at: mast, parts: [{ id: "sail", part: "sail-rig" }] },
      { id: "rudderBlade", at: stock, parts: [{ id: "blade", part: "rudder-boat" }] },
    ],
    joints: [
      {
        id: "boom",
        type: "revolute",
        parent: "hull",
        child: "rig",
        anchor: mast,
        axis: [0, 1, 0],
        sheet: { winch: "winchServo", input: "winch", maxDeg: 85 },
      },
      {
        id: "rudder",
        type: "revolute",
        parent: "hull",
        child: "rudderBlade",
        anchor: stock,
        axis: [0, 1, 0],
        limits: [-35, 35],
        drive: { motor: "rudderServo", input: "rudder" },
      },
    ],
    sensors: [{ part: "wind1", kind: "wind", position: [0.2, 0.07, 0] }],
    battery: { part: "pack" },
  };
}

/**
 * S5, a mini ROV: an open frame with two sealed tubes and foam, two T200-class thrusters at the
 * back pushing it forward (ESCs `escL`, `escR`), two pushing it down (`escVL`, `escVR`), lead
 * four 200 g lead weights that leave it about 5% positive (it rises when the thrusters stop, a
 * safe default; the trim lesson adds weight to bring it near neutral), and
 * an MS5837 depth sensor on the back (`depth1`). The hobby ESC model has no reverse, so the
 * ROV dives with its vertical thrusters and rises on its own buoyancy.
 */
export function rov(): RobotSpecInput {
  const t200 = (id: string, at: [number, number, number], esc: string, down = false): Part => ({
    id,
    part: "thruster-t200",
    at,
    // Turned −90° about z the thrust axis (+x) points down.
    rot: down ? [0, 0, -90] : [0, 0, 0],
    link: { motor: esc },
  });
  return {
    version: ROBOT_SPEC_VERSION,
    name: "Underwater ROV",
    bodies: [
      {
        id: "frame",
        parts: [
          { id: "frameParts", part: "hull-rov" },
          t200("thrusterL", [-0.15, -0.045, -0.15], "escL"),
          t200("thrusterR", [-0.15, -0.045, 0.15], "escR"),
          t200("thrusterVL", [0, 0.0, -0.17], "escVL", true),
          t200("thrusterVR", [0, 0.0, 0.17], "escVR", true),
          { id: "uno", part: "board-uno", at: [0.05, -0.094, 0] },
          { id: "depthMount", part: "sensor-depth", at: [-0.21, 0, 0] },
          // Four 200 g leads forward of the middle balance the heavy thrusters at the stern.
          ...[-0.12, -0.06, 0.06, 0.12].map((z, i): Part => ({
            id: `ballast${i + 1}`,
            part: "ballast-200",
            at: [0.08, -0.112, z],
          })),
        ],
      },
    ],
    sensors: [{ part: "depth1", kind: "depth", position: [-0.21, 0, 0], noise: 0.5 }],
  };
}

/**
 * S6, a robot fish: a 300 mm body with lead ballast low inside (so its back stays level, just
 * awash), a 2S pack, an Uno outline, and a caudal fin on an SG90 (circuit part `tail`) that
 * flaps about the vertical axis.
 */
export function robotFish(): RobotSpecInput {
  const hinge: [number, number, number] = [-0.11, 0, 0];
  return {
    version: ROBOT_SPEC_VERSION,
    name: "Robot fish",
    bodies: [
      {
        id: "body",
        parts: [
          { id: "shell", part: "body-fish" },
          { id: "ballastA", part: "ballast-200", at: [0.03, -0.03, 0] },
          { id: "ballastB", part: "ballast-200", at: [-0.03, -0.03, 0] },
          { id: "pack", part: "battery-18650-2s", at: [0, 0.0, 0] },
          {
            id: "tailServo",
            part: "servo-sg90",
            at: [-0.09, 0.0, 0],
            rot: [180, 0, 0],
            link: { motor: "tail" },
          },
        ],
      },
      { id: "fin", at: hinge, parts: [{ id: "caudal", part: "fin-tail" }] },
    ],
    joints: [
      {
        id: "tail",
        type: "revolute",
        parent: "body",
        child: "fin",
        anchor: hinge,
        axis: [0, 1, 0],
        limits: [-50, 50],
        drive: { motor: "tailServo", input: "tail" },
      },
    ],
  };
}
