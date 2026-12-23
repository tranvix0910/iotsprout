/**
 * The balancing robots of T15.18 that need more than a wheel model: W10 ballbot (omni wheels
 * driving a free ball), W15 self-balancing bicycle (steering into the fall on knife-edge
 * wheels) and R12 ball on plate (servos tilting a plate under a loose ball, read by the touch
 * panel mount). Each runs with a small controller written in TypeScript: the reference gains
 * hold it, a badly tuned controller lets it fall. The lessons grade the same robots with
 * compiled sketches (content/courses/balance-control).
 */
import { beforeAll, describe, expect, it } from "vitest";
import { ballOnPlate, ballbot, bicycle, robotSpec } from "@iotsprout/robot";
import { runHeadless } from "../lockstep";
import { rotate, type Quat } from "../math";
import { initPhysics } from "../rapier";
import { sensorPlugin } from "../sensors/bridge";
import type { World, WorldPlugin } from "../world";

beforeAll(() => initPhysics());

const clamp = (v: number) => Math.max(-1, Math.min(1, v));
const conj = (q: Quat): Quat => ({ x: -q.x, y: -q.y, z: -q.z, w: q.w });
const tilt = (w: World) => {
  const up = rotate(w.chassis.rotation(), { x: 0, y: 1, z: 0 });
  return (Math.acos(Math.min(1, up.y)) * 180) / Math.PI;
};
/** Servo pulse for an angle from centre, degrees (Servo.h's 544–2400 µs over 180°). */
const pulse = (deg: number) => 1472 + (Math.max(-30, Math.min(30, deg)) * (2400 - 544)) / 180;
const floor = (size: number) => ({
  version: 1 as const,
  floor: { kind: "flat" as const, size: [size, size] as [number, number] },
});

describe("W10 ballbot", () => {
  const spec = robotSpec.parse(ballbot());
  /** Lean loops (forward and sideways) mixed into the three wheels along their axles. */
  const controller = (kp: number, kd: number, kv: number, worst: { deg: number }): WorldPlugin => {
    let ex = 0,
      ez = 0;
    return {
      name: "ballbot-pd",
      beforeStep(w) {
        if (w.steps % 5) return;
        const q = w.chassis.rotation();
        const up = rotate(conj(q), { x: 0, y: 1, z: 0 });
        const om = rotate(conj(q), w.chassis.angvel());
        const dx = -(kp * -up.x + kd * -om.z) + kv * ex;
        const dz = -(kp * -up.z + kd * om.x) + kv * ez;
        ex += (dx - ex) * 0.02;
        ez += (dz - ez) * 0.02;
        // The ball must turn about (dz, 0, −dx) in the body frame: each wheel's share is that
        // vector along its axle.
        for (const j of spec.joints)
          w.setInput(j.drive!.input!, clamp(j.axis[0] * dz - j.axis[2] * dx));
        if (w.steps > 300) worst.deg = Math.max(worst.deg, tilt(w));
      },
    };
  };

  it("stands on its ball for 10 s with the reference gains, on the ball's own top", async () => {
    const worst = { deg: 0 };
    const w = await runHeadless({
      robot: ballbot(),
      world: floor(8),
      ms: 10_000,
      plugins: [controller(8, 0.6, 2, worst)],
    });
    expect(worst.deg).toBeLessThan(2);
    // Deck 135 mm above the ball's centre, the ball on the floor: still standing.
    expect(w.chassis.translation().y).toBeGreaterThan(0.22);
    expect(w.bodies.get("ball")!.translation().y).toBeCloseTo(0.1, 2);
  });

  it("falls off the ball with a weak lean loop, and without the loop at all", async () => {
    for (const kp of [0.3, 0]) {
      const worst = { deg: 0 };
      await runHeadless({
        robot: ballbot(),
        world: floor(8),
        ms: 6000,
        plugins: [controller(kp, 0.1, 0, worst)],
      });
      expect(worst.deg, `kp ${kp}`).toBeGreaterThan(45);
    }
  });

  it("rolls the ball, not the floor: wheels driving one way move the robot sideways", async () => {
    // Wheel 1 (the front wheel, its axle along x) alone rolls the ball about x: sideways (z).
    const w = await runHeadless({
      robot: ballbot(),
      world: floor(8),
      ms: 300,
      inputs: [{ step: 0, id: "drv1:A", value: 1 }],
    });
    const ball = w.bodies.get("ball")!;
    expect(Math.abs(ball.angvel().x)).toBeGreaterThan(Math.abs(ball.angvel().z) * 3);
    expect(Math.abs(ball.translation().z)).toBeGreaterThan(Math.abs(ball.translation().x));
  });
});

