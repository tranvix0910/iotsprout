import { twoWheelCar } from "./samples";
import { ROBOT_SPEC_VERSION, type RobotSpecInput, type SensorMount } from "./spec";

/*
 * Robots of the navigation tracks (plan A4–A7 and W8): a Micromouse, the W1 car with wheel
 * encoders, the W1 car with two sonars, a GPS rover and a six-wheel rocker-bogie rover. Every
 * robot links its motors to an L298N on the canvas (left on channel A, right on channel B) and
 * its sensors to circuit parts by id, as the starter projects in apps/web wire them.
 *
 * Frames as in spec.ts: +x forward, +y up, +z to the robot's right. Sensor yaw is positive to
 * the left.
 */

type Vec3 = [number, number, number];
type Mount = Partial<SensorMount> & Pick<SensorMount, "part" | "kind">;

/** Joint inputs on the L298N's channels: left wheels on A, right wheels on B. */
const L298N_A = "l298n1:A";
const L298N_B = "l298n1:B";

/**
 * A4, a Micromouse for 18 cm maze cells: a 100 × 56 mm plate on two sliding skids, two N20
 * motors with 43 mm wheels (91 mm track), a 2S pack, a wheel encoder on each wheel, three
 * HC-SR04s looking ahead, left and right, and an MPU6050 gyro for turns (real mice use one too:
 * tyres scrub in a spin, so encoders alone under-count it). Encoders link to circuit parts
 * `encL` and `encR`, sonars to `sonarF`, `sonarL` and `sonarR`, the gyro to `imu1`.
 */
export function micromouse(): RobotSpecInput {
  // N20 axle 6.5 mm under the plate; the motor turned so its shaft points out to its wheel.
  const axleY = -0.0065;
  const wheelZ = 0.0455;
  const sonar = (id: string, at: Vec3, rot: Vec3) => ({ id, part: "sensor-hcsr04", at, rot });
  return {
    version: ROBOT_SPEC_VERSION,
    name: "Micromouse",
    bodies: [
      {
        id: "chassis",
        parts: [
          { id: "plate", part: "chassis-micromouse" },
          // Turned +90° about y the shaft (+x) points to −z, the left wheel; the right motor -90°.
          {
            id: "motorL",
            part: "motor-n20",
            at: [0, axleY, -0.027],
            rot: [0, 90, 0],
            link: { motor: "m1", driver: "l298n1", channel: "A" },
          },
          {
            id: "motorR",
            part: "motor-n20",
            at: [0, axleY, 0.027],
            rot: [0, -90, 0],
            link: { motor: "m2", driver: "l298n1", channel: "B" },
          },
          { id: "pack", part: "battery-lipo-2s-1000", at: [-0.01, 0.0085, 0] },
          // The gyro sits flat on the pack: its Z axis is the mouse's yaw.
          { id: "imuMount", part: "module-mpu6050", at: [-0.02, 0.0155, 0] },
          // Sonars stand on the plate: one facing ahead, one on each side facing out. The front
          // one sits 4 cm ahead of the centre, so a wall at the cell's edge reads 4.4 cm, above
          // the HC-SR04's 2 cm minimum.
          sonar("sonarFMount", [0.0325, 0.0115, 0], [0, 0, 0]),
          sonar("sonarLMount", [0.02, 0.0115, -0.0355], [0, 90, 0]),
          sonar("sonarRMount", [0.02, 0.0115, 0.0355], [0, -90, 0]),
          // Encoder discs on the motor shafts, just inside the wheels.
          { id: "encLMount", part: "sensor-encoder", at: [0, axleY, -0.034], rot: [0, 90, 0] },
          { id: "encRMount", part: "sensor-encoder", at: [0, axleY, 0.034], rot: [0, 90, 0] },
        ],
      },
      { id: "left", at: [0, axleY, -wheelZ], parts: [{ id: "wheelL", part: "wheel-43" }] },
      { id: "right", at: [0, axleY, wheelZ], parts: [{ id: "wheelR", part: "wheel-43" }] },
    ],
    joints: [
      {
        id: "left",
        type: "revolute",
        parent: "chassis",
        child: "left",
        anchor: [0, axleY, -wheelZ],
        axis: [0, 0, -1],
        drive: { motor: "motorL", input: L298N_A },
      },
      {
        id: "right",
        type: "revolute",
        parent: "chassis",
        child: "right",
        anchor: [0, axleY, wheelZ],
        axis: [0, 0, -1],
        drive: { motor: "motorR", input: L298N_B },
      },
    ],
    sensors: [
      { part: "sonarF", kind: "sonar", position: [0.04, 0.0115, 0] },
      { part: "sonarL", kind: "sonar", position: [0.02, 0.0115, -0.043], yaw: 90 },
      { part: "sonarR", kind: "sonar", position: [0.02, 0.0115, 0.043], yaw: -90 },
      { part: "encL", kind: "encoder", wheel: "left" },
      { part: "encR", kind: "encoder", wheel: "right" },
      { part: "imu1", kind: "imu", position: [-0.02, 0.0155, 0] },
    ],
    battery: { part: "pack" },
  };
}

