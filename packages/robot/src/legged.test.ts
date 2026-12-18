import { describe, expect, it } from "vitest";
import {
  QUAD_GAITS,
  circleMeet,
  gaitFoot,
  hexapod,
  jansenLeg,
  jansenWalker,
  JANSEN,
  leg3Ik,
  legFk,
  legIk,
  ottoBiped,
  quadruped8,
  robotDog,
  robotMass,
  robotSpec,
  servoPulse,
  type P2,
} from "./index";

const dist = (a: P2, b: P2) => Math.hypot(a[0] - b[0], a[1] - b[1]);

describe("leg kinematics", () => {
  it("forward kinematics of a 2-joint leg, by hand", () => {
    // Straight down: the foot is l1 + l2 below the hip.
    expect(legFk(0.06, 0.068, 0, 0)).toEqual([0, -0.128]);
    // Hip 90° forward, knee −90°: femur along +x, tibia straight down again.
    const [x, y] = legFk(0.06, 0.068, 90, -90);
    expect(x).toBeCloseTo(0.06, 12);
    expect(y).toBeCloseTo(-0.068, 12);
  });

  it("inverse kinematics undoes forward kinematics, knee bent back", () => {
    for (const [x, y] of [
      [0, -0.1],
      [0.03, -0.09],
      [-0.035, -0.11],
      [0.05, -0.07],
    ] as P2[]) {
      const [hip, knee] = legIk(0.06, 0.068, x, y);
      expect(knee).toBeLessThanOrEqual(0);
      const [fx, fy] = legFk(0.06, 0.068, hip, knee);
      expect(fx).toBeCloseTo(x, 9);
      expect(fy).toBeCloseTo(y, 9);
    }
    // Law of cosines by hand: foot 100 mm straight below, l1 = 60, l2 = 68 mm.
    // cos(knee) = (0.1² − 0.06² − 0.068²) / (2·0.06·0.068) = 0.001776 / 0.00816 = 0.2176
    // → knee = −77.43°.
    expect(legIk(0.06, 0.068, 0, -0.1)[1]).toBeCloseTo(-77.43, 1);
  });

  it("out-of-reach targets are pulled onto the reach circle", () => {
    const [hip, knee] = legIk(0.06, 0.068, 0, -0.5);
    // Within 0.05° of straight (the reach is kept a hair inside l1 + l2).
    expect(hip).toBeCloseTo(0, 1);
    expect(knee).toBeCloseTo(0, 1);
  });

  it("3-joint inverse kinematics tilts the leg's plane toward the foot", () => {
    // Foot straight below: no abduction, the same angles as the 2-joint leg.
    expect(leg3Ik(0.06, 0.068, 0.02, -0.1, 0)).toEqual([0, ...legIk(0.06, 0.068, 0.02, -0.1)]);
    // Foot 100 mm down and 100 mm out: abduction 45°, and in the tilted plane the foot is
    // √2 · 100 = 141 mm away... out of reach (128 mm), so the leg points straight at it.
    const [abd, hip, knee] = leg3Ik(0.06, 0.068, 0, -0.1, 0.1);
    expect(abd).toBeCloseTo(45, 9);
    expect(hip).toBeCloseTo(0, 1);
    expect(knee).toBeCloseTo(0, 1);
    // Back to the foot point by hand: rotate the planar foot (x, −d) about x by the abduction.
    const [a2, h2, k2] = leg3Ik(0.06, 0.068, 0.01, -0.09, 0.03);
    const [px, py] = legFk(0.06, 0.068, h2, k2);
    const r = (a2 * Math.PI) / 180;
    expect(px).toBeCloseTo(0.01, 9);
    expect(-py * Math.cos(r)).toBeCloseTo(0.09, 9);
    expect(-py * Math.sin(r)).toBeCloseTo(0.03, 9);
  });

  it("servo pulses follow Servo.h's 544–2400 µs range", () => {
    expect(servoPulse(0)).toBe(544);
    expect(servoPulse(90)).toBe(1472);
    expect(servoPulse(180)).toBe(2400);
    expect(servoPulse(-10)).toBe(544);
  });
});

describe("gaits", () => {
  it("a foot is on the ground for the duty factor and moves back at constant speed", () => {
    let down = 0;
    for (let i = 0; i < 1000; i++) if (gaitFoot(i / 1000, 0, 0.75, 0.06, 0.02).stance) down++;
    expect(down).toBe(750);
    expect(gaitFoot(0, 0, 0.75, 0.06, 0.02).dx).toBeCloseTo(0.03, 12);
    expect(gaitFoot(0.375, 0, 0.75, 0.06, 0.02).dx).toBeCloseTo(0, 12);
    expect(gaitFoot(0.875, 0, 0.75, 0.06, 0.02).lift).toBeCloseTo(0.02, 12);
  });

  it("the crawl lifts one leg at a time; the trot lifts diagonal pairs", () => {
    for (let i = 0; i < 400; i++) {
      const t = i / 400;
      const crawl = QUAD_GAITS.crawl.phases.filter((p) => !gaitFoot(t, p, 0.75, 1, 1).stance);
      expect(crawl.length).toBeLessThanOrEqual(1);
      const trot = QUAD_GAITS.trot.phases.map((p) => gaitFoot(t, p, 0.5, 1, 1).stance);
      // lf with rh, rf with lh.
      expect(trot[0]).toBe(trot[3]);
      expect(trot[1]).toBe(trot[2]);
      expect(trot[0]).not.toBe(trot[1]);
    }
  });
});

