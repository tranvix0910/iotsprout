import type { BatteryParams } from "./params";
import { ROBOT_SPEC_VERSION, type RobotSpecInput } from "./spec";

/*
 * Sample robots. The first three are checked against hand calculations in samples.test.ts.
 * Kept small and explicit (no snap mounts) so the hand calculation is easy to follow.
 */

/**
 * W1, the 2WD car: a 2WD plate, two TT motors with 65 mm wheels in front, a ball caster behind
 * and a 4 × AA pack. Wheel motors link to an L298N on the canvas: left on channel A (m1),
 * right on channel B (m2). Pass `battery` to feed the motors from other pack data.
 */
export function twoWheelCar(battery?: BatteryParams): RobotSpecInput {
  return {
    version: ROBOT_SPEC_VERSION,
    name: "2WD car",
    bodies: [
      {
        id: "chassis",
        parts: [
          { id: "plate", part: "chassis-2wd" },
          // TT motors hang under the plate; the right one is flipped about x so its shaft still
          // lines up with the axle.
          {
            id: "motorL",
            part: "motor-tt",
            at: [0.04, -0.0128, -0.045],
            link: { motor: "m1", driver: "l298n1", channel: "A" },
          },
          {
            id: "motorR",
            part: "motor-tt",
            at: [0.04, -0.0128, 0.045],
            rot: [180, 0, 0],
            link: { motor: "m2", driver: "l298n1", channel: "B" },
          },
          // 44 mm tall: its ball touches the floor level with the wheels (axle −12.8 mm − r 32.5 mm).
          { id: "caster", part: "caster-ball", at: [-0.075, -0.0233, 0] },
          { id: "pack", part: "battery-aa-4", at: [-0.045, 0.009, 0] },
          { id: "uno", part: "board-uno", at: [0.03, 0.0015, 0] },
        ],
      },
      { id: "left", at: [0.0515, -0.0128, -0.075], parts: [{ id: "wheelL", part: "wheel-65" }] },
      { id: "right", at: [0.0515, -0.0128, 0.075], parts: [{ id: "wheelR", part: "wheel-65" }] },
    ],
    joints: [
      {
        id: "left",
        type: "revolute",
        parent: "chassis",
        child: "left",
        anchor: [0.0515, -0.0128, -0.075],
        axis: [0, 0, -1],
        drive: { motor: "motorL" },
      },
      {
        id: "right",
        type: "revolute",
        parent: "chassis",
        child: "right",
        anchor: [0.0515, -0.0128, 0.075],
        axis: [0, 0, -1],
        drive: { motor: "motorR" },
      },
    ],
    battery: battery ? { params: battery } : { part: "pack" },
  };
}

/** D3, a 250 mm X quadcopter on 2205 motors with 5045 props and a 4S 1500 mAh pack. */
export function quadX250(): RobotSpecInput {
  const r = 0.125 * Math.SQRT1_2;
  const corners: [string, number, number, string][] = [
    ["fl", r, -r, "prop-5045-ccw"],
    ["fr", r, r, "prop-5045"],
    ["rl", -r, -r, "prop-5045"],
    ["rr", -r, r, "prop-5045-ccw"],
  ];
  return {
    version: ROBOT_SPEC_VERSION,
    name: "250 mm X quad",
    bodies: [
      {
        id: "frame",
        parts: [
          { id: "frame", part: "frame-quad-x-250" },
          ...corners.flatMap(([c, x, z, prop]) => [
            {
              id: `motor-${c}`,
              part: "motor-2205",
              at: [x, 0.002, z] as [number, number, number],
              link: { motor: `esc-${c}` },
            },
            { id: `prop-${c}`, part: prop, mount: { to: `motor-${c}`, onto: "prop", snap: "hub" } },
          ]),
          { id: "pack", part: "battery-lipo-4s-1500", at: [0, 0.0195, 0] },
          { id: "esc", part: "esc-4in1", at: [0, -0.0075, 0], rot: [180, 0, 0] },
        ],
      },
    ],
    battery: { part: "pack" },
  };
}

