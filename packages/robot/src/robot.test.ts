import { describe, expect, it } from "vitest";
import {
  ROBOT_SPEC_VERSION,
  SAMPLE_ROBOTS,
  combine,
  geometryMass,
  hoverCurrent,
  linkedCircuitIds,
  migrateRobotSpec,
  parseRobotSpec,
  performance,
  placeParts,
  primitive,
  principal,
  propThrust,
  robotMass,
  robotSpec,
  rotate,
  type RobotSpecInput,
  type RobotSpecV1,
} from "./index";

const P = (g: object) => primitive.parse(g);
const diagOf = (m: number[]) => [m[0], m[4], m[8]];

describe("geometry mass properties (textbook formulas)", () => {
  it("box: m(b² + c²)/12", () => {
    const mp = geometryMass([P({ shape: "box", size: [0.2, 0.1, 0.4] })], 3);
    expect(diagOf(mp.inertia)[0]).toBeCloseTo((3 * (0.01 + 0.16)) / 12, 12);
    expect(diagOf(mp.inertia)[1]).toBeCloseTo((3 * (0.04 + 0.16)) / 12, 12);
    expect(diagOf(mp.inertia)[2]).toBeCloseTo((3 * (0.04 + 0.01)) / 12, 12);
  });

  it("cylinder along y: mr²/2 axial, m(3r² + h²)/12 across; rotation moves the axis", () => {
    const c = geometryMass([P({ shape: "cylinder", radius: 0.1, height: 0.3 })], 2);
    expect(c.inertia[4]).toBeCloseTo(0.01, 12);
    expect(c.inertia[0]).toBeCloseTo((2 * (0.03 + 0.09)) / 12, 12);
    const z = geometryMass(
      [P({ shape: "cylinder", radius: 0.1, height: 0.3, rot: [90, 0, 0] })],
      2,
    );
    expect(z.inertia[8]).toBeCloseTo(0.01, 12);
    expect(z.inertia[4]).toBeCloseTo(0.02, 12);
  });

  it("sphere 2mr²/5, cone CoM a quarter height above the base", () => {
    expect(geometryMass([P({ shape: "sphere", radius: 0.5 })], 4).inertia[0]).toBeCloseTo(0.4, 12);
    const cone = geometryMass([P({ shape: "cone", radius: 0.1, height: 0.4 })], 1);
    expect(cone.com[1]).toBeCloseTo(-0.1, 12); // base at −0.2, CoM at −0.2 + 0.4/4
    expect(cone.inertia[4]).toBeCloseTo(0.003, 12); // 3mr²/10
  });

  it("an extruded square matches the box; a right triangle has its centroid at a third", () => {
    const sq = geometryMass(
      [
        P({
          shape: "extrude",
          points: [
            [-0.1, -0.2],
            [0.1, -0.2],
            [0.1, 0.2],
            [-0.1, 0.2],
          ],
          height: 0.05,
        }),
      ],
      2,
    );
    const bx = geometryMass([P({ shape: "box", size: [0.2, 0.05, 0.4] })], 2);
    for (let i = 0; i < 9; i++) expect(sq.inertia[i]).toBeCloseTo(bx.inertia[i]!, 12);
    const tri = geometryMass(
      [
        P({
          shape: "extrude",
          points: [
            [0, 0],
            [0.3, 0],
            [0, 0.3],
          ],
          height: 0.01,
        }),
      ],
      1,
    );
    expect(tri.com[0]).toBeCloseTo(0.1, 12);
    expect(tri.com[2]).toBeCloseTo(0.1, 12);
    // A right triangle with legs a along +x and +z: ∫xz dm about the centroid is −m·a²/36,
    // so the tensor entry I_xz = −∫xz dm = +m·a²/36.
    expect(tri.inertia[2]).toBeCloseTo((1 * 0.3 * 0.3) / 36, 12);
    // Principal axes diagonalise it.
    const pr = principal(
      P({
        shape: "extrude",
        points: [
          [0, 0],
          [0.3, 0],
          [0, 0.3],
        ],
        height: 0.01,
      }),
      1,
    );
    expect(pr.principal[0] + pr.principal[2]).toBeCloseTo(tri.inertia[0]! + tri.inertia[8]!, 12);
  });

  it("parallel-axis theorem: two point-like spheres a distance d apart", () => {
    const a = geometryMass([P({ shape: "sphere", radius: 1e-4, at: [0.5, 0, 0] })], 1);
    const b = geometryMass([P({ shape: "sphere", radius: 1e-4, at: [-0.5, 0, 0] })], 1);
    const both = combine([a, b]);
    expect(both.com).toEqual([0, 0, 0]);
    expect(both.inertia[4]).toBeCloseTo(0.5, 6); // 2 × 1 kg × 0.5²
  });
});

