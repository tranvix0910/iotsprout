import { ROBOT_SPEC_VERSION, type RobotSpecInput } from "./spec";

/*
 * Machines and fixed robots (plan 3.4, T15.17), all bolted to the floor (`fixed: true`):
 *
 * - R5 XY plotter: two NEMA 17 on A4988s drive belt axes (40 mm per turn: a GT2 belt on a
 *   20-tooth pulley, so 0.2 mm per full step); an SG90 lifts the pen.
 * - R6 mini CNC: the plotter's X and Y plus a T8 lead-screw Z (8 mm per turn) and a spindle.
 * - R7 3D printer: X, Y and Z like the CNC and a fourth stepper, the extruder, on the hot end.
 * - R8 delta robot: three MG996R arms 120° apart and an effector that keeps its orientation.
 * - R9 sorting conveyor: a belt on a JGA25 gear motor, a TCS34725 colour sensor over the belt
 *   and an SG90 pusher.
 * - R10 turret: a pan-tilt on MG996R servos with a flywheel ball launcher and a feed servo.
 *
 * Machine frames: +x is the gantry's X axis, +z its Y axis (the plotter's "Y" is the world's z,
 * as on a sheet of paper seen from above with x right and z down). Steps from the drivers are
 * the joints' inputs ("drvX", "drvY", "drvZ", "drvE").
 */

type V = [number, number, number];

const alu = (size: V, at: V, color = "#b8bec6") => ({
  shape: "box" as const,
  size,
  at,
  color,
  mass: 2700 * size[0] * size[1] * size[2] * 0.3, // hollow 2020 extrusion: ~30% solid
});

/** A GT2 belt on a 20-tooth pulley: 40 mm per motor turn, 0.2 mm per full step. */
export const BELT_LEAD = 0.04;
/** A T8 lead screw: 8 mm per turn, 0.04 mm per full step. */
export const SCREW_LEAD = 0.008;

/** Plotter bed and travel, m: the paper's top face, and the pen's X and Y travel from home. */
export const PLOTTER = {
  bed: 0.012,
  /** Carriage home (both axes at 0 steps), [x, z]. */
  home: [-0.1, -0.1] as [number, number],
  /** Where the pen tip is at home, [x, z]: G-code (X, Y) mm lands at tip + (X, Y)/1000. */
  tip: [-0.1, -0.1] as [number, number],
  travel: 0.2,
  /** Pen-lift servo angles: write(UP) lifts the pen 1.5 mm, write(DOWN) puts it on the paper. */
  up: 60,
  down: 120,
} as const;

/** The X carriage and Y gantry shared by the plotter, CNC and printer. */
function gantry(name: string, beamY: number, home: [number, number], travel: number) {
  const [hx, hz] = home;
  return {
    frame: {
      id: "frame",
      parts: [
        {
          id: "x-motor",
          part: "stepper-nema17",
          at: [hx - 0.05, beamY, hz + travel + 0.06] as V,
          link: { driver: "drvX" },
        },
        {
          id: "y-motor",
          part: "stepper-nema17",
          at: [hx - 0.08, 0.035, hz - 0.03] as V,
          link: { driver: "drvY" },
        },
        {
          id: "y-axis",
          part: "axis-belt-300",
          at: [hx - 0.08, 0.012, hz - 0.03] as V,
          rot: [0, -90, 0] as V,
        },
        { id: "uno", part: "board-uno", at: [hx - 0.16, 0.002, hz + 0.1] as V },
      ],
      custom: [
        alu([travel + 0.24, 0.02, 0.02], [hx + travel / 2, 0.01, hz - 0.05]),
        alu([travel + 0.24, 0.02, 0.02], [hx + travel / 2, 0.01, hz + travel + 0.05]),
        alu([0.02, 0.02, travel + 0.12], [hx - 0.08, 0.01, hz + travel / 2]),
        alu([0.02, 0.02, travel + 0.12], [hx + travel + 0.08, 0.01, hz + travel / 2]),
      ],
    },
    // The Y gantry: a beam along x over the bed, carried on the frame's side rails.
    yBody: {
      id: "y-gantry",
      at: [hx, beamY, hz] as V,
      parts: [{ id: "x-axis", part: "axis-plotter-200", at: [-0.02, 0, 0] as V }],
      custom: [
        alu([0.02, beamY - 0.02, 0.02], [-0.06, -(beamY - 0.02) / 2, 0]),
        alu([0.02, beamY - 0.02, 0.02], [travel + 0.06, -(beamY - 0.02) / 2, 0]),
      ],
    },
    joints: [
      {
        id: "y",
        type: "prismatic" as const,
        parent: "frame",
        child: "y-gantry",
        anchor: [hx, beamY, hz] as V,
        axis: [0, 0, 1] as V,
        limits: [-0.002, travel + 0.002] as [number, number],
        drive: { motor: "y-motor", input: "drvY", lead: BELT_LEAD },
      },
    ],
    name,
  };
}