/**
 * R2, a 2-DOF arm: a turntable base with an MG996R shoulder, a 120 mm upper link carrying an
 * SG90 elbow (turned so its shaft points along +z), and an 80 mm forearm. Both joints turn
 * about z at the servo horns.
 */
export function twoDofArm(): RobotSpecInput {
  // MG996R horn: base top (y 0.016) + half its case (0.0189) + horn height (0.004536).
  const shoulder: [number, number, number] = [0.010175, 0.058336, 0];
  // SG90 at 0.12 m up the link, turned +90° about x: its horn moves to (+0.0057, 0, +0.01395).
  const elbowServo: [number, number, number] = [0, 0.12, 0.009];
  const elbow: [number, number, number] = [
    shoulder[0] + 0.0057,
    shoulder[1] + 0.12,
    shoulder[2] + 0.009 + 0.01395,
  ];
  return {
    version: ROBOT_SPEC_VERSION,
    name: "2-DOF arm",
    bodies: [
      {
        id: "base",
        parts: [
          { id: "base", part: "base-turntable" },
          { id: "shoulder", part: "servo-mg996r", at: [0, 0.0349, 0], link: { motor: "servo1" } },
        ],
      },
      {
        id: "upper",
        at: shoulder,
        parts: [
          { id: "link1", part: "link-120", rot: [0, 0, 90] },
          {
            id: "elbow",
            part: "servo-sg90",
            at: elbowServo,
            rot: [90, 0, 0],
            link: { motor: "servo2" },
          },
        ],
      },
      { id: "fore", at: elbow, parts: [{ id: "link2", part: "link-80" }] },
    ],
    joints: [
      {
        id: "shoulder",
        type: "revolute",
        parent: "base",
        child: "upper",
        anchor: shoulder,
        axis: [0, 0, 1],
        limits: [-90, 90],
        drive: { motor: "shoulder" },
      },
      {
        id: "elbow",
        type: "revolute",
        parent: "upper",
        child: "fore",
        anchor: elbow,
        axis: [0, 0, 1],
        limits: [-135, 135],
        drive: { motor: "elbow" },
      },
    ],
    battery: { params: { chemistry: "nimh", cells: 4, capacity: 2000, internalResistance: 0.1 } },
  };
}

type V = [number, number, number];

/**
 * W5, a mecanum vehicle: the 4WD plate, four JGA25 gear motors with their shafts out to the
 * sides and four 60 mm mecanum wheels, rollers in an "X" seen from above (front-left and
 * rear-right at −45°, the other two at +45°), so `mecanumVelocity` in packages/world gives its
 * motion. Two L298Ns: front wheels on drv1 (A left, B right), rear wheels on drv2. Each joint
 * listens to its driver channel (`drv1:A`...), and every wheel turns forward for a positive drive.
 */
export function mecanumCar(): RobotSpecInput {
  const lx = 0.075,
    wz = 0.09,
    y = -0.016;
  const corners: [string, number, number, "left" | "right", string][] = [
    ["fl", lx, -wz, "right", "drv1:A"],
    ["fr", lx, wz, "left", "drv1:B"],
    ["rl", -lx, -wz, "left", "drv2:A"],
    ["rr", -lx, wz, "right", "drv2:B"],
  ];
  return {
    version: ROBOT_SPEC_VERSION,
    name: "Mecanum car",
    bodies: [
      {
        id: "chassis",
        parts: [
          { id: "plate", part: "chassis-4wd" },
          ...corners.map(([c, x, z]) => ({
            id: `motor-${c}`,
            part: "motor-jga25",
            at: [x, y, Math.sign(z) * 0.045] as V,
            // Shaft (+x on the part) turned to point out of the side.
            rot: [0, z < 0 ? 90 : -90, 0] as V,
          })),
          { id: "pack", part: "battery-18650-2s", at: [0, 0.048, 0] },
          { id: "uno", part: "board-uno", at: [0.06, 0.0365, 0] },
        ],
      },
      ...corners.map(([c, x, z, hand]) => ({
        id: c,
        at: [x, y, z] as V,
        parts: [{ id: `wheel-${c}`, part: `wheel-mecanum-60-${hand}` }],
      })),
    ],
    joints: corners.map(([c, x, z, , input]) => ({
      id: c,
      type: "revolute" as const,
      parent: "chassis",
      child: c,
      anchor: [x, y, z] as V,
      axis: [0, 0, -1] as V,
      drive: { motor: `motor-${c}`, input },
    })),
    battery: { part: "pack" },
  };
}

