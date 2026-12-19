import {
  ARM2,
  ARM5,
  armServoAngles,
  ballTurret,
  BELT_LEAD,
  fk2,
  GRIPPER,
  gripperArm,
  ik2,
  miniCnc,
  panTilt,
  planarArm,
  PLOTTER,
  printer3d,
  scaraArm,
  sortingConveyor,
  xyPlotter,
  type RobotSpecInput,
} from "@iotsprout/robot";
import { beforeAll, describe, expect, it } from "vitest";
import { vacuumRange } from "./forces/launcher";
import { initPhysics } from "./rapier";
import { World } from "./world";
import type { WorldSpecInput } from "./worldSpec";

beforeAll(() => initPhysics());

const pulse = (deg: number) => 544 + (deg / 180) * (2400 - 544);
const floor = (extra: Partial<WorldSpecInput> = {}): WorldSpecInput => ({
  version: 1,
  floor: { kind: "flat", size: [3, 3] },
  ...extra,
});
const pos = (w: World, id: string) => w.bodies.get(id)!.translation();

/** Moves a stepper input from its current count to `to`, one step every `msPerStep`. */
function stepTo(w: World, input: string, to: number, msPerStep = 2) {
  let n = w.input(input);
  while (n !== to) {
    n += Math.sign(to - n);
    w.setInput(input, n);
    w.run(msPerStep);
  }
}

/** Sets servo inputs (degrees) and waits until they get there. */
function servos(w: World, angles: Record<string, number>, ms = 700) {
  for (const [id, a] of Object.entries(angles)) w.setInput(id, pulse(a));
  w.run(ms);
}

describe("fixed robots", () => {
  it("a fixed root does not move, even when its arm swings", () => {
    const w = new World(gripperArm(), floor());
    const base0 = { ...pos(w, "base") };
    servos(w, { servo1: 170, servo2: 30, servo3: 160 }, 1500);
    expect(pos(w, "base")).toEqual(base0);
    w.free();
  });
});

describe("prismatic drives", () => {
  it("a stepper on a GT2 belt axis moves 0.2 mm per full step", () => {
    const w = new World(xyPlotter(), floor());
    const x0 = pos(w, "x-carriage").x;
    stepTo(w, "drvX", 500);
    w.run(200);
    expect(pos(w, "x-carriage").x - x0).toBeCloseTo(500 * (BELT_LEAD / 200), 4);
    stepTo(w, "drvY", 100);
    w.run(200);
    expect(pos(w, "y-gantry").z - PLOTTER.home[1]).toBeCloseTo(100 * 0.0002, 4);
    w.free();
  });

  it("a lead-screw Z moves 0.04 mm per step and a servo rack follows its angle", () => {
    const w = new World(scaraArm(), floor());
    const y0 = pos(w, "palm").y;
    stepTo(w, "drvZ", 500);
    w.run(200);
    expect(y0 - pos(w, "palm").y).toBeCloseTo(0.02, 4);
    // Gripper: 100 mm per servo turn, so 20° closes each jaw 5.6 mm.
    const gap = () => pos(w, "jaw-r").z - pos(w, "jaw-l").z;
    const g0 = gap();
    servos(w, { servo3: 110 });
    expect(g0 - gap()).toBeCloseTo(2 * (GRIPPER.lead / 18), 3);
    w.free();
  });

  it("a stepper that pushes too hard on a prismatic joint's end stop loses steps", () => {
    const w = new World(scaraArm(), floor());
    // The Z joint stops at 0.1 m: 2500 steps. Ask for 3000.
    stepTo(w, "drvZ", 3000, 1);
    w.run(300);
    expect(pos(w, "quill").y).toBeGreaterThan(0.16 - 0.1 - 0.002);
    w.free();
  });
});