/**
 * R5: the XY plotter. Pen home is the paper's corner (−0.1, −0.1); positive X steps move the
 * pen to +x, positive Y steps to +z; 5 steps per mm. servo1 lifts the pen (write(60) up,
 * write(120) down); the pen tip is 2 mm above the paper when up.
 */
export function xyPlotter(): RobotSpecInput {
  const { bed, home, travel } = PLOTTER;
  const beamY = 0.07;
  const g = gantry("XY plotter", beamY, home, travel);
  const carriageY = beamY + 0.022;
  // Pen: the holder hangs on a 30 mm drop below the carriage; the tip (−0.05 below the holder
  // origin) rests on the paper when the lift is down.
  // At write(90) the tip hovers 0.5 mm over the paper; write(120) lowers it onto the paper,
  // where the lift's end stop holds it, and write(60) raises it to 1.5 mm.
  const tipDown = bed + 0.0005;
  const holderY = tipDown + 0.05;
  return {
    version: ROBOT_SPEC_VERSION,
    name: "XY plotter",
    fixed: true,
    bodies: [
      g.frame,
      g.yBody,
      {
        id: "x-carriage",
        at: [home[0], carriageY, home[1]],
        parts: [
          {
            id: "lift-servo",
            part: "servo-sg90",
            at: [-0.02, 0.0, 0.03],
            link: { motor: "servo1" },
          },
        ],
        custom: [
          alu([0.04, 0.01, 0.05], [0, 0, 0.0]),
          alu([0.01, carriageY - holderY + 0.01, 0.01], [-0.035, -(carriageY - holderY) / 2, 0]),
        ],
      },
      {
        id: "pen",
        at: [home[0] - 0.02, holderY, home[1]],
        parts: [{ id: "pen", part: "head-pen" }],
      },
    ],
    joints: [
      ...g.joints,
      {
        id: "x",
        type: "prismatic",
        parent: "y-gantry",
        child: "x-carriage",
        anchor: [home[0], carriageY, home[1]],
        axis: [1, 0, 0],
        limits: [-0.002, travel + 0.002],
        drive: { motor: "x-motor", input: "drvX", lead: BELT_LEAD },
      },
      // The pen lift: a servo-driven rack, 2 mm up at write(60), on the paper at write(120)
      // (lead 0.012 m per servo turn: 60° is 2 mm).
      {
        id: "lift",
        type: "prismatic",
        parent: "x-carriage",
        child: "pen",
        anchor: [home[0] - 0.02, holderY, home[1]],
        axis: [0, -1, 0],
        limits: [-0.003, 0.0005],
        drive: { motor: "lift-servo", input: "servo1", lead: 0.012 },
      },
    ],
    tools: [{ part: "pen" }],
  };
}

/** CNC bed and travel, m: the workpiece top, spindle home, travel and Z per step. */
export const CNC = {
  /** Top face of the wooden workpiece. */
  top: 0.03,
  home: [-0.1, -0.1] as [number, number],
  /** Where the bit is at home, [x, z]: the spindle hangs 50 mm toward +z of the carriage. */
  tip: [-0.1, -0.05] as [number, number],
  travel: 0.2,
  /** Z at 0 steps: the bit 10 mm above the workpiece; positive Z steps lower it. */
  clearance: 0.01,
} as const;

/**
 * R6: a mini CNC router. X and Y as the plotter; a T8 lead screw moves the spindle down for
 * positive drvZ steps (25 steps per mm). The bit starts 10 mm above the workpiece; at 250
 * steps it touches, past that it cuts.
 */