/**
 * W6, a kiwi drive: the round plate with three N20 motors and 58 mm omni wheels 120° apart,
 * wheel 1 at the front (rolling sideways, to the right), wheels 2 and 3 behind at ±120°. A
 * positive drive turns each wheel counter-clockwise about the robot seen from above, so all
 * three forward spin the robot to the left on the spot. Wheels on drv1:A, drv1:B and drv2:A.
 */
export function kiwiDrive(): RobotSpecInput {
  const R = 0.08,
    y = -0.007;
  const wheels: [string, number, string][] = [
    ["w1", 0, "drv1:A"],
    ["w2", 120, "drv1:B"],
    ["w3", 240, "drv2:A"],
  ];
  const pos = (deg: number, r: number): V => {
    const a = (deg * Math.PI) / 180;
    // Angle measured counter-clockwise from +x seen from above: towards −z. Rounded to 0.1 mm
    // (and + 0 turns −0 into 0) so the spec survives a JSON round trip unchanged.
    const mm = (v: number) => Math.round(v * 1e4) / 1e4 + 0;
    return [mm(r * Math.cos(a)), y, mm(-r * Math.sin(a))];
  };
  return {
    version: ROBOT_SPEC_VERSION,
    name: "Kiwi drive",
    bodies: [
      {
        id: "chassis",
        parts: [
          { id: "plate", part: "chassis-round" },
          ...wheels.map(([w, deg]) => ({
            id: `motor-${w}`,
            part: "motor-n20",
            at: pos(deg, 0.05),
            // The N20's shaft (+x) points out along the wheel's radius.
            rot: [0, deg, 0] as V,
          })),
          { id: "pack", part: "battery-18650-2s", at: [-0.01, 0.0115, 0], rot: [0, 90, 0] },
          { id: "uno", part: "board-uno", at: [0.035, 0.0015, 0] },
        ],
      },
      ...wheels.map(([w, deg]) => ({
        id: w,
        at: pos(deg, R),
        // The wheel's axle (part z) along the radius.
        parts: [{ id: `wheel-${w}`, part: "wheel-omni-58", rot: [0, deg + 90, 0] as V }],
      })),
    ],
    joints: wheels.map(([w, deg, input]) => {
      const [x, , z] = pos(deg, 1);
      return {
        id: w,
        type: "revolute" as const,
        parent: "chassis",
        child: w,
        anchor: pos(deg, R),
        // Inward along the radius: positive rolls the wheel counter-clockwise about the centre.
        axis: [-x + 0, 0, -z + 0] as V,
        drive: { motor: `motor-${w}`, input },
      };
    }),
    battery: { part: "pack" },
  };
}

/**
 * W7, a tank: the tracked chassis with two 200 mm rubber tracks, each driven by a JGA25 gear
 * motor in the hull. Left track on the L298N's channel A, right on B. The tracks are fixed to
 * the hull; the track model moves their belts (packages/world/src/forces/track.ts).
 */
export function tank(): RobotSpecInput {
  // The tracks hang 12 mm below the hull's centre: 19 mm of ground clearance under the hull.
  const y = -0.012;
  return {
    version: ROBOT_SPEC_VERSION,
    name: "Tank",
    bodies: [
      {
        id: "hull",
        parts: [
          { id: "hull", part: "chassis-tank" },
          { id: "motorL", part: "motor-jga25", at: [0.04, 0, -0.025], rot: [0, 90, 0] },
          { id: "motorR", part: "motor-jga25", at: [0.04, 0, 0.025], rot: [0, -90, 0] },
          { id: "pack", part: "battery-18650-2s", at: [-0.03, 0.0335, 0] },
          { id: "uno", part: "board-uno", at: [0.05, 0.0245, 0] },
        ],
      },
      { id: "left", at: [0, y, -0.075], parts: [{ id: "trackL", part: "track-200" }] },
      { id: "right", at: [0, y, 0.075], parts: [{ id: "trackR", part: "track-200" }] },
    ],
    joints: [
      {
        id: "left",
        type: "revolute",
        parent: "hull",
        child: "left",
        anchor: [0, y, -0.075],
        axis: [0, 0, -1],
        drive: { motor: "motorL", input: "l298n1:A" },
      },
      {
        id: "right",
        type: "revolute",
        parent: "hull",
        child: "right",
        anchor: [0, y, 0.075],
        axis: [0, 0, -1],
        drive: { motor: "motorR", input: "l298n1:B" },
      },
    ],
    battery: { part: "pack" },
  };
}

