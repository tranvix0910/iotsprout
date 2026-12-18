import { describe, expect, it } from "vitest";
import { AIR } from "./catalog/air";
import { GRIPPERS, LINEAR, SERVOS, STEPPERS, STRUCTURE } from "./catalog/actuators";
import { CHASSIS, MOTORS, WHEELS } from "./catalog/ground";
import { ELECTRONICS, MOUNTS, POWER } from "./catalog/power";
import { WATER } from "./catalog/water";
import { CATEGORIES, MECH_PARTS } from "./catalog";
import { bounds, geometryMass, isConvex, primitiveBounds, volume } from "./geometry";
import { principalAxes } from "./math";

const ALL = [
  ...CHASSIS,
  ...WHEELS,
  ...MOTORS,
  ...SERVOS,
  ...STEPPERS,
  ...STRUCTURE,
  ...GRIPPERS,
  ...LINEAR,
  ...AIR,
  ...WATER,
  ...POWER,
  ...ELECTRONICS,
  ...MOUNTS,
];

describe("Catalog", () => {
  it("has unique ids, all in MECH_PARTS", () => {
    expect(new Set(ALL.map((p) => p.id)).size).toBe(ALL.length);
    expect(Object.keys(MECH_PARTS).length).toBe(ALL.length);
  });

  // One geometry test per part: the renderer and the colliders read the same primitives.
  describe.each(ALL.map((p) => [p.id, p] as const))("%s", (_, p) => {
    it("has a valid procedural geometry with mass, size and snap points", () => {
      expect(CATEGORIES).toContain(p.category);
      expect(p.name.length).toBeGreaterThan(0);
      expect(p.source.length).toBeGreaterThan(0);
      expect(p.mass).toBeGreaterThan(0);
      expect(p.mass).toBeLessThan(5);
      expect(p.geometry.length).toBeGreaterThan(0);
      // Something to collide with and something to carry the mass.
      expect(p.geometry.some((g) => g.collide)).toBe(true);
      expect(p.geometry.some((g) => g.weight > 0 && volume(g) > 0)).toBe(true);
      for (const g of p.geometry) {
        expect(volume(g)).toBeGreaterThan(0);
        if (g.shape === "extrude")
          expect(isConvex(g.points), "convex for Rapier's hull").toBe(true);
      }

      // size is the bounds of the geometry, and a part is between 1 mm and 1.5 m.
      const b = bounds(p.geometry);
      for (let i = 0; i < 3; i++) {
        expect(p.size[i]).toBeCloseTo(b.max[i]! - b.min[i]!, 5);
        expect(p.size[i]).toBeGreaterThan(0.0005);
        expect(p.size[i]).toBeLessThan(1.5);
      }

      // Mass properties: total mass, CoM inside the bounds, inertia positive definite and
      // obeying the triangle inequality (I_a + I_b ≥ I_c) of any real body.
      const mp = geometryMass(p.geometry, p.mass);
      expect(mp.mass).toBeCloseTo(p.mass, 12);
      for (let i = 0; i < 3; i++) {
        expect(mp.com[i]).toBeGreaterThanOrEqual(b.min[i]! - 1e-9);
        expect(mp.com[i]).toBeLessThanOrEqual(b.max[i]! + 1e-9);
      }
      const { values } = principalAxes(mp.inertia);
      const [a, c, d] = values;
      for (const v of values) expect(v).toBeGreaterThan(0);
      expect(a + c).toBeGreaterThanOrEqual(d * (1 - 1e-6));
      expect(a + d).toBeGreaterThanOrEqual(c * (1 - 1e-6));
      expect(c + d).toBeGreaterThanOrEqual(a * (1 - 1e-6));

      // Snap points: unique ids, unit normals, on or near the part (within 2 cm of its bounds).
      expect(new Set(p.snaps.map((s) => s.id)).size).toBe(p.snaps.length);
      for (const s of p.snaps) {
        expect(Math.hypot(...s.normal)).toBeCloseTo(1, 6);
        for (let i = 0; i < 3; i++) {
          expect(s.at[i]).toBeGreaterThanOrEqual(b.min[i]! - 0.02);
          expect(s.at[i]).toBeLessThanOrEqual(b.max[i]! + 0.02);
        }
      }
    });
  });

  it("gives each kind of part the data its force model needs", () => {
    for (const p of ALL) {
      if (p.category === "servo") expect(p.servo, p.id).toBeDefined();
      if (p.category === "stepper") expect(p.stepper, p.id).toBeDefined();
      if (p.category === "motor") expect(p.motor, p.id).toBeDefined();
      if (p.category === "power") expect(p.battery, p.id).toBeDefined();
      if (p.category === "wheel" && !p.id.startsWith("ball-")) expect(p.wheel, p.id).toBeDefined();
      if (p.wheel) {
        // The wheel data matches the drawn tyre.
        const tyre = p.geometry[0]!;
        const r = (primitiveBounds(tyre).max[1]! - primitiveBounds(tyre).min[1]!) / 2;
        if (p.wheel.kind !== "track" && p.wheel.kind !== "caster")
          expect(r, p.id).toBeCloseTo(p.wheel.radius, 6);
      }
      if (p.motor) {
        expect(p.motor.noLoadSpeed).toBeGreaterThan(0);
        expect(p.motor.stallTorque).toBeGreaterThan(0);
      }
      if (p.servo) expect(p.servo.maxPulseUs).toBeGreaterThan(p.servo.minPulseUs);
      if (p.prop) expect(p.prop.diameter).toBeGreaterThan(0.02);
    }
  });

  it("matches datasheet masses of the common parts", () => {
    expect(MECH_PARTS["servo-sg90"]!.mass).toBe(0.009);
    expect(MECH_PARTS["motor-tt"]!.motor!.stallTorque).toBeCloseTo(0.0784532, 6); // 0.8 kgf·cm
    expect(MECH_PARTS["battery-18650"]!.battery!.capacity).toBe(2500);
    // A 25 mm steel ball: 7850 kg/m³ × (4/3)π(0.0125)³.
    expect(MECH_PARTS["ball-steel-25"]!.mass).toBeCloseTo(
      7850 * (4 / 3) * Math.PI * 0.0125 ** 3,
      3,
    );
  });

  // Plan section 3: every robot, drone and vehicle can be built from catalog parts.
  const PLAN: Record<string, string[]> = {
    W1: ["chassis-2wd", "motor-tt", "wheel-65", "caster-ball", "battery-aa-4", "driver-l298n"],
    W2: ["chassis-4wd", "motor-tt", "wheel-65", "battery-18650-2s"],
    W3: ["chassis-ackermann", "servo-mg90s", "motor-tt", "wheel-rc-65"],
    W4: ["chassis-race", "motor-hub-rc540", "esc-30a", "wheel-rc-110", "servo-mg996r"],
    W5: ["chassis-4wd", "wheel-mecanum-60-left", "wheel-mecanum-60-right", "motor-jga25"],
    W6: ["chassis-round", "wheel-omni-58", "motor-n20"],
    W7: ["chassis-tank", "track-200", "motor-jga25"],
    W8: ["chassis-rover", "link-120", "motor-n20", "wheel-rover-80", "servo-mg90s"],
    W9: ["chassis-balance", "motor-jga25", "wheel-85", "module-mpu6050", "sensor-encoder"],
    W10: ["ball-ballbot", "wheel-omni-58", "motor-jga25"],
    W11: ["chassis-ackermann", "chassis-trailer", "hitch-ball", "wheel-rc-65"],
    W12: ["chassis-round", "sensor-bumper", "sensor-ir-obstacle", "caster-swivel"],
    W13: ["chassis-2wd", "sensor-rfid", "wheel-mecanum-60-left"],
    W14: ["chassis-sumo", "motor-n20", "wheel-43", "sensor-line-5"],
    W15: ["chassis-bike", "fork-bike", "wheel-bike-70", "servo-sg90"],
    A1: ["sensor-line-5", "sensor-qtr8"],
    A2: ["sensor-hcsr04", "mount-sensor-servo"],
    A3: ["sensor-tof"],
    A7: ["sensor-gps", "sensor-compass", "mount-gps-mast"],
    A8: ["sensor-lidar-360"],
    A9: ["sensor-camera"],
    A10: ["sensor-color"],
    L1: ["body-biped-otto", "servo-sg90", "foot-biped"],
    L2: ["bracket-servo-u", "bracket-servo-l", "servo-mg996r", "driver-pca9685", "foot-biped"],
    L3: ["body-quadruped", "servo-sg90", "leg-segment", "leg-tip"],
    L4: ["body-quadruped", "servo-mg90s", "leg-segment", "module-mpu6050"],
    L5: ["body-hexapod", "servo-mg90s", "leg-segment", "leg-tip"],
    L6: ["link-jansen", "motor-tt"],
    R1: ["plate-pan-tilt", "bracket-sg90", "servo-sg90"],
    R2: ["base-turntable", "servo-mg996r", "link-120", "link-80"],
    R3: ["gripper-parallel", "gripper-claw-sg90", "servo-ds3218", "horn-disc"],
    R4: ["axis-leadscrew-100", "stepper-nema17", "link-120"],
    R5: ["axis-plotter-200", "stepper-nema17", "head-pen"],
    R6: ["frame-gantry", "spindle-cnc", "head-laser", "axis-leadscrew-100"],
    R7: ["frame-gantry", "head-hotend", "axis-belt-300"],
    R8: ["arm-delta", "effector-delta", "servo-mg996r"],
    R9: ["conveyor-500", "pusher-servo", "sensor-color"],
    R10: ["plate-pan-tilt", "launcher-flywheel"],
    R11: ["cart-rail", "rail-cart-1m", "pendulum-rod"],
    R12: ["plate-ball", "ball-steel-25", "horn-arm"],
    R13: ["stepper-28byj48", "gripper-parallel"],
    D1: ["rig-gimbal", "motor-2212", "prop-1045"],
    D2: ["envelope-blimp", "motor-1104", "prop-3020"],
    D3: [
      "frame-quad-x-250",
      "frame-quad-plus-250",
      "motor-2205",
      "prop-5045",
      "prop-5045-ccw",
      "esc-4in1",
      "battery-lipo-4s-1500",
    ],
    D4: [
      "frame-quad-450",
      "motor-2212",
      "prop-1045",
      "prop-1045-ccw",
      "sensor-gps",
      "battery-lipo-3s-2200",
    ],
    D5: ["frame-tri", "servo-mg90s"],
    D6: ["frame-hexa-550", "frame-octo-650", "motor-2306"],
    D7: ["frame-coax", "motor-2306"],
    D8: ["fuselage-heli-450", "rotor-head-450", "rotor-tail-450"],
    D9: [
      "fuselage-plane",
      "wing-1000",
      "tail-h-stab",
      "tail-v-fin",
      "surface-aileron",
      "surface-elevator",
      "surface-rudder",
    ],
    D10: ["wing-flying-800", "surface-elevon"],
    D11: ["wing-vtol-1200", "fuselage-plane"],
    D12: ["release-payload"],
    S1: ["hull-catamaran-600", "thruster-mini"],
    S2: ["hull-mono-500", "rudder-boat"],
    S3: ["hull-catamaran-600", "sensor-gps", "sensor-compass"],
    S4: ["hull-sail-650", "keel-bulb", "sail-rig", "servo-sail-winch", "sensor-wind"],
    S5: ["hull-rov", "thruster-t200", "sensor-depth", "ballast-200", "float-foam"],
    S6: ["body-fish", "fin-tail"],
    X1: ["skirt-suction", "fan-ducted-64"],
    X2: ["clamp-cable"],
    X3: ["shell-sphere", "pendulum-sphere-drive"],
    X4: ["segment-snake", "driver-pca9685"],
    X5: ["arm-forearm", "cuff-exo", "sensor-emg", "sensor-fsr", "sensor-loadcell"],
    X6: ["palm-hand", "finger-segment", "sensor-emg"],
    power: ["battery-18650", "battery-lipo-1s-500", "battery-lipo-2s-1000", "battery-nimh-7"],
    boards: ["board-uno", "board-nano", "board-mega", "board-pico", "board-esp32", "driver-tb6612"],
  };
  it.each(Object.entries(PLAN))("covers %s", (_, ids) => {
    for (const id of ids) expect(MECH_PARTS[id], id).toBeDefined();
  });
});