export function miniCnc(): RobotSpecInput {
  const { top, home, travel, clearance } = CNC;
  const beamY = 0.16;
  const g = gantry("Mini CNC", beamY, home, travel);
  const carriageY = beamY + 0.022;
  const bitTip = top + clearance;
  // spindle-cnc's bit snap is 0.06 below its origin.
  const spindleY = bitTip + 0.06;
  return {
    version: ROBOT_SPEC_VERSION,
    name: "Mini CNC",
    fixed: true,
    bodies: [
      g.frame,
      g.yBody,
      {
        id: "x-carriage",
        at: [home[0], carriageY, home[1]],
        parts: [
          { id: "z-motor", part: "stepper-nema17", at: [0, 0.04, 0.03], link: { driver: "drvZ" } },
          { id: "z-axis", part: "axis-leadscrew-100", at: [0.0, 0.06, 0.07], rot: [0, 0, -90] },
        ],
        custom: [alu([0.05, 0.012, 0.06], [0, 0, 0.0])],
      },
      {
        id: "spindle",
        at: [home[0], spindleY, home[1] + 0.05],
        parts: [{ id: "spindle", part: "spindle-cnc" }],
      },
    ],
    joints: [
      ...g.joints,
      {
        id: "x",
        type: "prismatic",
        parent: "y-gantry",
        child: "x-carriage",
        anchor: [home[0], carriageY, home[1]],
        axis: [1, 0, 0],
        limits: [-0.002, travel + 0.002],
        drive: { motor: "x-motor", input: "drvX", lead: BELT_LEAD },
      },
      {
        id: "z",
        type: "prismatic",
        parent: "x-carriage",
        child: "spindle",
        anchor: [home[0], spindleY, home[1] + 0.05],
        axis: [0, -1, 0],
        limits: [-0.001, 0.03],
        drive: { motor: "z-motor", input: "drvZ", lead: SCREW_LEAD },
      },
    ],
    tools: [{ part: "spindle" }],
  };
}

/** Printer bed and travel, m. Z at 0 steps puts the nozzle 0.2 mm over the plate (layer 1). */
export const PRINTER = {
  plate: 0.02,
  home: [-0.05, -0.05] as [number, number],
  /** Where the nozzle is at home, [x, z]: the hot end hangs 40 mm toward +z of the carriage. */
  tip: [-0.05, -0.01] as [number, number],
  travel: 0.1,
  firstLayer: 0.0002,
} as const;

/**
 * R7: the motion system of a 3D printer. X and Y belts, a Z lead screw that raises the nozzle
 * for positive drvZ steps (25 per mm), and the extruder stepper drvE: filament flows while its
 * step count increases. The nozzle starts one first layer (0.2 mm) over the plate.
 */
export function printer3d(): RobotSpecInput {
  const { plate, home, travel, firstLayer } = PRINTER;
  const beamY = 0.1;
  const g = gantry("3D printer", beamY, home, travel);
  const carriageY = beamY + 0.022;
  const nozzle = plate + firstLayer;
  // head-hotend's nozzle snap is 0.028 below its origin.
  const headY = nozzle + 0.028;
  return {
    version: ROBOT_SPEC_VERSION,
    name: "3D printer",
    fixed: true,
    bodies: [
      g.frame,
      g.yBody,
      {
        id: "x-carriage",
        at: [home[0], carriageY, home[1]],
        parts: [
          { id: "z-motor", part: "stepper-nema17", at: [0, 0.04, 0.03], link: { driver: "drvZ" } },
          {
            id: "e-motor",
            part: "stepper-28byj48",
            at: [0.04, 0.01, 0.03],
            link: { driver: "drvE" },
          },
        ],
        custom: [alu([0.05, 0.012, 0.06], [0, 0, 0])],
      },
      {
        id: "head",
        at: [home[0], headY, home[1] + 0.04],
        parts: [{ id: "hotend", part: "head-hotend" }],
      },
      // The extruder's drive gear: turns with the extruder steps, pushing filament.
      {
        id: "extruder",
        at: [home[0] + 0.04, carriageY + 0.03, home[1] + 0.03],
        custom: [
          {
            shape: "cylinder",
            radius: 0.005,
            height: 0.01,
            at: [0, 0, 0],
            color: "#c9a227",
            mass: 0.005,
          },
        ],
      },
    ],
    joints: [
      ...g.joints,
      {
        id: "x",
        type: "prismatic",
        parent: "y-gantry",
        child: "x-carriage",
        anchor: [home[0], carriageY, home[1]],
        axis: [1, 0, 0],
        limits: [-0.002, travel + 0.002],
        drive: { motor: "x-motor", input: "drvX", lead: BELT_LEAD },
      },
      {
        id: "z",
        type: "prismatic",
        parent: "x-carriage",
        child: "head",
        anchor: [home[0], headY, home[1] + 0.04],
        axis: [0, 1, 0],
        limits: [-0.0001, 0.06],
        drive: { motor: "z-motor", input: "drvZ", lead: SCREW_LEAD },
      },
      {
        id: "e",
        type: "revolute",
        parent: "x-carriage",
        child: "extruder",
        anchor: [home[0] + 0.04, carriageY + 0.03, home[1] + 0.03],
        axis: [0, 1, 0],
        drive: { motor: "e-motor", input: "drvE" },
      },
    ],
    tools: [{ part: "hotend", input: "drvE" }],
  };
}