describe("W15 self-balancing bicycle", () => {
  /** Steering PD on the lean, with a heading loop that leans it back onto its course. */
  const controller = (kp: number, kd: number, kh: number, worst: { deg: number }): WorldPlugin => {
    let heading = 0;
    return {
      name: "bike-pd",
      beforeStep(w) {
        if (w.steps % 5) return;
        const q = w.chassis.rotation();
        const roll = Math.asin(-rotate(q, { x: 0, y: 0, z: 1 }).y); // right side down +
        const fwd = rotate(q, { x: 1, y: 0, z: 0 });
        const om = w.chassis.angvel();
        heading += om.y * 0.005;
        const rate = om.x * fwd.x + om.z * fwd.z;
        w.setInput("servo1", pulse((-(kp * (roll - kh * heading) + kd * rate) * 180) / Math.PI));
        w.setInput("tb1:A", 0.6);
        if (w.steps > 500) worst.deg = Math.max(worst.deg, (Math.abs(roll) * 180) / Math.PI);
      },
    };
  };

  it("falls onto a skid with no steering: a knife-edge wheel gives no support", async () => {
    const w = await runHeadless({
      robot: bicycle(),
      world: floor(40),
      // Checked once it has landed (about 0.6 s): later it circles on one skid, and whether
      // that turn finally rolls it over depends on millivolts of pack sag (chaotic).
      ms: 800,
      inputs: [{ step: 0, id: "tb1:A", value: 0.6 }],
    });
    // The skids hold it at about 15° (tan⁻¹ 16/60).
    expect(tilt(w)).toBeGreaterThan(12);
    expect(tilt(w)).toBeLessThan(18);
  });

  it("rides upright and straight for 10 s with the reference gains", async () => {
    const worst = { deg: 0 };
    const w = await runHeadless({
      robot: bicycle(),
      world: floor(40),
      ms: 10_000,
      plugins: [controller(6, 0.4, 0.3, worst)],
    });
    expect(worst.deg).toBeLessThan(5);
    const p = w.chassis.translation();
    expect(p.x).toBeGreaterThan(5);
    expect(Math.abs(p.z)).toBeLessThan(1);
  });

  it("falls with too little steering gain", async () => {
    const worst = { deg: 0 };
    await runHeadless({
      robot: bicycle(),
      world: floor(40),
      ms: 6000,
      plugins: [controller(0.3, 0, 0, worst)],
    });
    expect(worst.deg).toBeGreaterThan(12);
  });
});

describe("R12 ball on plate", () => {
  const table = (x: number, z: number) => ({
    ...floor(2),
    movables: [
      {
        id: "ball",
        shape: "sphere" as const,
        radius: 0.0125,
        mass: 0.064,
        position: [x, 0.171, z] as [number, number, number],
        color: "#d0d0d0",
        friction: 0.6,
      },
    ],
  });

  it("tilting the plate either way rolls the ball downhill", async () => {
    // servoX past centre lifts the +x edge: the ball rolls to −x, and the other way round.
    for (const [deg, sign] of [
      [5, -1],
      [-5, 1],
    ]) {
      const w = await runHeadless({
        robot: ballOnPlate(),
        world: table(0, 0),
        ms: 600,
        inputs: [{ step: 0, id: "servoX", value: pulse(deg!) }],
      });
      expect(w.bodies.get("ball")!.translation().x * sign!).toBeGreaterThan(0.03);
    }
  });

  it("the touch panel reads where the ball rests, in panel fractions", async () => {
    const panel = { x: 0, y: 0, touched: false };
    await runHeadless({
      robot: ballOnPlate(),
      world: table(0.05, 0.04),
      ms: 200,
      plugins: [sensorPlugin((p) => (p === "panel" ? panel : undefined))],
    });
    expect(panel.touched).toBe(true);
    // x along +x, y along −z, 0–1 across the 200 mm plate.
    expect(panel.x).toBeCloseTo(0.5 + 0.05 / 0.2, 1);
    expect(panel.y).toBeCloseTo(0.5 - 0.04 / 0.2, 1);
  });

  /** PD on the ball's position and speed, as the sketch does from the touch panel. */
  const controller = (kp: number, kd: number): WorldPlugin => ({
    name: "plate-pd",
    beforeStep(w) {
      if (w.steps % 20) return;
      const b = w.bodies.get("ball")!;
      const p = b.translation(),
        v = b.linvel();
      w.setInput("servoX", pulse(kp * p.x + kd * v.x));
      w.setInput("servoY", pulse(-(kp * p.z + kd * v.z)));
    },
  });

  it("a PD loop brings the ball to the centre; without damping it overshoots off the plate", async () => {
    const good = await runHeadless({
      robot: ballOnPlate(),
      world: table(0.06, 0.04),
      ms: 8000,
      plugins: [controller(300, 60)],
    });
    const p = good.bodies.get("ball")!.translation();
    expect(Math.hypot(p.x, p.z)).toBeLessThan(0.015);
    const undamped = await runHeadless({
      robot: ballOnPlate(),
      world: table(0.06, 0.04),
      ms: 8000,
      plugins: [controller(300, 0)],
    });
    expect(undamped.bodies.get("ball")!.translation().y).toBeLessThan(0.05); // on the floor
  });
});