/**
 * W9, a two-wheel self-balancing robot: the three-deck tower on two JGA25 motors with 85 mm
 * wheels, the 2S 18650 pack on the top deck (a high centre of mass falls more slowly, so it is
 * easier to balance), the Uno and the MPU6050 on the middle deck. No caster: it stands only
 * while the sketch balances it. Motors on a TB6612FNG, left on channel A, right on B. Two
 * encoders count the wheels.
 */
export function balanceBot(): RobotSpecInput {
  const y = -0.016,
    z = 0.075;
  return {
    version: ROBOT_SPEC_VERSION,
    name: "Self-balancing robot",
    bodies: [
      {
        id: "chassis",
        parts: [
          { id: "tower", part: "chassis-balance" },
          { id: "motorL", part: "motor-jga25", at: [0, y, -0.025], rot: [0, 90, 0] },
          { id: "motorR", part: "motor-jga25", at: [0, y, 0.025], rot: [0, -90, 0] },
          { id: "uno", part: "board-uno", at: [0, 0.0735, 0], rot: [0, 90, 0] },
          { id: "imu", part: "module-mpu6050", at: [0, 0.075, 0.04] },
          { id: "pack", part: "battery-18650-2s", at: [0, 0.152, 0], rot: [0, 90, 0] },
        ],
      },
      { id: "left", at: [0, y, -z], parts: [{ id: "wheelL", part: "wheel-85" }] },
      { id: "right", at: [0, y, z], parts: [{ id: "wheelR", part: "wheel-85" }] },
    ],
    joints: (["left", "right"] as const).map((id) => ({
      id,
      type: "revolute" as const,
      parent: "chassis",
      child: id,
      anchor: [0, y, id === "left" ? -z : z] as V,
      axis: [0, 0, -1] as V,
      drive: {
        motor: id === "left" ? "motorL" : "motorR",
        input: `tb1:${id === "left" ? "A" : "B"}`,
      },
    })),
    sensors: [
      { part: "imu1", kind: "imu", position: [0, 0.075, 0.04] },
      { part: "encL", kind: "encoder", wheel: "left" },
      { part: "encR", kind: "encoder", wheel: "right" },
    ],
    battery: { part: "pack" },
  };
}

/**
 * R11, an inverted pendulum on a cart: the aluminium cart block on a 160 × 100 mm base with
 * four N20 gear motors and 43 mm wheels, all on a TB6612FNG's channel A so the cart only drives
 * straight along x. A 300 mm rod hangs on a free pivot at the cart's right side and starts
 * upright. Encoders count the pivot ("encP", 1000 pulses per turn) and a wheel ("encC").
 *
 * shortcut: the classic rig runs the cart on a rail with a belt; here the cart drives on the
 * floor, which behaves the same along x (the lesson sandbox has walls instead of rail ends).
 * A belt-driven rail needs driven prismatic joints (T15.17).
 */
