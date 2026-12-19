import { describe, expect, it } from "vitest";
import {
  ARM2,
  ballTurret,
  bresenham,
  deltaIk,
  deltaRobot,
  DELTA,
  fk2,
  gripperArm,
  ik2,
  interpret,
  miniCnc,
  panTilt,
  parseRobotSpec,
  planarArm,
  printer3d,
  programSeconds,
  robotSpec,
  scaraArm,
  sortingConveyor,
  words,
  xyPlotter,
  ROBOT_SPEC_VERSION,
} from "./index";

describe("G-code interpreter", () => {
  it("splits words and drops comments", () => {
    expect([...words("g1 x10.5 Y-2 (go) ; rest")]).toEqual([
      ["G", [1]],
      ["X", [10.5]],
      ["Y", [-2]],
    ]);
  });

  it("draws a square with absolute moves, pen down by M3", () => {
    const p = interpret(
      ["G21 G90", "G0 X0 Y0", "M3", "G1 X20 F600", "G1 Y20", "G1 X0", "G1 Y0", "M5", "M2"].join(
        "\n",
      ),
    );
    expect(p.errors).toEqual([]);
    const draw = p.moves.filter((m) => m.tool);
    expect(draw.map((m) => [m.to.x, m.to.y])).toEqual([
      [20, 0],
      [20, 20],
      [0, 20],
      [0, 0],
    ]);
    // 80 mm at 600 mm/min = 8 s, plus the zero-length rapid.
    expect(programSeconds(p)).toBeCloseTo(8, 6);
  });

  it("relative moves, inches and G92", () => {
    const p = interpret("G20 G91\nG1 X1 Y1 F10\nG92 X0 Y0\nG90 G21\nG1 X5");
    expect(p.moves[0]!.to).toMatchObject({ x: 25.4, y: 25.4 });
    expect(p.moves[0]!.feed).toBeCloseTo(254, 9);
    expect(p.moves.at(-1)!.from).toMatchObject({ x: 0, y: 0 });
    expect(p.moves.at(-1)!.to).toMatchObject({ x: 5, y: 0 });
  });

  it("splits arcs into chords on the circle, in the right direction", () => {
    // A counter-clockwise half circle of radius 10 from (10, 0) to (−10, 0) around the origin.
    const p = interpret("G0 X10 Y0\nG3 X-10 Y0 I-10 J0 F100", { arcSegment: 1 });
    const arc = p.moves.slice(1);
    expect(arc.length).toBe(Math.ceil(Math.PI * 10));
    for (const m of arc) expect(Math.hypot(m.to.x, m.to.y)).toBeCloseTo(10, 6);
    // Counter-clockwise goes through +y first.
    expect(arc[Math.floor(arc.length / 2)]!.to.y).toBeGreaterThan(9);
    const cw = interpret("G0 X10 Y0\nG2 X-10 Y0 I-10 J0").moves.slice(1);
    expect(cw[Math.floor(cw.length / 2)]!.to.y).toBeLessThan(-9);
  });

  it("reports unsupported codes and bad arcs, and stops at M2", () => {
    const p = interpret("G81 X1\nG0 X10\nG2 X0 Y5 I1 J0\nG1 Y3\nM2\nG1 X99");
    expect(p.errors.map((e) => e.line)).toEqual([1, 3]);
    expect(p.end.x).toBe(10);
    expect(p.moves.at(-1)!.to.y).toBe(3);
  });

  it("dwell, home and the extruder axis", () => {
    const p = interpret("G1 X10 E2 F600\nG4 P250\nG28", { home: { x: 0, y: 0, z: 5 } });
    expect(p.moves[0]!.to.e).toBe(2);
    expect(p.dwells).toEqual([{ after: 0, ms: 250 }]);
    expect(p.moves.at(-1)!.to).toMatchObject({ x: 0, y: 0, z: 5 });
  });

  it("Bresenham steps both axes so they arrive together", () => {
    const s = bresenham(5, -2);
    expect(s).toHaveLength(5);
    expect(s.at(-1)).toEqual([5, -2]);
    // Every step moves x by one; y never jumps.
    s.forEach(([x], i) => expect(x).toBe(i + 1));
    expect(bresenham(-1, 4).at(-1)).toEqual([-1, 4]);
    expect(bresenham(0, 0)).toEqual([]);
  });
});

