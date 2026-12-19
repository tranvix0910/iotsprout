import { twoWheelCar } from "./samples";
import { ROBOT_SPEC_VERSION, type RobotSpecInput, type SensorMount } from "./spec";

/*
 * The wheeled robots of T15.13: W1 variants for the self-driving lessons (line sensors, a sonar,
 * a sonar on a scanning servo, a side sonar for wall following), W2 (4WD skid steer), W12 (a
 * round robot vacuum with a bumper and cliff sensors) and W13 (a warehouse AGV with a line
 * array and a down-facing RFID reader). Every driven wheel listens to an L298N channel on the
 * canvas ("l298n1:A" left, "l298n1:B" right), so the circuit decides how fast each side turns.
 *
 * Frames: +x forward, +y up, +z to the right. The robot spawns with its lowest collider on the
 * floor, so `at` heights are relative to the chassis plate.
 */

type Body = RobotSpecInput["bodies"][number];
type Joint = NonNullable<RobotSpecInput["joints"]>[number];
type Sensor = Partial<SensorMount> & Pick<SensorMount, "part" | "kind">;

/** The W1 2WD car with its wheels on the L298N's channels A (left) and B (right). */
function car(name: string, extra: Body["parts"] = [], sensors: Sensor[] = []): RobotSpecInput {
  const c = twoWheelCar();
  return {
    ...c,
    name,
    bodies: c.bodies.map((b) =>
      b.id === "chassis" ? { ...b, parts: [...(b.parts ?? []), ...(extra ?? [])] } : b,
    ),
    joints: c.joints?.map((j) => ({
      ...j,
      drive: { ...j.drive, input: j.id === "left" ? "l298n1:A" : "l298n1:B" },
    })),
    sensors: sensors as SensorMount[],
  };
}

/** W1 with a 3-channel line sensor under its nose (circuit part `line1`). */
export const lineCar3 = (): RobotSpecInput =>
  car(
    "2WD line follower (3 eyes)",
    [{ id: "eyes", part: "sensor-line-5", at: [0.1, -0.006, 0], link: { sensor: "line1" } }],
    [{ part: "line1", kind: "line", position: [0.1, -0.008, 0], pitch: -90 }],
  );

/** W1 with a 5-channel line sensor bar (circuit part `line1`, eyes 15 mm apart). */
export const lineCar5 = (): RobotSpecInput =>
  car(
    "2WD line follower (5 eyes)",
    [{ id: "eyes", part: "sensor-line-5", at: [0.1, -0.006, 0], link: { sensor: "line1" } }],
    [{ part: "line1", kind: "line", position: [0.1, -0.008, 0], pitch: -90 }],
  );

/** W1 with an HC-SR04 looking ahead (`sonar1`) and nothing else: drive and turn lessons. */
export const sonarCar = (): RobotSpecInput =>
  car(
    "2WD car with a sonar",
    [
      {
        id: "sonarMount",
        part: "sensor-hcsr04",
        at: [0.105, 0.012, 0],
        link: { sensor: "sonar1" },
      },
    ],
    [{ part: "sonar1", kind: "sonar", position: [0.113, 0.012, 0] }],
  );

/**
 * W1 with the HC-SR04 on an SG90 at the front ("servo1" on the canvas): the servo turns a small
 * head about +y, so the sonar sweeps left and right with it. 90° (1.5 ms) looks straight ahead;
 * the Servo library's 0° looks right, 180° left.
 */
export function scanCar(): RobotSpecInput {
  const c = car("2WD car with a scanning sonar");
  // The SG90 stands on the plate's nose with its shaft up; its horn is 2.7 mm toward +x of the
  // case centre and 13.9 mm above it (actuators.ts: shaft at lx/4, top at ly/2 + ly·0.12).
  const servoAt: [number, number, number] = [0.08, 0.0128, 0];
  const horn: [number, number, number] = [servoAt[0] + 0.0057, servoAt[1] + 0.0139, 0];
  return {
    ...c,
    bodies: [
      ...c.bodies.map((b) =>
        b.id === "chassis"
          ? {
              ...b,
              parts: [
                ...(b.parts ?? []),
                { id: "panServo", part: "servo-sg90", at: servoAt, link: { motor: "servo1" } },
              ],
            }
          : b,
      ),
      {
        id: "head",
        at: horn,
        parts: [
          { id: "bracket", part: "mount-sensor-servo", at: [0, 0, 0] },
          {
            id: "sonarMount",
            part: "sensor-hcsr04",
            at: [0.0175, 0.0125, 0],
            link: { sensor: "sonar1" },
          },
        ],
      },
    ],
    joints: [
      ...(c.joints ?? []),
      {
        id: "pan",
        type: "revolute",
        parent: "chassis",
        child: "head",
        anchor: horn,
        axis: [0, 1, 0],
        limits: [-90, 90],
        drive: { motor: "panServo", input: "servo1" },
      },
    ],
    sensors: [
      {
        part: "sonar1",
        kind: "sonar",
        body: "head",
        position: [horn[0] + 0.025, horn[1] + 0.0125, 0],
      } as SensorMount,
    ],
  };
}

