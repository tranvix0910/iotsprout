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

export const SAMPLE_ROBOTS = { twoWheelCar, quadX250, twoDofArm } as const;