describe("arm kinematics", () => {
  it("inverse kinematics undoes forward kinematics on both elbow branches", () => {
    for (const [x, y] of [
      [0.15, 0.05],
      [0.05, 0.18],
      [-0.1, 0.1],
    ] as const)
      for (const up of [true, false]) {
        const s = ik2(0.12, 0.1, x, y, up)!;
        const [px, py] = fk2(0.12, 0.1, ...s);
        expect(px).toBeCloseTo(x, 9);
        expect(py).toBeCloseTo(y, 9);
        expect(Math.sign(s[1])).toBe(up ? -1 : 1);
      }
    expect(ik2(0.12, 0.1, 0.3, 0)).toBeUndefined();
  });

  it("the R2 rest pose is the forward kinematics of 90° and −90°", () => {
    const [x, y] = fk2(ARM2.upper, ARM2.fore, Math.PI / 2, -Math.PI / 2);
    expect(x).toBeCloseTo(ARM2.fore, 12);
    expect(y).toBeCloseTo(ARM2.upper, 12);
  });

  it("delta inverse kinematics: the rest pose has level arms, and arms drop symmetrically", () => {
    const { base, effector, upper, lower, height } = DELTA;
    const reach = base + upper - effector;
    const restY = height - Math.sqrt(lower * lower - reach * reach);
    for (const a of deltaIk(DELTA, 0, restY, 0)!) expect(a).toBeCloseTo(0, 9);
    const low = deltaIk(DELTA, 0, restY - 0.03, 0)!;
    expect(low[0]).toBeGreaterThan(0);
    expect(low[1]).toBeCloseTo(low[0], 9);
    expect(low[2]).toBeCloseTo(low[0], 9);
    // Moving toward arm 1 (+x) lifts arm 1 and drops the others.
    const side = deltaIk(DELTA, 0.03, restY, 0)!;
    expect(side[0]).toBeLessThan(0);
    expect(side[1]).toBeGreaterThan(0);
    expect(deltaIk(DELTA, 0, -1, 0)).toBeUndefined();
  });
});

describe("arm and machine robots", () => {
  it("every builder gives a valid, fixed RobotSpec", () => {
    for (const make of [
      planarArm,
      gripperArm,
      panTilt,
      scaraArm,
      xyPlotter,
      miniCnc,
      printer3d,
      deltaRobot,
      sortingConveyor,
      ballTurret,
    ]) {
      const r = parseRobotSpec(make());
      expect(r.fixed, r.name).toBe(true);
    }
  });

  it("refuses an undriven-lead prismatic drive and a DC motor on a prismatic joint", () => {
    const base = {
      version: ROBOT_SPEC_VERSION,
      bodies: [
        {
          id: "a",
          parts: [
            { id: "m", part: "stepper-nema17" },
            { id: "dc", part: "motor-tt" },
          ],
        },
        { id: "b" },
      ],
    };
    const joint = (drive: object) => ({
      ...base,
      joints: [
        {
          id: "j",
          type: "prismatic",
          parent: "a",
          child: "b",
          anchor: [0, 0, 0],
          axis: [1, 0, 0],
          drive,
        },
      ],
    });
    expect(robotSpec.safeParse(joint({ motor: "m", lead: 0.04 })).success).toBe(true);
    expect(robotSpec.safeParse(joint({ motor: "m" })).error?.issues[0]?.message).toMatch(/lead/);
    expect(
      robotSpec.safeParse(joint({ motor: "dc", lead: 0.04 })).error?.issues[0]?.message,
    ).toMatch(/servo or stepper/);
    expect(
      robotSpec.safeParse({ ...base, tools: [{ part: "m" }] }).error?.issues[0]?.message,
    ).toMatch(/not a tool/);
  });
});