/**
 * W1 for wall following: one HC-SR04 on the right side (`side1`, facing +z, yaw −90) a little
 * ahead of the axle and one looking ahead (`front1`) to see the corner coming.
 */
export const wallCar = (): RobotSpecInput =>
  car(
    "2WD wall follower",
    [
      {
        id: "sideMount",
        part: "sensor-hcsr04",
        at: [0.07, 0.012, 0.06],
        rot: [0, -90, 0],
        link: { sensor: "side1" },
      },
      {
        id: "frontMount",
        part: "sensor-hcsr04",
        at: [0.105, 0.012, 0],
        link: { sensor: "front1" },
      },
    ],
    [
      { part: "side1", kind: "sonar", position: [0.07, 0.012, 0.068], yaw: -90 },
      { part: "front1", kind: "sonar", position: [0.113, 0.012, 0] },
    ],
  );

/** A revolute wheel joint about −z (forward rolling is positive), driven by an L298N channel. */
const wheelJoint = (
  id: string,
  at: [number, number, number],
  motor: string,
  input: string,
): Joint => ({
  id,
  type: "revolute",
  parent: "chassis",
  child: id,
  anchor: at,
  axis: [0, 0, -1],
  drive: { motor, input },
});

/**
 * W2, the 4WD skid-steer car: the two-deck 4WD chassis, four TT motors with 65 mm wheels, a
 * 2S 18650 pack and an Uno. Both left motors share L298N channel A and both right motors share
 * channel B, as on the kit (two motors in parallel per channel). It turns by skidding: the
 * tyres must slide sideways, so it needs more torque to turn than the 2WD car.
 */
export function fourWheelCar(): RobotSpecInput {
  const axleY = -0.0128;
  const corners = [
    ["fl", 0.075, -1, "A"],
    ["fr", 0.075, 1, "B"],
    ["rl", -0.075, -1, "A"],
    ["rr", -0.075, 1, "B"],
  ] as const;
  return {
    version: ROBOT_SPEC_VERSION,
    name: "4WD skid-steer car",
    bodies: [
      {
        id: "chassis",
        parts: [
          { id: "plate", part: "chassis-4wd" },
          ...corners.map(([c, x, side, ch]) => ({
            id: `motor-${c}`,
            part: "motor-tt",
            at: [x, axleY, side * 0.05] as [number, number, number],
            rot: (side > 0 ? [180, 0, 0] : [0, 0, 0]) as [number, number, number],
            link: { motor: `m-${c}`, driver: "l298n1", channel: ch },
          })),
          { id: "pack", part: "battery-18650-2s", at: [0, 0.0475, 0] },
          { id: "uno", part: "board-uno", at: [0.01, 0.0385, 0] },
        ],
      },
      ...corners.map(([c, x, side]) => ({
        id: c,
        at: [x + 0.0115, axleY, side * 0.0835] as [number, number, number],
        parts: [{ id: `wheel-${c}`, part: "wheel-65" }],
      })),
    ],
    joints: corners.map(([c, x, side, ch]) =>
      wheelJoint(c, [x + 0.0115, axleY, side * 0.0835], `motor-${c}`, `l298n1:${ch}`),
    ),
    // Two motors per channel: the right side's channel B drives fr and rr.
    battery: { part: "pack" },
  };
}

/**
 * W12, the robot vacuum: the round 170 mm chassis, two N20 motors with 43 mm wheels on the
 * centre line (so it spins in place), ball casters front and rear, a front bumper on a limit
 * switch (`bump1`), two cliff sensors looking down ahead of the wheels (`cliffL`, `cliffR`,
 * IR obstacle modules) and a 2S 18650 pack.
 */