describe("arm kinematics in the sandbox", () => {
  it("R2: the tip goes where forward kinematics says, and IK reaches a point", () => {
    const w = new World(planarArm(), floor());
    const tip = () => {
      const b = w.bodies.get("fore")!;
      const t = b.translation(),
        q = b.rotation();
      const a = 2 * Math.atan2(q.z, q.w);
      return [t.x + ARM2.fore * Math.cos(a), t.y + ARM2.fore * Math.sin(a)] as const;
    };
    servos(w, { servo1: 60, servo2: 120 });
    // Shoulder 60 → θ1 = 90 − 30 = 60°... relative to rest: rest θ1 = 90°, θ2 = −90°.
    const t1 = ((90 + (60 - 90)) * Math.PI) / 180,
      t2 = ((-90 + (120 - 90)) * Math.PI) / 180;
    const [fx, fy] = fk2(ARM2.upper, ARM2.fore, t1, t2);
    const [x, y] = tip();
    expect(x).toBeCloseTo(fx, 2);
    expect(y - ARM2.shoulderY).toBeCloseTo(fy, 2);
    // IK to (0.15, 0.06) above the shoulder.
    const [a1, a2] = ik2(ARM2.upper, ARM2.fore, 0.15, 0.06)!;
    servos(
      w,
      {
        servo1: 90 + ((a1 - Math.PI / 2) * 180) / Math.PI,
        servo2: 90 + ((a2 + Math.PI / 2) * 180) / Math.PI,
      },
      1000,
    );
    const [ix, iy] = tip();
    expect(ix).toBeCloseTo(0.15, 2);
    expect(iy - ARM2.shoulderY).toBeCloseTo(0.06, 2);
    w.free();
  });

  it("R3: armServoAngles puts the gripper over a point, pointing down", () => {
    const w = new World(gripperArm(), floor());
    for (const [x, y, z] of [
      [0.14, 0.06, 0.05],
      [0.1, 0.1, -0.08],
    ] as const) {
      const a = armServoAngles(ARM5, GRIPPER.reach, x, y, z)!;
      servos(w, { servo1: a.base, servo2: a.shoulder, servo3: a.elbow, servo4: a.wrist }, 1500);
      const l = pos(w, "jaw-l"),
        r = pos(w, "jaw-r");
      expect((l.x + r.x) / 2).toBeCloseTo(x, 2);
      expect((l.y + r.y) / 2).toBeCloseTo(y, 2);
      expect((l.z + r.z) / 2).toBeCloseTo(z, 2);
    }
    w.free();
  });
});

/** The reference pick-and-place: R3 picks the cube at (0.15, z 0.06) and drops it in a box. */
export function pickWorld(): WorldSpecInput {
  return floor({
    movables: [
      {
        id: "cube",
        shape: "box",
        size: [0.025, 0.025, 0.025],
        position: [0.15, 0.0125, 0.06],
        mass: 0.01,
        color: "#d62828",
        friction: 0.8,
      },
    ],
    goals: [{ id: "box", center: [0.15, -0.08], halfSize: [0.035, 0.035] }],
  });
}

/**
 * The pick sequence as scripted inputs: straight-line moves of the jaws split into 5 mm steps
 * (each solved by IK), as the lesson's sketch does, so the jaws never sweep through the cube.
 */
export function pickAndPlace(w: World) {
  let at: [number, number, number] = [
    ARM5.fore,
    ARM5.shoulderY + ARM5.upper - ARM5.wrist - GRIPPER.reach,
    0,
  ];
  let grip: number = GRIPPER.open;
  const go = (to: [number, number, number], g = grip, settle = 300) => {
    const n = Math.max(
      1,
      Math.ceil(Math.hypot(to[0] - at[0], to[1] - at[1], to[2] - at[2]) / 0.005),
    );
    for (let i = 1; i <= n; i++) {
      const p = at.map((v, k) => v + ((to[k]! - v) * i) / n) as [number, number, number];
      const a = armServoAngles(ARM5, GRIPPER.reach, ...p)!;
      servos(w, { servo1: a.base, servo2: a.shoulder, servo3: a.elbow, servo4: a.wrist }, 40);
    }
    at = to;
    grip = g;
    servos(w, { servo5: g }, settle);
  };
  go([0.15, 0.06, 0.06]);
  go([0.15, 0.0145, 0.06]);
  go([0.15, 0.0145, 0.06], GRIPPER.closed, 500);
  go([0.15, 0.07, 0.06]);
  go([0.15, 0.07, -0.08]);
  go([0.15, 0.03, -0.08]);
  go([0.15, 0.03, -0.08], GRIPPER.open, 500);
  go([0.15, 0.07, -0.08]);
}