describe("RobotSpec", () => {
  it.each(Object.entries(SAMPLE_ROBOTS))("%s round-trips through save and load", (_, make) => {
    const spec = robotSpec.parse(make());
    const saved = JSON.stringify(spec);
    const loaded = parseRobotSpec(JSON.parse(saved));
    expect(loaded).toEqual(spec);
    expect(JSON.stringify(loaded)).toBe(saved);
    expect(robotMass(loaded)).toEqual(robotMass(spec));
  });

  it("links robot parts to circuit parts by id", () => {
    const car = SAMPLE_ROBOTS.twoWheelCar();
    expect(linkedCircuitIds(car).sort()).toEqual(["l298n1", "m1", "m2"]);
    const left = robotSpec.parse(car).bodies[0]!.parts.find((p) => p.id === "motorL")!;
    expect(left.link).toEqual({ motor: "m1", driver: "l298n1", channel: "A" });
  });

  it("rejects bad robots with a readable path", () => {
    const base = SAMPLE_ROBOTS.twoWheelCar();
    const bad = (change: (r: RobotSpecInput) => void) => {
      const r = structuredClone(base);
      change(r);
      const res = robotSpec.safeParse(r);
      expect(res.success).toBe(false);
      return res.error!.issues.map((i) => `${i.path.join(".")}: ${i.message}`);
    };
    expect(bad((r) => (r.bodies[0]!.parts![0]!.part = "flux-capacitor"))).toContain(
      'bodies.0.parts.0.part: Unknown part "flux-capacitor"',
    );
    expect(bad((r) => (r.joints![0]!.child = "nowhere"))).toContain(
      'joints.0.child: Unknown body "nowhere"',
    );
    expect(bad((r) => (r.joints![1]!.child = "left"))).toContain(
      'joints.1.child: Body "left" already has a parent joint',
    );
    expect(bad((r) => (r.joints![0]!.drive = { motor: "pack" }))).toContain(
      'joints.0.drive.motor: "battery-aa-4" is not a motor, servo or stepper',
    );
    expect(bad((r) => (r.battery = { part: "uno" }))).toContain(
      'battery.part: "uno" is not a battery part',
    );
    expect(bad((r) => (r.bodies[1]!.id = "chassis"))[0]).toMatch(/Duplicate body id/);
    expect(bad((r) => (r.version = 3 as 2))).toHaveLength(1);
    expect(
      bad((r) => (r.bodies = Array.from({ length: 65 }, (_, i) => ({ id: `b${i}` }))))[0],
    ).toMatch(/64/);
    expect(bad((r) => (r.bodies[0]!.at = [NaN, 0, 0]))).toHaveLength(1);
    expect(
      bad((r) => (r.bodies[0]!.parts![1]!.mount = { to: "plate", onto: "nope", snap: "top" })),
    ).toContain('bodies.0.parts.1.mount.onto: "plate" has no snap point "nope"');
  });
});

describe("snap mounts", () => {
  it("puts snap points together with their normals facing", () => {
    const spec = robotSpec.parse({
      version: ROBOT_SPEC_VERSION,
      bodies: [
        {
          id: "b",
          parts: [
            { id: "plate", part: "chassis-2wd", at: [0, 0.1, 0] },
            // The servo's base (normal −y) on the plate's top (normal +y).
            { id: "s", part: "servo-sg90", mount: { to: "plate", onto: "top", snap: "base" } },
            // A horn on the servo's horn, and a link on the horn's face.
            { id: "h", part: "horn-disc", mount: { to: "s", onto: "horn", snap: "hub" } },
            // A sensor on the plate's front, turned so its lens faces forward.
            { id: "u", part: "sensor-hcsr04", mount: { to: "plate", onto: "front", snap: "back" } },
          ],
        },
      ],
    });
    const at = Object.fromEntries(placeParts(spec).map((p) => [p.instance.id, p]));
    // Plate top at y = 0.1 + 0.0015; SG90 base 11.25 mm below its origin.
    expect(at.s!.at[1]).toBeCloseTo(0.1015 + 0.01125, 9);
    // Horn hub sits on the servo horn point (x + 5.7 mm, y + 11.25 + 2.7 mm); horn centre 1 mm above.
    expect(at.h!.at[0]).toBeCloseTo(0.0057, 9);
    expect(at.h!.at[1]).toBeCloseTo(0.1015 + 0.01125 + 0.01395 + 0.001, 9);
    // HC-SR04 back on the plate front at x = 0.105: its centre 7.5 mm further out, lens facing +x.
    expect(at.u!.at[0]).toBeCloseTo(0.105 + 0.0075, 9);
    const lens = rotate(at.u!.rot, [1, 0, 0]);
    expect(lens[0]).toBeCloseTo(1, 9);
  });

  it("flips a part to face the other way", () => {
    // A servo mounted by its base under the plate's bottom-facing snap hangs upside down.
    const spec = robotSpec.parse({
      version: ROBOT_SPEC_VERSION,
      bodies: [
        {
          id: "b",
          parts: [
            { id: "plate", part: "chassis-2wd" },
            { id: "s", part: "servo-sg90", mount: { to: "plate", onto: "caster", snap: "base" } },
          ],
        },
      ],
    });
    const s = placeParts(spec).find((p) => p.instance.id === "s")!;
    expect(rotate(s.rot, [0, 1, 0])[1]).toBeCloseTo(-1, 9);
    expect(s.at[1]).toBeCloseTo(-0.0015 - 0.01125, 9);
  });

  it("reports a mount cycle", () => {
    const bodies = [
      {
        id: "b",
        parts: [
          { id: "a", part: "horn-disc", mount: { to: "c", onto: "face", snap: "hub" } },
          { id: "c", part: "horn-disc", mount: { to: "a", onto: "face", snap: "hub" } },
        ],
      },
    ];
    // Refused by the schema, so a saved project cannot hold one.
    const r = robotSpec.safeParse({ version: ROBOT_SPEC_VERSION, bodies });
    expect(r.success).toBe(false);
    expect(r.error?.issues.map((i) => i.message)).toContain('Mount cycle through part "a"');
  });
});

