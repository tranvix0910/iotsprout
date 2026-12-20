import type { Project } from "@iotsprout/circuit";
import {
  ballTurret,
  CNC,
  deltaRobot,
  gripperArm,
  miniCnc,
  panTilt,
  planarArm,
  PLOTTER,
  PRINTER,
  printer3d,
  robotSpec,
  scaraArm,
  sortingConveyor,
  xyPlotter,
  type RobotSpecInput,
} from "@iotsprout/robot";
import type { WorldSpecInput } from "@iotsprout/world/spec";
import {
  ARM_SKETCH,
  CNC_SKETCH,
  CHESS_SKETCH,
  CONVEYOR_SKETCH,
  DELTA_SKETCH,
  PAN_TILT_SKETCH,
  PLANAR_ARM_SKETCH,
  PLOTTER_SKETCH,
  PRINTER_SKETCH,
  SCARA_SKETCH,
  TURRET_SKETCH,
} from "./machineSketches";
import type { RobotExample, RobotProject } from "./samples";

/*
 * Starter projects of the arms and machines (T15.17), opened from their /robotics pages: the
 * circuit on the canvas (an Uno with servos on pins, A4988 drivers, a TCS34725, an L298N), the
 * robot from packages/robot, a sandbox and a sketch that does what the page promises.
 */

type Part = Project["parts"][number];
const part = (id: string, type: string, x: number, y: number, props: Part["props"] = {}): Part => ({
  id,
  type,
  x,
  y,
  rotation: 0,
  props,
});
let n = 0;
const wire = (from: string, to: string, color = "green") => {
  const ref = (s: string) => {
    const [p = "", pin = ""] = s.split(/:(.*)/s);
    return { part: p, pin };
  };
  return { id: `w${++n}`, from: ref(from), to: ref(to), color, points: [] };
};

/** Servos on board pins, powered from 5 V. */
function servoParts(pins: number[], x = 330): { parts: Part[]; wires: ReturnType<typeof wire>[] } {
  const parts: Part[] = [];
  const wires: ReturnType<typeof wire>[] = [];
  pins.forEach((pin, i) => {
    const id = `servo${i + 1}`;
    parts.push(part(id, "servo", x + (i % 3) * 190, Math.floor(i / 3) * 130 - 120));
    wires.push(
      wire(`${id}:PWM`, `uno:${pin}`),
      wire(`${id}:V+`, "uno:5V", "red"),
      wire(`${id}:GND`, "uno:GND.1", "black"),
    );
  });
  return { parts, wires };
}

/** An A4988 named `id` with STEP and DIR on the given pins, motor power from VIN. */
function a4988(id: string, step: number, dir: number, x: number, y: number) {
  return {
    parts: [part(id, "a4988", x, y, { stepsPerRev: 200 })],
    wires: [
      wire(`${id}:STEP`, `uno:${step}`),
      wire(`${id}:DIR`, `uno:${dir}`, "blue"),
      wire(`${id}:VDD`, "uno:5V", "red"),
      wire(`${id}:VMOT`, "uno:VIN", "red"),
      wire(`${id}:GND.1`, "uno:GND.2", "black"),
      wire(`${id}:GND.2`, "uno:GND.3", "black"),
      wire(`${id}:SLP`, `${id}:RST`, "white"),
    ],
  };
}

/**
 * The L298N with channel A on IN1 D8, IN2 D7 and ENA on `ena`. Servo.h takes over the Uno's
 * Timer1, which makes analogWrite on D9 and D10 stop working, so a project with servos puts
 * ENA on a Timer0 or Timer2 pin (D3, D5, D6, D11).
 */
const l298n = (ena: number) => ({
  parts: [part("l298n1", "l298n", 330, 200, { enaJumper: false, enbJumper: true })],
  wires: [
    wire("l298n1:ENA", `uno:${ena}`),
    wire("l298n1:IN1", "uno:8", "blue"),
    wire("l298n1:IN2", "uno:7", "orange"),
    wire("l298n1:12V", "uno:VIN", "red"),
    wire("l298n1:GND", "uno:GND.2", "black"),
  ],
});

function project(
  pieces: { parts: Part[]; wires: ReturnType<typeof wire>[] }[],
  code: string,
  robot: RobotSpecInput,
  world: WorldSpecInput,
): RobotProject {
  n = 0;
  const parts: Part[] = [part("uno", "arduino-uno", 0, 200)];
  const wires = [];
  for (const p of pieces) {
    parts.push(...p.parts);
    wires.push(...p.wires);
  }
  return {
    version: 1,
    board: "arduino-uno",
    parts,
    wires,
    code,
    robot: robotSpec.parse(robot),
    world,
  };
}