export function cartPendulum(): RobotSpecInput {
  const y = -0.012,
    wx = 0.055,
    wz = 0.062;
  const corners: [string, number, number][] = [
    ["fl", wx, -wz],
    ["fr", wx, wz],
    ["rl", -wx, -wz],
    ["rr", -wx, wz],
  ];
  const pivot: V = [0, 0.015, 0.035];
  return {
    version: ROBOT_SPEC_VERSION,
    name: "Cart-pole",
    bodies: [
      {
        id: "cart",
        parts: [
          { id: "block", part: "cart-rail" },
          ...corners.map(([c, x, z]) => ({
            id: `motor-${c}`,
            part: "motor-n20",
            at: [x, y, Math.sign(z) * 0.03] as V,
            rot: [0, z < 0 ? 90 : -90, 0] as V,
          })),
          { id: "pack", part: "battery-18650-2s", at: [0, -0.007, -0.02] },
        ],
        custom: [
          {
            shape: "box",
            size: [0.16, 0.004, 0.1],
            at: [0, -0.017, 0],
            mass: 0.08,
            color: "#57534e",
          },
        ],
      },
      ...corners.map(([c, x, z]) => ({
        id: c,
        at: [x, y, z] as V,
        parts: [{ id: `wheel-${c}`, part: "wheel-43" }],
      })),
      { id: "rod", at: pivot, parts: [{ id: "rod", part: "pendulum-rod" }] },
    ],
    joints: [
      ...corners.map(([c, x, z]) => ({
        id: c,
        type: "revolute" as const,
        parent: "cart",
        child: c,
        anchor: [x, y, z] as V,
        axis: [0, 0, -1] as V,
        drive: { motor: `motor-${c}`, input: "tb1:A" },
      })),
      // Positive pivot angle: the rod tips towards +x (forward), seen from the right side.
      {
        id: "pivot",
        type: "revolute",
        parent: "cart",
        child: "rod",
        anchor: pivot,
        axis: [0, 0, -1],
      },
    ],
    sensors: [
      { part: "encP", kind: "encoder", wheel: "pivot" },
      { part: "encC", kind: "encoder", wheel: "fl" },
    ],
    battery: { part: "pack" },
  };
}

/**
 * R12, ball on plate: a heavy base with a post, a 200 mm plate on a two-axis gimbal at the top
 * of the post and a resistive touch panel on the plate that reads where the ball rests. Servo
 * "servoX" tilts the gimbal about z (a larger angle lifts the plate's +x edge), servo "servoY"
 * tilts the plate about x (a larger angle lifts its −z edge, the panel's +Y side). The ball is
 * not part of the robot: the sandbox puts it on the plate (ballTable in the web starters).
 *
 * shortcut: real rigs tilt the plate with two push rods from servos on the base; here each
 * servo turns its gimbal axis directly (a 1:1 linkage), because a RobotSpec is a tree of joints
 * and push rods close a loop. Upgrade with closed-chain joints if a lesson needs the linkage.
 */
export function ballOnPlate(): RobotSpecInput {
  const pivot: V = [0, 0.14, 0];
  return {
    version: ROBOT_SPEC_VERSION,
    name: "Ball on plate",
    bodies: [
      {
        id: "base",
        parts: [
          // Both servos hang below the plate, clear of it at its full ±20° tilt.
          { id: "sx", part: "servo-mg996r", at: [-0.03, 0.1, 0.03] },
          { id: "uno", part: "board-uno", at: [0.09, 0.0185, 0.09] },
        ],
        custom: [
          // A 3 kg base plate, so the table stands still while the servos move.
          { shape: "box", size: [0.3, 0.02, 0.3], at: [0, 0, 0], mass: 3, color: "#57534e" },
          { shape: "box", size: [0.02, 0.12, 0.02], at: [0, 0.07, 0], mass: 0.1, color: "#a8a29e" },
        ],
      },
      {
        id: "gimbal",
        at: pivot,
        parts: [{ id: "sy", part: "servo-mg996r", at: [0.03, -0.03, -0.03], rot: [0, 90, 0] }],
        custom: [{ shape: "box", size: [0.03, 0.006, 0.03], mass: 0.02, color: "#71717a" }],
      },
      {
        id: "plate",
        at: [0, 0.145, 0],
        parts: [{ id: "table", part: "plate-ball" }],
      },
    ],
    joints: [
      {
        id: "tiltX",
        type: "revolute",
        parent: "base",
        child: "gimbal",
        anchor: pivot,
        axis: [0, 0, 1],
        drive: { motor: "sx", input: "servoX" },
      },
      {
        id: "tiltY",
        type: "revolute",
        parent: "gimbal",
        child: "plate",
        anchor: pivot,
        axis: [1, 0, 0],
        drive: { motor: "sy", input: "servoY" },
      },
    ],
    sensors: [{ part: "panel", kind: "touch-panel", body: "plate", size: [0.2, 0.004, 0.2] }],
  };
}

