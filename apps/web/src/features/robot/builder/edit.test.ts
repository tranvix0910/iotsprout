import { robotMass, robotSpec, twoWheelCar } from "@iotsprout/robot";
import { runHeadless } from "@iotsprout/world";
import { describe, expect, it } from "vitest";
import {
  addPart,
  emptyRobot,
  movePart,
  removePart,
  rotatePart,
  setJoint,
  snapPosition,
  snapsOf,
  stats,
  withBattery,
} from "./edit";
import { buildCar } from "./fixtures";

describe("Robot Builder edits", () => {
  it("snaps parts onto snap points and gives wheels on a motor shaft a driven joint", () => {
    const { robot, plate, mL } = buildCar();
    expect(robotSpec.safeParse(robot).success).toBe(true);
    expect(robot.bodies).toHaveLength(3);
    expect(robot.joints.map((j) => [j.type, j.drive?.motor, j.drive?.input])).toEqual([
      ["revolute", mL, "l298n1:A"],
      ["revolute", "motor2", "l298n1:B"],
    ]);
    // The left motor sits on the plate's motor-left point; its shaft is where the wheel turns.
    const point = snapPosition(robot, plate, "motor-left")!;
    expect(point[1]).toBeCloseTo(-0.0015, 6);
    const shaft = snapPosition(robot, mL, "shaft-left")!;
    expect(robot.joints[0]!.anchor).toEqual(shaft);
    expect(snapsOf(robot, plate).find((s) => s.id === "motor-left")!.used).toBe(true);
    expect(snapsOf(robot, plate).find((s) => s.id === "front")!.used).toBe(false);
    expect(robot.battery).toEqual({ part: "pack1" });
  });

  it("weighs about the same as the hand-built W1 car", () => {
    const built = robotMass(buildCar().robot).mass;
    // The sample also carries an Uno (25 g); the builder car has none yet.
    const sample = robotMass(twoWheelCar()).mass - 0.025;
    expect(built).toBeCloseTo(sample, 3);
  });

  it("drives forward when both channels get the same duty", async () => {
    const { robot } = buildCar();
    const w = await runHeadless({
      robot,
      world: { version: 1, floor: { kind: "flat", size: [6, 6] } },
      ms: 1000,
      inputs: [
        { step: 0, id: "l298n1:A", value: 0.8 },
        { step: 0, id: "l298n1:B", value: 0.8 },
      ],
    });
    const t = w.chassis.translation();
    // About 0.55 m/s at 80% duty; heading stays straight.
    expect(t.x).toBeGreaterThan(0.3);
    expect(Math.abs(t.z)).toBeLessThan(0.05);
    w.free();
  });

  it("moves, rotates, re-joints and removes parts", () => {
    let { robot } = buildCar();
    const { plate, mL } = buildCar();
    ({ robot } = addPart(robot, { part: "sensor-hcsr04", at: [0.1, 0.02, 0] }));
    robot = movePart(robot, "sensor1", [0.11, 0.02, 0]);
    expect(robot.bodies[0]!.parts.find((p) => p.id === "sensor1")!.at).toEqual([0.11, 0.02, 0]);
    robot = rotatePart(robot, "sensor1", 1, 90);
    robot = rotatePart(robot, "sensor1", 1, 180);
    expect(robot.bodies[0]!.parts.find((p) => p.id === "sensor1")!.rot[1]).toBe(-90);
    robot = setJoint(robot, "axle1", { limits: [-30, 30] });
    expect(robot.joints[0]!.limits).toEqual([-30, 30]);
    // Removing the left motor drops its wheel body and joint.
    const less = removePart(robot, mL);
    expect(less.bodies).toHaveLength(2);
    expect(less.joints).toHaveLength(1);
    // Removing the plate drops everything snapped onto it.
    const bare = removePart(robot, plate);
    expect(bare.bodies.map((b) => b.parts.map((p) => p.id))).toEqual([["sensor1"]]);
    expect(bare.joints).toEqual([]);
    expect(bare.battery).toBeUndefined();
    expect(() => addPart(robot, { part: "nope" })).toThrow("Unknown part");
    expect(() => addPart(robot, { part: "wheel-65", onto: { part: plate, snap: "x" } })).toThrow(
      "no snap point",
    );
  });

  it("stats: mass, run time, and a thrust-to-weight warning below 2", () => {
    const car = stats(buildCar().robot);
    expect(car.mode).toBe("drive");
    expect(car.minutes).toBeGreaterThan(10);
    expect(car.lowThrust).toBe(false);
    // A heavy frame on four small motors: thrust-to-weight under 2.
    let r = emptyRobot("Heavy quad");
    r = addPart(r, { part: "frame-quad-x-250" }).robot;
    for (const [x, z] of [
      [0.09, -0.09],
      [0.09, 0.09],
      [-0.09, -0.09],
      [-0.09, 0.09],
    ] as const) {
      let m: string;
      ({ robot: r, id: m } = addPart(r, { part: "motor-2205", at: [x, 0.002, z] }));
      ({ robot: r } = addPart(r, { part: "prop-5045", onto: { part: m, snap: "prop" } }));
    }
    ({ robot: r } = addPart(r, { part: "battery-lipo-4s-1500", at: [0, 0.02, 0] }));
    const light = stats(withBattery(r));
    expect(light.mode).toBe("hover");
    expect(light.lowThrust).toBe(false);
    for (let i = 0; i < 12; i++)
      ({ robot: r } = addPart(r, { part: "battery-lipo-4s-1500", at: [0, 0.05 + i * 0.03, 0] }));
    const heavy = stats(withBattery(r));
    expect(heavy.thrustToWeight).toBeLessThan(2);
    expect(heavy.lowThrust).toBe(true);
  });
});