/** W1 with its wheels on the L298N's channels and extra parts and sensors on the chassis. */
function carWith(
  name: string,
  parts: NonNullable<RobotSpecInput["bodies"][number]["parts"]>,
  sensors: Mount[],
  battery?: "lipo",
): RobotSpecInput {
  const car = twoWheelCar();
  const chassis = car.bodies[0]!;
  const own = (chassis.parts ?? []).filter((p) => !(battery && p.id === "pack"));
  return {
    ...car,
    name,
    bodies: [
      {
        ...chassis,
        parts: [
          ...own,
          ...(battery
            ? [{ id: "pack", part: "battery-lipo-2s-1000", at: [-0.045, 0.0085, 0] }]
            : []),
          ...parts,
        ] as typeof own,
      },
      ...car.bodies.slice(1),
    ],
    joints: car.joints?.map((j) => ({
      ...j,
      drive: { ...j.drive, input: j.id === "left" ? L298N_A : L298N_B },
    })),
    sensors: sensors as SensorMount[],
  };
}

/** A5, the W1 car with an optical encoder on each wheel (circuit parts `encL`, `encR`). */
export function odometryCar(): RobotSpecInput {
  return carWith(
    "2WD car with wheel encoders",
    [
      { id: "encLMount", part: "sensor-encoder", at: [0.0515, -0.0128, -0.058] },
      { id: "encRMount", part: "sensor-encoder", at: [0.0515, -0.0128, 0.058] },
    ],
    [
      { part: "encL", kind: "encoder", wheel: "left" },
      { part: "encR", kind: "encoder", wheel: "right" },
    ],
  );
}

/**
 * A6, the W1 car with two HC-SR04s at the nose turned 15° out to each side, so the nearer
 * echo says which way the target went (circuit parts `sonarL`, `sonarR`).
 */
export function followerCar(): RobotSpecInput {
  const out = 15;
  return carWith(
    "2WD target follower",
    [
      { id: "sonarLMount", part: "sensor-hcsr04", at: [0.1, 0.012, -0.03], rot: [0, out, 0] },
      { id: "sonarRMount", part: "sensor-hcsr04", at: [0.1, 0.012, 0.03], rot: [0, -out, 0] },
    ],
    [
      { part: "sonarL", kind: "sonar", position: [0.108, 0.012, -0.03], yaw: out },
      { part: "sonarR", kind: "sonar", position: [0.108, 0.012, 0.03], yaw: -out },
    ],
  );
}

/**
 * A7, an outdoor GPS rover: the W1 car on a 2S LiPo with a NEO-6M GPS and a QMC5883L compass
 * on a 10 cm mast, away from the motors' magnetic fields (circuit parts `gps1`, `compass1`).
 * The GPS mount uses noise 0.4 (about 1 m CEP, a fix with SBAS under open sky) rather than the
 * model's default 2.5 m, so 1 m waypoint zones in a 16 m park can be graded.
 */
export function gpsRover(): RobotSpecInput {
  return carWith(
    "GPS waypoint rover",
    [
      { id: "mast", part: "mount-gps-mast", at: [-0.02, 0.0015, 0] },
      { id: "gpsMount", part: "sensor-gps", at: [-0.02, 0.1055, 0] },
      { id: "compassMount", part: "sensor-compass", at: [-0.02, 0.1115, 0] },
    ],
    [
      { part: "gps1", kind: "gps", position: [-0.02, 0.1055, 0], noise: 0.4 },
      { part: "compass1", kind: "compass", position: [-0.02, 0.1115, 0] },
    ],
    "lipo",
  );
}

/**
 * W8, a six-wheel rocker-bogie rover. Each side has a rocker on a free pivot at the body's side;
 * its front leg carries a steered wheel, its back leg a bogie on a second free pivot with the
 * middle wheel and a steered rear wheel. A differential (forces/differential.ts in the world)
 * holds the body at the average of the two rocker angles, as the bar across a Mars rover's deck
 * does. Six N20 motors (left side on L298N channel A, right on B), four MG90S steering servos
 * (circuit parts `servoFL`, `servoFR`, `servoRL`, `servoRR`) and a QMC5883L compass
 * (`compass1`). Wheel axles are 6 cm under the body centre and 14 cm out to each side, rocker pivots 10 cm out; the
 * wheelbase is 30.5 cm.
 */