/**
 * W15, a self-balancing bicycle: the 300 mm frame with a 70 mm wheel at each end, the rear one
 * driven by an N20 on a TB6612FNG channel A, the front fork turned by an MG90S ("servo1") about
 * a vertical steering axis. The 2S pack sits on a mast 20 cm up, 3 mm right of the centre line
 * (no real bike is perfectly symmetric), so it falls to the right unless the sketch steers it
 * upright. Two smooth skids on outriggers catch it at about 15° of lean, like training wheels,
 * so it can start from rest. The MPU6050 sits on the frame.
 */
export function bicycle(): RobotSpecInput {
  const rear: V = [-0.1, 0, 0],
    front: V = [0.11, 0, 0],
    head: V = [0.11, 0.068, 0];
  // The skids touch the floor when the bike leans tan⁻¹(16 / 60) ≈ 15° about its wheel line.
  const skid = (z: number) => ({
    shape: "box" as const,
    size: [0.03, 0.006, 0.01] as V,
    at: [-0.04, -0.016, z] as V,
    mass: 0.003,
    friction: 0,
    color: "#e5e7eb",
  });
  return {
    version: ROBOT_SPEC_VERSION,
    name: "Self-balancing bicycle",
    bodies: [
      {
        id: "frame",
        parts: [
          { id: "bike", part: "chassis-bike" },
          { id: "motor", part: "motor-n20", at: [-0.1, 0, 0.012], rot: [0, -90, 0] },
          { id: "steer", part: "servo-mg90s", at: [0.06, 0.093, 0] },
          { id: "uno", part: "board-uno", at: [-0.02, 0.0915, 0], rot: [0, 90, 0] },
          { id: "imu", part: "module-mpu6050", at: [0.025, 0.083, 0] },
          { id: "pack", part: "battery-18650-2s", at: [0, 0.2, 0.003] },
        ],
        custom: [
          {
            shape: "box",
            size: [0.01, 0.11, 0.01],
            at: [0, 0.135, 0],
            mass: 0.02,
            color: "#c0392b",
          },
          {
            shape: "box",
            size: [0.006, 0.006, 0.12],
            at: [-0.04, -0.01, 0],
            mass: 0.004,
            color: "#e5e7eb",
          },
          skid(-0.06),
          skid(0.06),
        ],
      },
      { id: "fork", at: head, parts: [{ id: "forkPart", part: "fork-bike" }] },
      { id: "rear", at: rear, parts: [{ id: "wheelR", part: "wheel-bike-70" }] },
      { id: "front", at: front, parts: [{ id: "wheelF", part: "wheel-bike-70" }] },
    ],
    joints: [
      {
        id: "rear",
        type: "revolute",
        parent: "frame",
        child: "rear",
        anchor: rear,
        axis: [0, 0, -1],
        drive: { motor: "motor", input: "tb1:A" },
      },
      // Positive steering turns the front wheel to the left (counter-clockwise from above).
      {
        id: "steer",
        type: "revolute",
        parent: "frame",
        child: "fork",
        anchor: head,
        axis: [0, 1, 0],
        drive: { motor: "steer", input: "servo1" },
      },
      {
        id: "front",
        type: "revolute",
        parent: "fork",
        child: "front",
        anchor: front,
        axis: [0, 0, -1],
      },
    ],
    sensors: [{ part: "imu1", kind: "imu", position: [0.025, 0.083, 0] }],
    battery: { part: "pack" },
  };
}