export function robotVacuum(): RobotSpecInput {
  // The 2WD kit's ball caster reaches 45.3 mm below the plate; the 43 mm wheels' axle sits
  // 21.5 mm above that, with the N20s on brackets under the plate.
  const axleY = -0.0238;
  return {
    version: ROBOT_SPEC_VERSION,
    name: "Robot vacuum",
    bodies: [
      {
        id: "chassis",
        parts: [
          { id: "plate", part: "chassis-round" },
          // Casters 45 mm from the centre and 1.5 mm higher than the wheels, so the wheels carry
          // the weight (a real vacuum's wheels are sprung for the same reason) and the robot
          // rocks onto one caster. The cliff sensors sit at the plate's edge 30° either
          // side of the nose, as on real robot vacuums: driving forward at any angle onto an
          // edge, a sensor reaches it several centimetres before a wheel or caster does.
          // N20s lie along ±z with their shafts outward; the left one is turned to face −z.
          {
            id: "motorL",
            part: "motor-n20",
            at: [0, axleY, -0.045],
            rot: [0, 90, 0],
            link: { motor: "m1", driver: "l298n1", channel: "A" },
          },
          {
            id: "motorR",
            part: "motor-n20",
            at: [0, axleY, 0.045],
            rot: [0, -90, 0],
            link: { motor: "m2", driver: "l298n1", channel: "B" },
          },
          { id: "casterF", part: "caster-ball", at: [0.045, -0.0218, 0] },
          { id: "casterR", part: "caster-ball", at: [-0.045, -0.0218, 0] },
          { id: "pack", part: "battery-18650-2s", at: [-0.02, 0.0115, 0] },
          { id: "uno", part: "board-uno", at: [0.035, 0.0015, 0], rot: [0, 90, 0] },
          { id: "bumper", part: "sensor-bumper", at: [0.088, 0.008, 0], link: { sensor: "bump1" } },
          {
            id: "cliffLMount",
            part: "sensor-ir-obstacle",
            at: [0.074, -0.016, -0.043],
            rot: [0, 0, -90],
            link: { sensor: "cliffL" },
          },
          {
            id: "cliffRMount",
            part: "sensor-ir-obstacle",
            at: [0.074, -0.016, 0.043],
            rot: [0, 0, -90],
            link: { sensor: "cliffR" },
          },
        ],
      },
      { id: "left", at: [0, axleY, -0.0665], parts: [{ id: "wheelL", part: "wheel-43" }] },
      { id: "right", at: [0, axleY, 0.0665], parts: [{ id: "wheelR", part: "wheel-43" }] },
    ],
    joints: [
      wheelJoint("left", [0, axleY, -0.0665], "motorL", "l298n1:A"),
      wheelJoint("right", [0, axleY, 0.0665], "motorR", "l298n1:B"),
    ],
    sensors: [
      // The bumper box spans the front arc; any wall or chair leg inside it presses the switch.
      { part: "bump1", kind: "bumper", position: [0.093, 0.008, 0], size: [0.016, 0.02, 0.15] },
      { part: "cliffL", kind: "ir-obstacle", position: [0.074, -0.02, -0.043], pitch: -90 },
      { part: "cliffR", kind: "ir-obstacle", position: [0.074, -0.02, 0.043], pitch: -90 },
    ] as SensorMount[],
    battery: { part: "pack" },
  };
}

/**
 * W13, the warehouse AGV: the 4WD chassis on four JGA25 12 V motors with 65 mm wheels, a QTR-8
 * array under the nose to follow the painted aisle line (`qtr1`), an RC522 reader facing the
 * floor behind it (`rfid1`) to read the station tags, and a 3S pack for the 12 V motors.
 */
export function warehouseAgv(): RobotSpecInput {
  const base = fourWheelCar();
  const axleY = -0.0128;
  return {
    ...base,
    name: "Warehouse AGV",
    bodies: base.bodies.map((b) =>
      b.id === "chassis"
        ? {
            ...b,
            parts: [
              ...(b.parts ?? []).flatMap((p) =>
                p.id.startsWith("motor-")
                  ? [
                      {
                        ...p,
                        part: "motor-jga25",
                        // The JGA25's shaft is along +x: turn it to point out of the side.
                        at: [p.at![0] + 0.0115, axleY, p.at![2]! * 0.6] as [number, number, number],
                        rot: (p.at![2]! > 0 ? [0, -90, 0] : [0, 90, 0]) as [number, number, number],
                      },
                    ]
                  : p.id === "pack"
                    ? [{ ...p, part: "battery-lipo-3s-2200" }]
                    : [p],
              ),
              {
                id: "qtrMount",
                part: "sensor-qtr8",
                at: [0.13, -0.006, 0],
                link: { sensor: "qtr1" },
              },
              {
                id: "rfidMount",
                part: "sensor-rfid",
                at: [0.04, -0.005, 0],
                link: { sensor: "rfid1" },
              },
            ],
          }
        : b,
    ),
    sensors: [
      { part: "qtr1", kind: "line", position: [0.13, -0.008, 0], pitch: -90 },
      { part: "rfid1", kind: "rfid", position: [0.04, -0.008, 0], pitch: -90 },
    ] as SensorMount[],
  };
}

export const WHEELED_ROBOTS = {
  lineCar3,
  lineCar5,
  sonarCar,
  scanCar,
  wallCar,
  fourWheelCar,
  robotVacuum,
  warehouseAgv,
} as const;