const flat = (name: string, extra: Partial<WorldSpecInput> = {}): WorldSpecInput => ({
  version: 1,
  name,
  floor: { kind: "flat", size: [1.6, 1.2], color: "#d6d3d1" },
  spawn: { position: [0, 0], heading: 0 },
  ...extra,
});

// ---------------------------------------------------------------------------------------------
// Sandboxes

/** R3: a table with a red cube to pick and a box to drop it in. */
export function pickTable(): WorldSpecInput {
  return flat("Pick-and-place table", {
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
    // The box: a low tray with walls around the goal zone.
    obstacles: [
      {
        shape: "box",
        size: [0.08, 0.012, 0.004],
        position: [0.15, 0.006, -0.042],
        color: "#8d6e63",
      },
      {
        shape: "box",
        size: [0.08, 0.012, 0.004],
        position: [0.15, 0.006, -0.118],
        color: "#8d6e63",
      },
      {
        shape: "box",
        size: [0.004, 0.012, 0.08],
        position: [0.112, 0.006, -0.08],
        color: "#8d6e63",
      },
      {
        shape: "box",
        size: [0.004, 0.012, 0.08],
        position: [0.188, 0.006, -0.08],
        color: "#8d6e63",
      },
    ],
    goals: [{ id: "box", center: [0.15, -0.08], halfSize: [0.035, 0.035], color: "#2563eb" }],
  });
}

/** R2: three target dots to touch (in the arm's x-y plane, drawn as markers). */
export function touchTargets(): WorldSpecInput {
  return flat("Three targets", {
    // Thin posts carry the targets the tip must touch: (150, 60), (80, 150), (180, -20) mm
    // from the shoulder, which is 60 mm above the floor.
    obstacles: [
      { id: "t1", shape: "sphere", radius: 0.006, position: [0.15, 0.12, -0.03], color: "#16a34a" },
      { id: "t2", shape: "sphere", radius: 0.006, position: [0.08, 0.21, -0.03], color: "#16a34a" },
      { id: "t3", shape: "sphere", radius: 0.006, position: [0.18, 0.04, -0.03], color: "#16a34a" },
    ],
  });
}

/** R1: a white wall 1 m in front of the pan-tilt. */
export function laserWall(): WorldSpecInput {
  return flat("Laser wall", {
    floor: { kind: "flat", size: [2.4, 1.6], color: "#d6d3d1" },
    walls: [
      { from: [1.01, -0.6], to: [1.01, 0.6], height: 0.6, thickness: 0.02, color: "#f5f5f4" },
    ],
  });
}

/** R5: a sheet of A4 paper on the plotter bed. */
export function plotterPaper(): WorldSpecInput {
  return flat("Plotter paper", {
    sheets: [
      {
        id: "paper",
        kind: "paper",
        // A4 landscape with its corner just past the pen's home.
        center: [PLOTTER.home[0] + 0.1485 - 0.005, PLOTTER.home[1] + 0.105 - 0.005],
        size: [0.297, 0.21],
        top: PLOTTER.bed,
        thickness: 0.002,
        color: "#fbfaf5",
      },
    ],
  });
}

/** R6: a 20 mm pine board under the spindle. */
export function cncWorkpiece(): WorldSpecInput {
  return flat("CNC workpiece", {
    sheets: [
      {
        id: "wood",
        kind: "wood",
        center: [CNC.tip[0] + 0.1, CNC.tip[1] + 0.1],
        size: [0.22, 0.22],
        top: CNC.top,
        thickness: 0.02,
        color: "#d9b382",
      },
    ],
  });
}

/** R7: the printer's build plate. */
export function buildPlate(): WorldSpecInput {
  return flat("Build plate", {
    sheets: [
      {
        id: "plate",
        kind: "plate",
        center: [PRINTER.tip[0] + 0.05, PRINTER.tip[1] + 0.05],
        size: [0.12, 0.12],
        top: PRINTER.plate,
        thickness: 0.004,
        color: "#30343b",
      },
    ],
  });
}

/** R9: red and blue blocks on the belt, a bin beside it. */
export function sortingLine(): WorldSpecInput {
  const block = (id: string, x: number, color: string) => ({
    id,
    shape: "box" as const,
    size: [0.025, 0.025, 0.025] as [number, number, number],
    position: [x, 0.0825, 0] as [number, number, number],
    mass: 0.01,
    color,
    friction: 0.6,
  });
  return flat("Sorting line", {
    // 11 cm apart (0.5 s at the belt's speed): the pusher is back before the blue one arrives.
    movables: [block("red1", -0.09, "#d62828"), block("blue1", -0.2, "#1d4ed8")],
    goals: [
      { id: "bin", center: [0.13, 0.11], halfSize: [0.07, 0.06], color: "#d62828" },
      { id: "end", center: [0.33, 0], halfSize: [0.08, 0.1], color: "#1d4ed8" },
    ],
    obstacles: [
      // The bin's walls on the floor beside the belt.
      { shape: "box", size: [0.14, 0.03, 0.004], position: [0.13, 0.015, 0.17], color: "#57534e" },
      { shape: "box", size: [0.004, 0.03, 0.1], position: [0.06, 0.015, 0.12], color: "#57534e" },
      { shape: "box", size: [0.004, 0.03, 0.1], position: [0.2, 0.015, 0.12], color: "#57534e" },
    ],
  });
}