/** Delta geometry, m: base radius, effector radius, upper arm, lower arm, base height. */
export const DELTA = {
  base: 0.07,
  effector: 0.03,
  upper: 0.08,
  lower: 0.18,
  height: 0.34,
} as const;

/**
 * R8: a delta robot hanging from a frame. servo1–servo3 swing three upper arms 0°, 120° and
 * 240° around +y; at write(90) each arm is horizontal, pointing outward, and positive angles
 * swing it down. Each lower arm is one rod with ball joints at both ends; the effector cannot
 * rotate (what the real parallelograms do), so the three arms fix its position alone. A laser
 * on the effector, pointing down, dots the floor under it: the trace of the effector's path.
 */
export function deltaRobot(): RobotSpecInput {
  const { base, effector, upper, lower, height } = DELTA;
  // Rest pose: arms level, effector below at the height the rods' length gives.
  const reach = base + upper - effector;
  const drop = Math.sqrt(lower * lower - reach * reach);
  const effY = height - drop;
  const bodies: RobotSpecInput["bodies"] = [
    {
      id: "frame",
      parts: [{ id: "uno", part: "board-uno", at: [-0.15, 0.002, 0] }],
      custom: [
        alu([0.3, 0.01, 0.3], [0, 0.005, 0], "#2c3e50"),
        ...[0, 120, 240].map((a) => {
          const r = (a * Math.PI) / 180;
          return alu(
            [0.02, height, 0.02],
            [0.13 * Math.cos(r + Math.PI / 3), height / 2, -0.13 * Math.sin(r + Math.PI / 3)],
          );
        }),
        alu([0.28, 0.008, 0.28], [0, height + 0.02, 0], "#7f8c8d"),
      ],
    },
    {
      id: "effector",
      at: [0, effY, 0],
      fixedRotation: true,
      parts: [
        { id: "effector", part: "effector-delta" },
        // A laser pointing down marks the floor under the effector, so its path can be graded.
        { id: "pointer", part: "head-laser", at: [0, -0.04, 0] },
      ],
      custom: [
        { shape: "sphere", radius: 0.006, at: [0, -0.008, 0], color: "#e74c3c", mass: 0.002 },
      ],
    },
  ];
  const joints: RobotSpecInput["joints"] = [];
  [0, 120, 240].forEach((a, i) => {
    const r = (a * Math.PI) / 180;
    const out: V = [Math.cos(r), 0, -Math.sin(r)];
    const hinge: V = [base * out[0], height, base * out[2]];
    const elbow: V = [(base + upper) * out[0], height, (base + upper) * out[2]];
    const foot: V = [effector * out[0], effY, effector * out[2]];
    const n = i + 1;
    bodies.push(
      {
        id: `arm${n}`,
        at: hinge,
        parts: [
          {
            id: `servo-${n}`,
            part: "servo-mg996r",
            at: [0, 0.02, 0],
            rot: [0, a, 0],
            link: { motor: `servo${n}` },
          },
        ],
        custom: [
          alu([upper, 0.006, 0.012], [(upper / 2) * out[0], 0, (upper / 2) * out[2]], "#2c3e50"),
        ].map((c) => ({ ...c, rot: [0, a, 0] as V, mass: 0.02 })),
      },
      {
        id: `rod${n}`,
        at: elbow,
        custom: [
          {
            shape: "cylinder",
            radius: 0.003,
            height: lower,
            at: [(foot[0] - elbow[0]) / 2, (foot[1] - elbow[1]) / 2, (foot[2] - elbow[2]) / 2],
            // A cylinder runs along y; tilt it from y toward the rod's direction.
            rot: [0, a, -(Math.atan2(reach, drop) * 180) / Math.PI],
            color: "#34495e",
            mass: 0.008,
          },
        ],
      },
    );
    // The hinge axis is tangent: positive about it swings the outward arm down.
    const axis: V = [-out[2], 0, out[0]];
    joints.push(
      {
        id: `arm${n}`,
        type: "revolute",
        parent: "frame",
        child: `arm${n}`,
        anchor: hinge,
        axis: [-axis[0], 0, -axis[2]],
        limits: [-60, 90],
        drive: { motor: `servo-${n}`, input: `servo${n}` },
      },
      { id: `elbow${n}`, type: "ball", parent: `arm${n}`, child: `rod${n}`, anchor: elbow },
      {
        id: `wrist${n}`,
        type: "ball",
        parent: `rod${n}`,
        child: "effector",
        anchor: foot,
        loop: true,
      },
    );
  });
  return {
    version: ROBOT_SPEC_VERSION,
    name: "Delta robot",
    fixed: true,
    bodies,
    joints,
    tools: [{ part: "pointer", range: 0.5 }],
  };
}