describe("migration from the provisional v1 spec", () => {
  const v1: RobotSpecV1 = {
    version: 1,
    chassis: { size: [0.2, 0.03, 0.12], mass: 0.4 },
    wheels: [
      {
        id: "left",
        position: [0.04, -0.01, -0.075],
        radius: 0.0325,
        width: 0.026,
        mass: 0.03,
        motor: {
          actuator: "left",
          params: { ratedVolts: 6, noLoadSpeed: 20.9, stallTorque: 0.078, stallCurrent: 1.5 },
        },
      },
    ],
    casters: [{ id: "caster", position: [-0.07, -0.0325, 0], radius: 0.01 }],
    battery: { chemistry: "nimh", cells: 4, capacity: 2000, internalResistance: 1 },
    sensors: [{ part: "sonar1", kind: "sonar", position: [0.1, 0.02, 0] }],
  };

  it("upgrades to the current version with the same mass and drive", () => {
    const r = parseRobotSpec(v1);
    expect(r.version).toBe(ROBOT_SPEC_VERSION);
    expect(r.bodies.map((b) => b.id)).toEqual(["chassis", "left"]);
    expect(r.joints[0]).toMatchObject({
      type: "revolute",
      parent: "chassis",
      child: "left",
      axis: [0, 0, -1],
    });
    expect(r.joints[0]!.drive).toMatchObject({ input: "left" });
    expect(robotMass(r).mass).toBeCloseTo(0.4 + 0.005 + 0.03, 12);
    expect(r.battery?.params?.cells).toBe(4);
    expect(r.sensors).toEqual([
      { part: "sonar1", kind: "sonar", position: [0.1, 0.02, 0], yaw: 0, pitch: 0, noise: 1 },
    ]);
    // A current spec passes through untouched; unknown input is left for the schema to reject.
    const car = robotSpec.parse(SAMPLE_ROBOTS.twoWheelCar());
    expect(migrateRobotSpec(car)).toBe(car);
    expect(() => parseRobotSpec({ version: 99 })).toThrow();
    expect(() => parseRobotSpec({ version: 1, chassis: { size: [-1, 1, 1], mass: 1 } })).toThrow();
  });
});

describe("propulsion estimates", () => {
  const prop = { diameter: 0.254, pitch: 0.114, ct: 0.11, cp: 0.045 };
  it("caps current at the motor limit", () => {
    const capped = propThrust({ kv: 2000, maxCurrent: 10, resistance: 0.1 }, prop, 11.1);
    expect(capped.current).toBe(10);
    // At the cap, shaft power equals 10 A × 11.1 V × 0.8.
    expect(0.045 * 1.225 * capped.rps ** 3 * 0.254 ** 5).toBeCloseTo(88.8, 6);
  });

  it("hover current grows as thrust^1.5", () => {
    const a = hoverCurrent(2, prop, 11.1),
      b = hoverCurrent(8, prop, 11.1);
    expect(b / a).toBeCloseTo(8, 9);
  });

  it("an overweight quad warns below thrust-to-weight 2", () => {
    const q = SAMPLE_ROBOTS.quadX250();
    q.bodies[0]!.custom = [{ shape: "box", size: [0.1, 0.1, 0.1], mass: 1.2 }];
    expect(performance(q).thrustToWeight).toBeLessThan(2);
  });
});
