import {
  MECH_PARTS,
  ROBOT_SPEC_VERSION,
  SAMPLE_ROBOTS,
  bodyMass,
  robotSpec,
  type RobotSpecInput,
} from "@iotsprout/robot";
import { beforeAll, describe, expect, it } from "vitest";
import { initPhysics } from "./rapier";
import { World } from "./world";

beforeAll(() => initPhysics());
const flat = { version: 1 as const };

describe("World from @iotsprout/robot specs", () => {
  it.each(Object.entries(SAMPLE_ROBOTS))(
    "%s: every Rapier body has the mass and centre of mass packages/robot computes",
    (_, make) => {
      const spec = robotSpec.parse(make());
      const w = new World(spec, flat);
      for (const b of spec.bodies) {
        const mp = bodyMass(spec, b.id);
        const body = w.bodies.get(b.id)!;
        expect(body.mass(), b.id).toBeCloseTo(mp.mass, 6);
        const com = body.localCom();
        // localCom is in the body frame, whose origin is the body's `at`.
        expect(com.x, b.id).toBeCloseTo(mp.com[0] - b.at[0], 6);
        expect(com.y, b.id).toBeCloseTo(mp.com[1] - b.at[1], 6);
        expect(com.z, b.id).toBeCloseTo(mp.com[2] - b.at[2], 6);
      }
      w.free();
    },
  );

  it("drives a servo joint to its commanded angle (2-DOF arm)", () => {
    const w = new World(SAMPLE_ROBOTS.twoDofArm(), flat);
    // The arm stands on the floor; hold the shoulder at 90° + 30° (pulse for 120° on 0–180°).
    const pulse = (deg: number) => 544 + (deg / 180) * (2400 - 544);
    w.setInput("shoulder", pulse(120));
    w.setInput("elbow", pulse(90));
    w.run(1500);
    const upper = w.bodies.get("upper")!.rotation();
    // Rotation about +z by 30°: q = (0, 0, sin 15°, cos 15°).
    expect(2 * Math.atan2(upper.z, upper.w) * (180 / Math.PI)).toBeCloseTo(30, 0);
    w.free();
  });

  it("rests every catalog part on the floor, so its colliders build in Rapier", () => {
    for (const id of Object.keys(MECH_PARTS)) {
      const spec: RobotSpecInput = {
        version: ROBOT_SPEC_VERSION,
        bodies: [{ id: "b", parts: [{ id: "p", part: id }] }],
      };
      const w = new World(spec, flat);
      expect(w.chassis.mass(), id).toBeCloseTo(MECH_PARTS[id]!.mass, 6);
      w.run(5);
      expect(Number.isFinite(w.chassis.translation().y), id).toBe(true);
      expect(w.chassis.translation().y, id).toBeGreaterThan(-0.01);
      w.free();
    }
  });
});