describe("gripping by friction", () => {
  it("the arm lifts the cube held only by friction at its jaws, and places it", () => {
    const w = new World(gripperArm(), pickWorld());
    pickAndPlace(w);
    const c = pos(w, "cube");
    expect(c.x).toBeCloseTo(0.15, 1);
    expect(Math.abs(c.z + 0.08)).toBeLessThan(0.035);
    expect(c.y).toBeLessThan(0.02);
    w.free();
  });

  it("with slippery jaws the cube slides out (friction is what holds it)", () => {
    const w = new World(gripperArm(), pickWorld());
    for (const id of ["jaw-l", "jaw-r"])
      for (const c of w.partColliders.get(id)!) c.setFriction(0.02);
    w.bodies.get("cube")!.collider(0).setFriction(0.02);
    pickAndPlace(w);
    expect(Math.abs(pos(w, "cube").z - 0.06)).toBeLessThan(0.03);
    w.free();
  });
});

const paper = {
  id: "paper",
  center: [0, 0] as [number, number],
  size: [0.297, 0.21] as [number, number],
  top: PLOTTER.bed,
  thickness: 0.002,
};

describe("tools", () => {
  it("the pen inks only while it is down, along the path the axes take", () => {
    const w = new World(xyPlotter(), floor({ sheets: [paper] }));
    w.run(300);
    stepTo(w, "drvX", 100);
    expect(w.marks[0]!.strokes).toEqual([]); // at rest the pen hovers
    servos(w, { servo1: PLOTTER.down }, 300);
    stepTo(w, "drvY", 100);
    servos(w, { servo1: PLOTTER.up }, 300);
    stepTo(w, "drvX", 200);
    const strokes = w.marks[0]!.strokes;
    expect(strokes).toHaveLength(1);
    const pts = strokes[0]!;
    const x = pts[0]!,
      z0 = pts[2]!,
      z1 = pts.at(-2)!;
    expect(x).toBeCloseTo(PLOTTER.home[0] + 100 * 0.0002, 3);
    expect(z1 - z0).toBeCloseTo(100 * 0.0002, 2);
    // Every point is on the paper's top face.
    for (let i = 1; i < pts.length; i += 4) expect(pts[i]).toBeCloseTo(PLOTTER.bed, 3);
    w.free();
  });

  it("the cutter marks only where the bit is below the workpiece's surface", () => {
    const w = new World(
      miniCnc(),
      floor({
        sheets: [
          {
            id: "wood",
            kind: "wood",
            center: [0, 0],
            size: [0.25, 0.25],
            top: 0.03,
            thickness: 0.02,
          },
        ],
      }),
    );
    stepTo(w, "drvZ", 200, 1); // 8 mm down: still 2 mm above
    stepTo(w, "drvX", 50, 1);
    expect(w.marks[0]!.strokes).toEqual([]);
    stepTo(w, "drvZ", 275, 1); // 1 mm deep
    stepTo(w, "drvX", 150, 1);
    const s = w.marks[0]!.strokes;
    expect(s.length).toBeGreaterThan(0);
    const last = s.at(-1)!;
    expect(last.at(-3)).toBeCloseTo(0.029, 3); // the groove floor
    w.free();
  });

  it("the nozzle lays filament while the extruder turns, layer on layer", () => {
    const w = new World(printer3d(), floor());
    const layer = (n: number) => {
      for (let i = 1; i <= 100; i++) {
        w.setInput("drvX", n % 2 ? 100 - i : i);
        if (i % 4 === 0) w.setInput("drvE", w.input("drvE") + 1);
        w.run(2);
      }
    };
    layer(0);
    w.run(100);
    stepTo(w, "drvZ", 5); // +0.2 mm
    layer(1);
    const s = w.marks[0]!.strokes;
    expect(s.length).toBe(2);
    expect(s[1]![1]! - s[0]![1]!).toBeCloseTo(0.0002, 4);
    w.free();
  });

  it("the laser dots the wall where the beam hits", () => {
    const w = new World(
      panTilt(),
      floor({ walls: [{ from: [1, -1], to: [1, 1], height: 0.6, thickness: 0.02 }] }),
    );
    w.run(20);
    const first = w.marks[0]!.strokes[0]!;
    expect(first[0]).toBeCloseTo(0.99, 3);
    servos(w, { servo1: 90 + 20 }, 600);
    const end = w.marks[0]!.strokes.at(-1)!;
    // Panning 20° moves the dot to z = −tan(20°) × 0.99 (positive pan turns +x toward −z).
    expect(end.at(-2)).toBeCloseTo(-Math.tan((20 * Math.PI) / 180) * 0.99, 2);
    w.free();
  });
});