/** R10: a target 2 m away on the floor. */
export function targetRange(): WorldSpecInput {
  return {
    version: 1,
    name: "Target range",
    floor: { kind: "flat", size: [5, 2], color: "#a3b18a" },
    spawn: { position: [-1, 0], heading: 0 },
    goals: [{ id: "target", center: [1, 0], radius: 0.3, color: "#d62828" }],
  };
}

/**
 * R13: the corner of a chess board in reach of the R3 arm (files c–f, ranks 1–4, 25 mm
 * squares, c1 at x 0.1, z −0.0375) with three white pawns and bishops on c1 and f1, as
 * 24 mm cylinders (oversized, to fit the 25 mm gripper; real pieces are about 20 mm). Recognition is scripted: the sketch knows where each piece stands.
 */
export function chessCorner(): WorldSpecInput {
  const square = (file: string, rank: number): [number, number] => [
    0.1 + (rank - 1) * 0.025,
    -0.0375 + (file.charCodeAt(0) - 99) * 0.025,
  ];
  const piece = (id: string, file: string, rank: number, h: number) => {
    const [x, z] = square(file, rank);
    return {
      id,
      shape: "cylinder" as const,
      // 24 mm wide: the gripper holds 25 mm parts, so small pieces would slip through.
      radius: 0.012,
      height: h,
      position: [x, h / 2, z] as [number, number, number],
      mass: 0.008,
      color: "#f5f0e1",
      friction: 0.8,
    };
  };
  const tiles = [];
  for (const f of ["c", "d", "e", "f"])
    for (let r = 1; r <= 4; r++)
      if ((f.charCodeAt(0) + r) % 2 === 0) {
        const [x, z] = square(f, r);
        tiles.push({
          points: [
            [x - 0.0125, z],
            [x + 0.0125, z],
          ] as [number, number][],
          width: 0.025,
          color: "#6b4f2a",
        });
      }
  const [ex, ez] = square("e", 4);
  return flat("Chess corner", {
    floor: { kind: "flat", size: [1.6, 1.2], color: "#e8d9b5", lines: tiles },
    // A position from an opening: the e-pawn to move, pawns on c2 and f2 (the jaws close
    // across the files, so a pawn right beside e2 would be squeezed too), bishops on c1, f1.
    movables: [
      piece("e2", "e", 2, 0.029),
      piece("c2", "c", 2, 0.029),
      piece("d3", "d", 3, 0.029),
      piece("c1", "c", 1, 0.034),
      piece("f1", "f", 1, 0.034),
    ],
    goals: [
      { id: "e4", center: [ex, ez], halfSize: [0.0125, 0.0125], color: "#16a34a" },
      { id: "c2-square", center: square("c", 2), halfSize: [0.0125, 0.0125], color: "#a8a29e" },
    ],
  });
}

// ---------------------------------------------------------------------------------------------
// Projects

export const armProject = () =>
  project([servoParts([3, 5, 6, 9, 10])], ARM_SKETCH, gripperArm(), pickTable());
export const planarArmProject = () =>
  project([servoParts([3, 5])], PLANAR_ARM_SKETCH, planarArm(), touchTargets());
export const panTiltProject = () =>
  project([servoParts([3, 5])], PAN_TILT_SKETCH, panTilt(), laserWall());
/**
 * R4: two 20 mm trays; the part starts on the left one (−z is the robot's left). Its top is
 * 40 mm up, clear of the jaws (80 mm) while the arm swings over it.
 */
export function scaraTrays(): WorldSpecInput {
  return flat("SCARA trays", {
    movables: [
      {
        id: "part",
        shape: "box",
        size: [0.02, 0.02, 0.02],
        position: [0.16, 0.03, -0.08],
        mass: 0.008,
        color: "#f59e0b",
        friction: 0.8,
      },
    ],
    obstacles: [
      { shape: "box", size: [0.07, 0.02, 0.07], position: [0.16, 0.01, -0.08], color: "#57534e" },
      { shape: "box", size: [0.07, 0.02, 0.07], position: [0.16, 0.01, 0.08], color: "#57534e" },
    ],
    goals: [{ id: "right", center: [0.16, 0.08], halfSize: [0.035, 0.035] }],
  });
}