/**
 * W10, a ballbot: a deck on three 58 mm omni wheels that press on the top of a 200 mm rubber
 * ball, 120° apart (wheel 1 in front, wheels 2 and 3 at 120° and 240° counter-clockwise from
 * above) and 45° down from the top of the ball. Three JGA25 motors on two L298Ns (wheel 1 on
 * drv1:A, wheel 2 on drv1:B, wheel 3 on drv2:A) roll the ball under the deck; the 3S LiPo on
 * a mast and the MPU6050 on the deck. The ball is a free body: part of the robot, jointed to
 * nothing, so it rolls on the floor and the omni wheels drive it through their rollers.
 *
 * A positive drive moves each wheel's rim at the ball's contact point counter-clockwise about
 * the vertical seen from above, so all three forward spin the deck on the ball.
 */
export function ballbot(): RobotSpecInput {
  const R = 0.1,
    r = 0.029,
    zen = Math.PI / 4;
  const mm = (v: number) => Math.round(v * 1e5) / 1e5 + 0;
  const wheels: [string, number, string][] = [
    ["w1", 0, "drv1:A"],
    ["w2", 120, "drv1:B"],
    ["w3", 240, "drv2:A"],
  ];
  const geo = (deg: number) => {
    // Azimuth counter-clockwise from +x seen from above: towards −z.
    const th = (deg * Math.PI) / 180,
      c = Math.cos(th),
      s = -Math.sin(th);
    const n: V = [Math.sin(zen) * c, Math.cos(zen), Math.sin(zen) * s];
    const centre: V = [mm((R + r) * n[0]), mm((R + r) * n[1]), mm((R + r) * n[2])];
    // The rim's direction at the contact, counter-clockwise from above, and the axle n × t.
    const t: V = [s, 0, -c];
    const axle: V = [
      mm(n[1] * t[2] - n[2] * t[1]),
      mm(n[2] * t[0] - n[0] * t[2]),
      mm(n[0] * t[1] - n[1] * t[0]),
    ];
    // Euler XYZ angles that turn the part's z axis (the wheel's axle) onto `axle`.
    const beta = Math.asin(axle[0]);
    const gamma = Math.atan2(-axle[1], axle[2]);
    const rot: V = [mm((gamma * 180) / Math.PI), mm((beta * 180) / Math.PI), 0];
    return { centre, axle, rot };
  };
  return {
    version: ROBOT_SPEC_VERSION,
    name: "Ballbot",
    bodies: [
      {
        id: "deck",
        at: [0, 0.135, 0],
        parts: [
          { id: "plate", part: "chassis-round" },
          ...wheels.map(([w, deg]) => {
            const { centre } = geo(deg);
            return {
              id: `motor-${w}`,
              part: "motor-jga25",
              at: [mm(centre[0] * 0.75), 0.02, mm(centre[2] * 0.75)] as V,
              rot: [0, deg, 0] as V,
            };
          }),
          { id: "uno", part: "board-uno", at: [0, 0.0105, 0] },
          { id: "imu", part: "module-mpu6050", at: [0, 0.03, 0] },
          { id: "pack", part: "battery-lipo-3s-2200", at: [0, 0.24, 0] },
        ],
        custom: [
          {
            shape: "box",
            size: [0.012, 0.22, 0.012],
            at: [0, 0.12, 0],
            mass: 0.03,
            color: "#2c3e50",
          },
        ],
      },
      ...wheels.map(([w, deg]) => {
        const { centre, rot } = geo(deg);
        return { id: w, at: centre, parts: [{ id: `wheel-${w}`, part: "wheel-omni-58", rot }] };
      }),
      { id: "ball", at: [0, 0, 0], parts: [{ id: "sphere", part: "ball-ballbot" }] },
    ],
    joints: wheels.map(([w, deg, input]) => {
      const { centre, axle } = geo(deg);
      return {
        id: w,
        type: "revolute" as const,
        parent: "deck",
        child: w,
        anchor: centre,
        axis: axle,
        drive: { motor: `motor-${w}`, input },
      };
    }),
    sensors: [{ part: "imu1", kind: "imu", position: [0, 0.03, 0] }],
    battery: { part: "pack" },
  };
}

export const SAMPLE_ROBOTS = {
  ballOnPlate,
  bicycle,
  ballbot,
  cartPendulum,
  balanceBot,
  twoWheelCar,
  quadX250,
  twoDofArm,
  mecanumCar,
  kiwiDrive,
  tank,
} as const;