/** Conveyor layout, m: belt top, sensor and pusher x positions along the belt. */
export const CONVEYOR = { top: 0.07, sensorX: -0.05, pusherX: 0.1 } as const;

/**
 * R9: a sorting conveyor. The L298N's channel A runs the JGA25 belt motor (positive duty moves
 * the belt toward +x at up to 29 rad/s × 15 mm = 0.44 m/s at 12 V). A TCS34725 looks down at
 * the belt from 30 mm above it at x = −0.05 (through a gap in the belt's own colour, the
 * belt reads near black: the colour sensor sees nothing within its 5 cm until a block passes
 * under it, 5 mm away); at x = 0.1 an SG90 on a rack slides a paddle
 * across the belt: write(90) parks it at the near edge, write(180) pushes 70 mm, sweeping a
 * block off the far side (+z) into a bin.
 */
export function sortingConveyor(): RobotSpecInput {
  const { top, sensorX, pusherX } = CONVEYOR;
  // conveyor-500's belt box is centred on its origin, 10 mm thick, and its legs reach 65 mm
  // below it: origin 5 mm below the top, legs on the floor.
  const beltY = top - 0.005;
  return {
    version: ROBOT_SPEC_VERSION,
    name: "Sorting conveyor",
    fixed: true,
    bodies: [
      {
        id: "frame",
        parts: [
          { id: "belt", part: "conveyor-500", at: [0, beltY, 0] },
          // The gear motor hangs under the belt at the drive roller, out of the blocks' way.
          {
            id: "belt-motor",
            part: "motor-jga25",
            at: [0.25, beltY - 0.035, 0.03],
            rot: [0, -90, 0],
            link: { driver: "l298n1", channel: "A" },
          },
          // 30 mm over the belt, 5 mm over a 25 mm block's top.
          {
            id: "color-mount",
            part: "sensor-color",
            at: [sensorX, top + 0.03 + 0.0015, 0],
            rot: [0, 0, -90],
            link: { sensor: "color1" },
          },
          {
            id: "pusher-servo",
            part: "servo-sg90",
            at: [pusherX, top + 0.02, -0.09],
            link: { motor: "servo1" },
          },
          { id: "uno", part: "board-uno", at: [-0.1, 0.002, -0.15] },
        ],
        custom: [
          alu([0.012, 0.05, 0.012], [sensorX, top + 0.04, -0.06]),
          alu([0.012, 0.006, 0.06], [sensorX, top + 0.04, -0.03]),
          // Side rails on the near side (−z) keep blocks on the belt, with a gap for the pusher;
          // the far side is open past the pusher (the bin) and railed after it.
          alu([0.3, 0.015, 0.004], [-0.1, top + 0.0075, -0.044]),
          alu([0.1, 0.015, 0.004], [0.2, top + 0.0075, -0.044]),
          alu([0.3, 0.015, 0.004], [-0.1, top + 0.0075, 0.044]),
          alu([0.1, 0.015, 0.004], [0.2, top + 0.0075, 0.044]),
        ],
      },
      {
        id: "pusher",
        at: [pusherX, top + 0.012, -0.05],
        // The paddle's face lies along the belt; the rack behind it runs to the servo.
        parts: [{ id: "paddle", part: "pusher-servo", at: [-0.03, 0, 0] }],
        custom: [alu([0.008, 0.004, 0.04], [0, 0.008, -0.02])],
      },
    ],
    joints: [
      // The rack: 0.28 m per servo turn, so 90° (write(90) to write(180)) pushes 70 mm. The
      // servo's rest pose is write(90), which is where the paddle is drawn.
      {
        id: "pusher",
        type: "prismatic",
        parent: "frame",
        child: "pusher",
        anchor: [pusherX, top + 0.012, -0.05],
        axis: [0, 0, 1],
        limits: [-0.002, 0.075],
        drive: { motor: "pusher-servo", input: "servo1", lead: 0.28 },
      },
    ],
    belts: [{ part: "belt", drive: { motor: "belt-motor", input: "l298n1:A" } }],
    sensors: [
      { part: "color1", kind: "color", position: [sensorX, top + 0.03, 0], pitch: -90, noise: 0 },
    ],
  };
}