describe("conveyor", () => {
  const block = (
    x: number,
    color = "#d62828",
  ): NonNullable<WorldSpecInput["movables"]>[number] => ({
    id: `b${x}`,
    shape: "box",
    size: [0.025, 0.025, 0.025],
    position: [x, 0.083, 0],
    mass: 0.01,
    color,
  });

  it("carries a block at the belt's speed after a slip of v²/(2μg)", () => {
    const w = new World(sortingConveyor(), floor({ movables: [block(-0.2)] }));
    w.run(200);
    w.setInput("l298n1:A", 0.5);
    // While it slips, friction alone speeds the block up: at most μ·g·t (0.7 × 9.81 × 10 ms).
    w.run(10);
    const early = w.bodies.get("b-0.2")!.linvel().x;
    expect(early).toBeLessThan(0.7 * 9.81 * 0.01 * 1.05);
    expect(early).toBeGreaterThan(0.7 * 9.81 * 0.01 * 0.7);
    w.run(1490);
    const v = w.bodies.get("b-0.2")!.linvel().x;
    // JGA25 at half of 12 V with almost no load: half its 29.3 rad/s no-load speed × 15 mm.
    expect(v).toBeCloseTo(0.5 * 29.32 * 0.015, 1);
    expect(w.beltSpeeds.get("belt")).toBeCloseTo(v, 2);
    expect(pos(w, "b-0.2").x).toBeGreaterThan(-0.05);
    w.free();
  });

  it("does not move a block while the belt is stopped, and the pusher sweeps it off", () => {
    const w = new World(sortingConveyor(), floor({ movables: [block(0.1)] }));
    w.run(500);
    expect(pos(w, "b0.1").x).toBeCloseTo(0.1, 3);
    servos(w, { servo1: 180 }, 800);
    expect(pos(w, "b0.1").z).toBeGreaterThan(0.05);
    w.free();
  });
});

describe("launcher", () => {
  it("fires a ball along a drag-shortened ballistic path", () => {
    const w = new World(ballTurret(), floor({ floor: { kind: "flat", size: [12, 12] } }));
    w.setInput("l298n1:A", 1);
    servos(w, { servo2: 90 + 30 }, 2000);
    w.setInput("servo3", 2000);
    w.run(2);
    const ball = w.bodies.get("launcher:ball1")!;
    const v = ball.linvel();
    const v0 = Math.hypot(v.x, v.y);
    // 0.5 × 1047 rad/s × 20 mm, less the energy the ball took from the wheels.
    expect(v0).toBeGreaterThan(8);
    expect(v0).toBeLessThan(10.5);
    expect((Math.atan2(v.y, v.x) * 180) / Math.PI).toBeCloseTo(30, 0);
    let landed = 0;
    for (let i = 0; i < 4000 && !landed; i++) {
      w.step();
      if (ball.translation().y < 0.025 && ball.linvel().y < 0) landed = ball.translation().x;
    }
    expect(landed).toBeGreaterThan(1);
    expect(landed).toBeLessThan(vacuumRange(v0, Math.PI / 6));
    // The other balls stay in the magazine until fed.
    expect(w.bodies.get("launcher:ball2")!.translation().y).toBeLessThan(-10);
    w.free();
  });
});

describe("replay", () => {
  it("a recorded machine run replays to the same trajectory", async () => {
    const { replay } = await import("./lockstep");
    const robot: RobotSpecInput = xyPlotter();
    const world = floor({ sheets: [paper] });
    const w = new World(robot, world);
    servos(w, { servo1: PLOTTER.down }, 200);
    stepTo(w, "drvX", 60);
    const again = await replay({ robot, world, ms: w.steps }, w.recording);
    expect(again.trajectoryHash).toBe(w.trajectoryHash);
    expect(again.marks[0]!.strokes).toEqual(w.marks[0]!.strokes);
    again.free();
    w.free();
  });
});