describe("Jansen linkage", () => {
  it("every link keeps its length over the whole crank turn", () => {
    const J = JANSEN;
    for (let deg = 0; deg < 360; deg += 5) {
      const p = jansenLeg(deg);
      expect(dist(p.O, p.A)).toBeCloseTo(J.m, 9);
      expect(dist(p.A, p.C)).toBeCloseTo(J.j, 9);
      expect(dist(p.B, p.C)).toBeCloseTo(J.b, 9);
      expect(dist(p.B, p.E)).toBeCloseTo(J.d, 9);
      expect(dist(p.C, p.E)).toBeCloseTo(J.e, 9);
      expect(dist(p.A, p.D)).toBeCloseTo(J.k, 9);
      expect(dist(p.B, p.D)).toBeCloseTo(J.c, 9);
      expect(dist(p.E, p.F)).toBeCloseTo(J.f, 9);
      expect(dist(p.D, p.F)).toBeCloseTo(J.g, 9);
      expect(dist(p.F, p.G)).toBeCloseTo(J.h, 9);
      expect(dist(p.D, p.G)).toBeCloseTo(J.i, 9);
    }
  });

  it("the foot traces a flat stroke and lifts on the way back", () => {
    const feet = Array.from({ length: 360 }, (_, d) => jansenLeg(d).G);
    const low = Math.min(...feet.map((g) => g[1]));
    const high = Math.max(...feet.map((g) => g[1]));
    // Jansen's loop: about 20 units of lift, ~40% of the turn within 1 unit of the bottom.
    expect(high - low).toBeGreaterThan(15);
    expect(high - low).toBeLessThan(25);
    expect(feet.filter((g) => g[1] < low + 1).length).toBeGreaterThan(130);
    // The flat stroke spans about 37 units from front to back.
    const flat = feet.filter((g) => g[1] < low + 1).map((g) => g[0]);
    expect(Math.max(...flat) - Math.min(...flat)).toBeGreaterThan(30);
    // The branch is continuous: no joint jumps between 1° steps.
    for (let d = 0; d < 360; d++) expect(dist(jansenLeg(d).G, jansenLeg(d + 1).G)).toBeLessThan(2);
  });

  it("circles that do not meet give undefined", () => {
    expect(circleMeet([0, 0], 1, [5, 0], 1)).toBeUndefined();
    const [a, b] = circleMeet([0, 0], 5, [8, 0], 5)!;
    expect(a).toEqual([4, 3]);
    expect(b).toEqual([4, -3]);
  });
});

describe("legged sample robots", () => {
  const samples = { ottoBiped, quadruped8, robotDog, hexapod, jansenWalker };

  it.each(Object.entries(samples))("%s is a valid RobotSpec", (_, build) => {
    expect(() => robotSpec.parse(build())).not.toThrow();
  });

  it("masses add up from the catalog", () => {
    // L3: body 80 g, Uno 25, PCA9685 9, LiPo 65, 8 × SG90 9, 8 × segment 12, 4 × tip 3 = 383 g.
    expect(robotMass(quadruped8()).mass).toBeCloseTo(
      0.08 + 0.025 + 0.009 + 0.065 + 8 * 0.009 + 8 * 0.012 + 4 * 0.003,
      9,
    );
    // L1: head 60 g, Nano 7, 4 × AA 110, 4 × SG90 9, 2 × leg 8, 2 × foot 12 = 253 g.
    expect(robotMass(ottoBiped()).mass).toBeCloseTo(
      0.06 + 0.007 + 0.11 + 4 * 0.009 + 2 * 0.008 + 2 * 0.012,
      9,
    );
    // Centres of mass sit on the centre line (left and right mirror each other).
    for (const b of Object.values(samples))
      expect(Math.abs(robotMass(b()).com[2])).toBeLessThan(0.005);
  });

  it("every leg servo listens to its own PCA9685 channel", () => {
    for (const b of [quadruped8, robotDog, hexapod]) {
      const inputs = robotSpec.parse(b()).joints.map((j) => j.drive?.input);
      expect(new Set(inputs).size).toBe(inputs.length);
      for (const i of inputs) expect(i).toMatch(/^pca1:\d+$/);
    }
    expect(robotSpec.parse(robotDog()).joints).toHaveLength(12);
    expect(robotSpec.parse(hexapod()).joints).toHaveLength(12);
  });

  it("a second parent joint must say it closes a loop", () => {
    const w = robotSpec.parse(jansenWalker());
    expect(w.joints.filter((j) => j.loop)).toHaveLength(24);
    const broken = { ...w, joints: w.joints.map((j) => ({ ...j, loop: false })) };
    expect(robotSpec.safeParse(broken).success).toBe(false);
  });
});