export function rockerBogie(): RobotSpecInput {
  const axleY = -0.06;
  const wz = 0.14;
  // Rocker pivots just outside the 18 cm body, so the arms never rub it.
  const rz = 0.1;
  // Axle x of the front, middle and rear wheels (rocker and bogie part geometry).
  const front = 0.13,
    middle = -0.025,
    rear = -0.175;
  const bogieAt = -0.1;
  const bodies: RobotSpecInput["bodies"] = [
    {
      id: "chassis",
      parts: [
        { id: "body", part: "chassis-rover" },
        { id: "pack", part: "battery-lipo-2s-1000", at: [-0.06, 0.037, 0] },
        { id: "board", part: "board-mega", at: [0.04, 0.03, 0] },
        { id: "mast", part: "mount-gps-mast", at: [0.1, 0.03, 0] },
        { id: "compassMount", part: "sensor-compass", at: [0.1, 0.1335, 0] },
      ],
    },
  ];
  const joints: NonNullable<RobotSpecInput["joints"]> = [];
  const wheel = (id: string, parent: string, x: number, z: number, input: string) => {
    bodies.push({ id, at: [x, axleY, z], parts: [{ id: `${id}Tyre`, part: "wheel-rover-80" }] });
    joints.push({
      id,
      type: "revolute",
      parent,
      child: id,
      anchor: [x, axleY, z],
      axis: [0, 0, -1],
      drive: { motor: `${id}Motor`, input },
    });
  };
  // The N20 sits inboard of its wheel with the shaft pointing out into the hub; `at` is in
  // the frame of the body that carries it.
  const motor = (id: string, at: Vec3, side: -1 | 1, link: "A" | "B") => ({
    id: `${id}Motor`,
    part: "motor-n20",
    at,
    rot: [0, side < 0 ? 90 : -90, 0] as Vec3,
    link: { motor: `m${id}`, driver: "l298n1", channel: link },
  });
  for (const side of [-1, 1] as const) {
    const s = side < 0 ? "L" : "R";
    const link = side < 0 ? "A" : "B";
    const input = side < 0 ? L298N_A : L298N_B;
    const flip: Vec3 = side < 0 ? [0, 0, 0] : [0, 180, 0];
    const rocker = `rocker${s}`,
      bogie = `bogie${s}`;
    bodies.push({
      id: rocker,
      at: [0, 0, side * rz],
      parts: [
        { id: `${rocker}Arm`, part: "rocker-arm" },
        // Steering servo on a post above the front wheel (clear of the tyre), horn down.
        {
          id: `servoF${s}Body`,
          part: "servo-mg90s",
          at: [front, 0.012, side * (wz - rz)],
          rot: [180, 0, 0],
        },
      ],
    });
    joints.push({
      id: rocker,
      type: "revolute",
      parent: "chassis",
      child: rocker,
      anchor: [0, 0, side * rz],
      axis: [0, 0, 1],
      limits: [-35, 35],
    });
    bodies.push({
      id: bogie,
      at: [bogieAt, -0.04, side * rz],
      parts: [
        { id: `${bogie}Arm`, part: "bogie-arm" },
        motor(`wheelM${s}`, [middle - bogieAt, axleY + 0.04, side * (wz - rz - 0.033)], side, link),
        {
          id: `servoR${s}Body`,
          part: "servo-mg90s",
          at: [rear - bogieAt, 0.052, side * (wz - rz)],
          rot: [180, 0, 0],
        },
      ],
    });
    joints.push({
      id: bogie,
      type: "revolute",
      parent: rocker,
      child: bogie,
      anchor: [bogieAt, -0.04, side * rz],
      axis: [0, 0, 1],
      limits: [-30, 30],
    });
    // Steering knuckles: front on the rocker's front leg, rear on the bogie's rear leg.
    for (const [corner, x, parent] of [
      ["F", front, rocker],
      ["R", rear, bogie],
    ] as const) {
      const k = `knuckle${corner}${s}`;
      bodies.push({
        id: k,
        at: [x, axleY, side * wz],
        parts: [
          { id: `${k}Bracket`, part: "knuckle-rover", rot: flip },
          motor(`wheel${corner}${s}`, [0, 0, -side * 0.033], side, link),
        ],
      });
      joints.push({
        id: k,
        type: "revolute",
        parent,
        child: k,
        anchor: [x, axleY, side * wz],
        axis: [0, 1, 0],
        limits: [-40, 40],
        drive: { motor: `servo${corner}${s}Body`, input: `servo${corner}${s}` },
      });
      wheel(`wheel${corner}${s}`, k, x, side * wz, input);
    }
    wheel(`wheelM${s}`, bogie, middle, side * wz, input);
  }
  return {
    version: ROBOT_SPEC_VERSION,
    name: "Rocker-bogie rover",
    bodies,
    joints,
    differential: { left: "rockerL", right: "rockerR" },
    sensors: [{ part: "compass1", kind: "compass", position: [0.1, 0.1335, 0] }],
    battery: { part: "pack" },
  };
}

export const NAVIGATION_ROBOTS = {
  micromouse,
  odometryCar,
  followerCar,
  gpsRover,
  rockerBogie,
} as const;
