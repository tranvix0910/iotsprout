import { ROBOT_SPEC_VERSION, type RobotSpecInput, type SensorMount } from "./spec";

/*
 * Competition robots (T15.25). W14, a mini sumo robot inside the class limits (10 × 10 cm,
 * 500 g): a 4 mm steel plate with a scoop, two N20 gear motors on top of the plate driving
 * 43 mm wheels through slots in its back half, a 2S LiPo, an Uno on a deck, an HC-SR04 looking
 * ahead for the opponent and a three-eye edge sensor bar under the nose that sees the ring's
 * white border. The plate rides low: the scoop's tip is 1 mm above the floor, so it gets under
 * an opponent. The motors listen to the L298N's channels A (left) and B (right), as on the
 * other cars. Mass 0.497 kg.
 *
 * Frames: +x forward, +y up, +z to the right; the robot spawns with its lowest collider on
 * the floor. The line race uses the W1 5-eye car (wheeled.ts) and the gate race the 450 quad
 * (drones.ts), so they are not repeated here.
 */

/**
 * Axle height above the plate centre. The scoop's tip is 12 mm below the plate centre; with
 * 21.5 mm wheels an axle 8.5 mm above it leaves the tip 1 mm off the floor.
 */
const AXLE_Y = 0.0085;
/**
 * Axle position along x: just behind the centre of mass, so the wheels carry most of the weight
 * (grip to push with) and the scoop's tip only skims the floor.
 */
const AXLE_X = 0;

export function sumoRobot(): RobotSpecInput {
  const wheelZ = 0.04;
  return {
    version: ROBOT_SPEC_VERSION,
    name: "Mini sumo robot",
    bodies: [
      {
        id: "chassis",
        parts: [
          { id: "plate", part: "chassis-sumo" },
          // N20s back to back across the plate, shafts outward (the left one turned to face −z).
          {
            id: "motorL",
            part: "motor-n20",
            at: [AXLE_X, AXLE_Y, -0.024],
            rot: [0, 90, 0],
            link: { motor: "m1", driver: "l298n1", channel: "A" },
          },
          {
            id: "motorR",
            part: "motor-n20",
            at: [AXLE_X, AXLE_Y, 0.024],
            rot: [0, -90, 0],
            link: { motor: "m2", driver: "l298n1", channel: "B" },
          },
          { id: "pack", part: "battery-lipo-2s-1000", at: [-0.028, 0.009, 0], rot: [0, 90, 0] },
          // On a deck above the motors (its stand-offs are not drawn).
          { id: "uno", part: "board-uno", at: [-0.005, 0.026, 0], rot: [0, 90, 0] },
          {
            id: "sonarMount",
            part: "sensor-hcsr04",
            at: [0.022, 0.016, 0],
            link: { sensor: "sonar1" },
          },
          {
            id: "edgeBar",
            part: "sensor-edge-3",
            at: [0.042, -0.004, 0],
            link: { sensor: "edge1" },
          },
        ],
      },
      { id: "left", at: [AXLE_X, AXLE_Y, -wheelZ], parts: [{ id: "wheelL", part: "wheel-43" }] },
      { id: "right", at: [AXLE_X, AXLE_Y, wheelZ], parts: [{ id: "wheelR", part: "wheel-43" }] },
    ],
    joints: [
      {
        id: "left",
        type: "revolute",
        parent: "chassis",
        child: "left",
        anchor: [AXLE_X, AXLE_Y, -wheelZ],
        axis: [0, 0, -1],
        drive: { motor: "motorL", input: "l298n1:A" },
      },
      {
        id: "right",
        type: "revolute",
        parent: "chassis",
        child: "right",
        anchor: [AXLE_X, AXLE_Y, wheelZ],
        axis: [0, 0, -1],
        drive: { motor: "motorR", input: "l298n1:B" },
      },
    ],
    sensors: [
      { part: "sonar1", kind: "sonar", position: [0.03, 0.016, 0] },
      // Three eyes 40 mm apart across the nose, looking down: OUT1 left, OUT2 centre, OUT3 right.
      {
        part: "edge1",
        kind: "line",
        position: [0.042, -0.007, 0],
        pitch: -90,
        eyes: 3,
        spacing: 0.04,
      },
    ] as SensorMount[],
    battery: { part: "pack" },
  };
}