export const scaraProject = () =>
  project(
    [servoParts([3, 5, 6, 9], 560), a4988("drvZ", 2, 4, 330, 40)],
    SCARA_SKETCH,
    scaraArm(),
    scaraTrays(),
  );
export const plotterProject = () =>
  project(
    [a4988("drvX", 2, 5, 330, -60), a4988("drvY", 3, 6, 520, -60), servoParts([9], 710)],
    PLOTTER_SKETCH,
    xyPlotter(),
    plotterPaper(),
  );
export const cncProject = () =>
  project(
    [a4988("drvX", 2, 5, 330, -60), a4988("drvY", 3, 6, 520, -60), a4988("drvZ", 4, 7, 710, -60)],
    CNC_SKETCH,
    miniCnc(),
    cncWorkpiece(),
  );
export const printerProject = () =>
  project(
    [
      a4988("drvX", 2, 5, 330, -60),
      a4988("drvY", 3, 6, 520, -60),
      a4988("drvZ", 4, 7, 710, -60),
      a4988("drvE", 12, 13, 900, -60),
    ],
    PRINTER_SKETCH,
    printer3d(),
    buildPlate(),
  );
/**
 * The circle the delta starter traces, as floor points [x, z] in metres: radius 30 mm around
 * the frame's axis. Its sketch's z points the other way from the world's (z = −30·sin a).
 */
export const DELTA_CIRCLE: [number, number][] = Array.from({ length: 36 }, (_, i) => {
  const a = (i * Math.PI) / 18;
  return [0.03 * Math.cos(a), 0.03 * Math.sin(a)];
});

export const deltaProject = () =>
  project([servoParts([3, 5, 6])], DELTA_SKETCH, deltaRobot(), flat("Delta workspace"));
export const conveyorProject = () =>
  project(
    [
      l298n(6),
      servoParts([5], 560),
      {
        parts: [part("color1", "tcs34725", 330, -80)],
        wires: [
          wire("color1:VCC", "uno:5V", "red"),
          wire("color1:GND", "uno:GND.1", "black"),
          wire("color1:SCL", "uno:A5", "blue"),
          wire("color1:SDA", "uno:A4"),
        ],
      },
    ],
    CONVEYOR_SKETCH,
    sortingConveyor(),
    sortingLine(),
  );
export const turretProject = () =>
  project([servoParts([3, 5, 6], 560), l298n(11)], TURRET_SKETCH, ballTurret(), targetRange());

export const chessProject = () =>
  project([servoParts([3, 5, 6, 9, 10])], CHESS_SKETCH, gripperArm(), chessCorner());

export const MACHINE_EXAMPLES: RobotExample[] = [
  {
    id: "robot-pan-tilt",
    title: "Robot: pan-tilt laser",
    summary: "Two servos aim a laser: draw a square with the dot on the wall.",
    project: panTiltProject(),
  },
  {
    id: "robot-arm-2dof",
    title: "Robot: 2-DOF arm",
    summary: "Touch three points with the arm's tip using inverse kinematics.",
    project: planarArmProject(),
  },
  {
    id: "robot-arm",
    title: "Robot: 5-servo arm with gripper",
    summary: "Pick a cube by friction and place it in a box, with inverse kinematics.",
    project: armProject(),
  },
  {
    id: "robot-chess",
    title: "Robot: chess robot",
    summary: "The 5-servo arm plays e2-e4 on a fixed board, knowing where every piece stands.",
    project: chessProject(),
  },
  {
    id: "robot-scara",
    title: "Robot: SCARA arm",
    summary: "Two servos in the horizontal plane and a lead-screw Z move a part between trays.",
    project: scaraProject(),
  },
  {
    id: "robot-plotter",
    title: "Robot: XY plotter",
    summary: "Two steppers and a pen lift draw a square and a star on paper.",
    project: plotterProject(),
  },
  {
    id: "robot-cnc",
    title: "Robot: mini CNC",
    summary: "A G-code program engraves letters into a wooden workpiece.",
    project: cncProject(),
  },
  {
    id: "robot-printer",
    title: "Robot: 3D printer",
    summary: "Four steppers print a small square tube, layer by layer.",
    project: printerProject(),
  },
  {
    id: "robot-delta",
    title: "Robot: delta robot",
    summary: "Three arms and closed chains move the effector around a circle.",
    project: deltaProject(),
  },
  {
    id: "robot-conveyor",
    title: "Robot: sorting conveyor",
    summary: "A colour sensor spots red blocks on the belt and a servo pushes them into a bin.",
    project: conveyorProject(),
  },
  {
    id: "robot-turret",
    title: "Robot: ball turret",
    summary: "Spin up the flywheels, aim and fire soft balls at a target 2 m away.",
    project: turretProject(),
  },
];