/** Turret geometry, m: tilt axis height, muzzle offset ahead of it. */
export const TURRET = { tiltY: 0.12 } as const;

/**
 * R10: a ball turret. servo1 pans about +y, servo2 tilts about +z (positive aims up), the
 * launcher's flywheels run from the L298N's channel A, and servo3 feeds a ball each time it
 * swings past write(90) (pulse over 1500 µs). At rest it aims along +x, level.
 */
export function ballTurret(): RobotSpecInput {
  const { tiltY } = TURRET;
  return {
    version: ROBOT_SPEC_VERSION,
    name: "Ball turret",
    fixed: true,
    bodies: [
      {
        id: "base",
        parts: [
          { id: "pan-servo", part: "servo-mg996r", at: [0, 0.03, 0], link: { motor: "servo1" } },
          { id: "uno", part: "board-uno", at: [-0.12, 0.002, 0] },
        ],
        custom: [alu([0.12, 0.01, 0.12], [0, 0.005, 0], "#2c3e50")],
      },
      {
        id: "pan",
        at: [0, 0.06, 0],
        parts: [
          {
            id: "tilt-servo",
            part: "servo-mg996r",
            at: [0, tiltY - 0.06, -0.06],
            rot: [90, 0, 0],
            link: { motor: "servo2" },
          },
        ],
        custom: [
          alu([0.08, 0.006, 0.1], [0, 0, 0], "#7f8c8d"),
          alu([0.04, tiltY - 0.06, 0.004], [0, (tiltY - 0.06) / 2, -0.045]),
        ],
      },
      {
        id: "gun",
        at: [0, tiltY, 0],
        parts: [
          { id: "launcher", part: "launcher-flywheel", link: { driver: "l298n1", channel: "A" } },
          { id: "feed-servo", part: "servo-sg90", at: [-0.04, 0.02, 0], link: { motor: "servo3" } },
        ],
      },
    ],
    joints: [
      {
        id: "pan",
        type: "revolute",
        parent: "base",
        child: "pan",
        anchor: [0, 0.06, 0],
        axis: [0, 1, 0],
        limits: [-90, 90],
        drive: { motor: "pan-servo", input: "servo1" },
      },
      {
        id: "tilt",
        type: "revolute",
        parent: "pan",
        child: "gun",
        anchor: [0, tiltY, 0],
        axis: [0, 0, 1],
        limits: [-20, 60],
        drive: { motor: "tilt-servo", input: "servo2" },
      },
    ],
    launchers: [
      { part: "launcher", flywheel: "l298n1:A", trigger: "servo3", threshold: 1500, balls: 6 },
    ],
  };
}
