import type { Project } from "@iotsprout/circuit";
import { ARM2, CNC, ik2, PLOTTER, PRINTER } from "@iotsprout/robot";
import type { WorldSpecInput } from "@iotsprout/world/spec";
import { DELTA_CIRCLE } from "./machineSamples";
import { ROBOT_EXAMPLES, type RobotProject } from "./samples";

/*
 * The projects and checkpoints of the arm, machine and conveyor lessons (T15.17) and of the
 * humanoid lesson in legged-robots, built from
 * the starter projects so a lesson's robot, circuit and sandbox are the ones its robot page
 * opens. machineLessons.gen.test.ts writes them to content/courses; each lesson's text is
 * written by hand next to them.
 *
 * A lesson is a solution sketch (the starter's), a start sketch (the skeleton the learner fills
 * in) and variants: edits of the solution that must fail the checkpoints (common mistakes) or
 * pass them (other correct answers). An edit replaces text that must occur in the solution.
 */

interface Variant {
  about: string;
  expect: "pass" | "fail";
  failing?: string[];
  reasonIncludes?: string[];
  /** [find, replace] pairs applied to the solution's code. */
  edits?: [string, string][];
  /** Wires to drop from the solution's circuit, by "part:pin". */
  unwire?: string[];
}

interface LessonDef {
  course: string;
  slug: string;
  example: string;
  /** [find, replace] pairs that turn the solution into the start sketch. */
  start: [string, string][];
  startUnwired?: string[];
  checkpoints: { runMs: number; world?: WorldSpecInput; rules: unknown[] };
  /** Step number → its own checks (usually the wiring). */
  steps?: Record<number, unknown[]>;
  variants: Record<string, Variant>;
}

const example = (id: string) => ROBOT_EXAMPLES.find((e) => e.id === id)!.project;

function edit(code: string, edits: [string, string][] = []): string {
  for (const [find, replace] of edits) {
    if (!code.includes(find)) throw new Error(`lesson edit not found: ${find}`);
    code = code.replace(find, replace);
  }
  return code;
}

function withCode(p: RobotProject, code: string, unwire: string[] = []): RobotProject {
  const drop = new Set(unwire);
  return {
    ...p,
    wires: p.wires.filter(
      (w) => !drop.has(`${w.from.part}:${w.from.pin}`) && !drop.has(`${w.to.part}:${w.to.pin}`),
    ),
    code,
  };
}

const wired = (part: string, pin: string, toNet: string, label: string) => ({
  type: "partConnected",
  part,
  pin,
  toNet,
  label,
});

const [px, pz] = PLOTTER.tip;
const plot = (x: number, z: number): [number, number] => [px + x / 1000, pz + z / 1000];
const [cx, cz] = CNC.tip;
const cnc = (x: number, z: number): [number, number] => [cx + x / 1000, cz + z / 1000];
const [qx, qz] = PRINTER.tip;
const bed = (x: number, z: number): [number, number] => [qx + x / 1000, qz + z / 1000];

const STEP_WIRING_X = [
  wired("drvX", "STEP", "uno:2", "The X driver's STEP goes to D2"),
  wired("drvX", "DIR", "uno:5", "The X driver's DIR goes to D5"),
];

export const LESSONS: LessonDef[] = [
  // -------------------------------------------------------------------------------------------
  // Robot arms
  {
    course: "robot-arms",
    slug: "01-forward-and-inverse-kinematics",
    example: "robot-arm-2dof",
    start: [
      [
        `  float c2 = (x * x + y * y - L1 * L1 - L2 * L2) / (2 * L1 * L2);
  if (c2 < -1 || c2 > 1) return false;
  float t2 = -acos(c2);
  float t1 = atan2(y, x) - atan2(L2 * sin(t2), L1 + L2 * cos(t2));`,
        `  // Step 3: the law of cosines gives t2, then t1 points the arm at (x, y).
  float t2 = -PI / 2;
  float t1 = PI / 2;`,
      ],
    ],
    checkpoints: {
      runMs: 5000,
      rules: [
        wired("servo1", "PWM", "uno:3", "The shoulder servo's signal goes to D3"),
        wired("servo2", "PWM", "uno:5", "The elbow servo's signal goes to D5"),
        {
          type: "servoAngle",
          joint: "shoulder",
          angle: (ik2(ARM2.upper, ARM2.fore, 0.15, 0.06)![0] * 180) / Math.PI,
          tolerance: 3,
          afterMs: 1400,
          label: "The shoulder reaches the first point's angle",
        },
        {
          type: "servoAngle",
          joint: "elbow",
          angle: 90 + ((ik2(ARM2.upper, ARM2.fore, 0.18, -0.02)![1] + Math.PI / 2) * 180) / Math.PI,
          tolerance: 3,
          label: "The elbow ends at the last point's angle",
        },
        { type: "serialContains", text: "point 3", label: "All three points are in reach" },
      ],
    },
    steps: {
      1: [
        wired("servo1", "PWM", "uno:3", "The shoulder servo's signal goes to D3"),
        wired("servo2", "PWM", "uno:5", "The elbow servo's signal goes to D5"),
      ],
    },
    startUnwired: ["servo2:PWM"],
    variants: {
      "elbow-down": {
        about:
          "The other IK branch (elbow down): the tip reaches the same points, but the joints take different angles.",
        expect: "fail",
        failing: ["The shoulder reaches the first point's angle"],
        edits: [["float t2 = -acos(c2);", "float t2 = acos(c2);"]],
      },
      "degrees-not-radians": {
        about: "Passes radians to Servo.write, which wants degrees: the arm barely moves.",
        expect: "fail",
        failing: ["The shoulder reaches the first point's angle"],
        edits: [
          ["shoulder.write(degrees(t1));", "shoulder.write(t1);"],
          ["elbow.write(180 + degrees(t2));", "elbow.write(180 + t2);"],
        ],
      },
    },
  },
  {
    course: "robot-arms",
    slug: "02-pick-and-place",
    example: "robot-arm",
    start: [
      [
        `  moveTo(150, 60, 60);      // above the cube
  moveTo(150, 14.5, 60);    // jaws around its middle
  gripTo(CLOSED);
  Serial.println("gripped");
  moveTo(150, 70, 60);      // lift
  moveTo(150, 70, -80);     // carry
  moveTo(150, 30, -80);     // lower into the box
  gripTo(OPEN);
  Serial.println("placed");
  moveTo(150, 70, -80);`,
        `  // Step 4: above the cube, down around its middle, grip, lift, carry, lower, release.`,
      ],
    ],
    checkpoints: {
      runMs: 14_000,
      rules: [
        wired("servo5", "PWM", "uno:10", "The gripper servo's signal goes to D10"),
        {
          type: "objectInZone",
          object: "cube",
          zone: "box",
          label: "The cube ends up in the box",
        },
        { type: "serialContains", text: "placed", label: "The sketch reports the cube placed" },
      ],
    },
    steps: { 1: [wired("servo5", "PWM", "uno:10", "The gripper servo's signal goes to D10")] },
    startUnwired: ["servo5:PWM"],
    variants: {
      "weak-grip": {
        about:
          "Closes the gripper only to 115°: the jaws touch the cube but squeeze too lightly, so it slips out.",
        expect: "fail",
        failing: ["The cube ends up in the box"],
        edits: [["const int OPEN = 90, CLOSED = 130;", "const int OPEN = 90, CLOSED = 115;"]],
      },
      "grabs-too-high": {
        about: "Closes the jaws 30 mm up, above the 25 mm cube: they grab air.",
        expect: "fail",
        failing: ["The cube ends up in the box"],
        edits: [
          [
            "moveTo(150, 14.5, 60);    // jaws around its middle",
            "moveTo(150, 30, 60);      // jaws around its middle",
          ],
        ],
      },
    },
  },
  {
    course: "robot-arms",
    slug: "03-scara",
    example: "robot-scara",
    start: [
      [
        `  float t2 = -acos(constrain(c2, -1, 1));
  float t1 = atan2(y, x) - atan2(L2 * sin(t2), L1 + L2 * cos(t2));
  shoulder.write(90 + degrees(t1));
  elbow.write(90 + degrees(t2));
  // The gripper turns with both links; the wrist undoes that so the jaws always close
  // the same way whatever the arm angles: across the world's x axis.
  twist.write(90 - degrees(t1 + t2));`,
        `  // Step 3: solve t2 and t1, write both servos, and turn the wrist by -(t1 + t2).
  float t2 = 0, t1 = 0;
  shoulder.write(90 + degrees(t1));
  elbow.write(90 + degrees(t2));
  twist.write(90);`,
      ],
    ],
    checkpoints: {
      runMs: 12_000,
      rules: [
        wired("drvZ", "STEP", "uno:2", "The Z driver's STEP goes to D2"),
        wired("drvZ", "DIR", "uno:4", "The Z driver's DIR goes to D4"),
        {
          type: "objectInZone",
          object: "part",
          zone: "right",
          label: "The part ends on the right tray",
        },
      ],
    },
    steps: {
      1: [
        wired("drvZ", "STEP", "uno:2", "The Z driver's STEP goes to D2"),
        wired("drvZ", "DIR", "uno:4", "The Z driver's DIR goes to D4"),
      ],
    },
    startUnwired: ["drvZ:DIR"],
    variants: {
      "y-sign-flipped": {
        about:
          "Takes y as to the right: the arm reaches the right tray first, finds nothing there, and puts its empty jaws down on the left one.",
        expect: "fail",
        failing: ["The part ends on the right tray"],
        edits: [
          [
            "  float t1 = atan2(y, x) - atan2(L2 * sin(t2), L1 + L2 * cos(t2));\n  shoulder",
            "  float t1 = atan2(-y, x) - atan2(L2 * sin(t2), L1 + L2 * cos(t2));\n  shoulder",
          ],
        ],
      },
      "z-steps-per-mm": {
        about:
          "Uses 5 steps per mm (a belt's number) for the lead screw: the gripper only drops 4 mm and never reaches the part.",
        expect: "fail",
        failing: ["The part ends on the right tray"],
        edits: [
          ["long target = lround((JAW_TOP - h) * 25);", "long target = lround((JAW_TOP - h) * 5);"],
        ],
      },
    },
  },
  {
    course: "robot-arms",
    slug: "04-chess-robot",
    example: "robot-chess",
    start: [
      [
        `float fileZ(char file) { return -37.5 + (file - 'c') * 25; }
float rankX(char rank) { return 100 + (rank - '1') * 25; }`,
        `// Step 2: turn a file letter and a rank digit into millimetres.
float fileZ(char file) { return 0; }
float rankX(char rank) { return 100; }`,
      ],
    ],
    checkpoints: {
      runMs: 14_000,
      rules: [
        { type: "objectInZone", object: "e2", zone: "e4", label: "The e-pawn stands on e4" },
        {
          type: "objectInZone",
          object: "c2",
          zone: "c2-square",
          label: "The c-pawn has not been knocked off c2",
        },
      ],
    },
    variants: {
      "files-swapped": {
        about:
          "Counts files from 'a' instead of 'c': every square lands two files to the left, so the arm grabs empty board.",
        expect: "fail",
        failing: ["The e-pawn stands on e4"],
        edits: [
          [
            "float fileZ(char file) { return -37.5 + (file - 'c') * 25; }",
            "float fileZ(char file) { return -37.5 + (file - 'a') * 25; }",
          ],
        ],
      },
      "carries-low": {
        about: "Carries the pawn 20 mm above the board, through the pieces in its way.",
        expect: "fail",
        failing: ["The c-pawn has not been knocked off c2"],
        edits: [
          ["const float GRAB = 14.5, OVER = 75;", "const float GRAB = 14.5, OVER = 20;"],
          ['  playMove("e2", "e4");', '  playMove("e2", "c3");\n  playMove("c3", "e4");'],
        ],
      },
    },
  },
  {
    course: "robot-arms",
    slug: "05-delta-robot",
    example: "robot-delta",
    start: [
      [
        `  float A = 2 * UPPER * u, B = 2 * UPPER * h;
  float C = UPPER * UPPER + u * u + h * h + w * w - LOWER * LOWER;
  float R = sqrt(A * A + B * B);
  return atan2(B, A) - acos(constrain(C / R, -1, 1));  // the elbow-out branch`,
        `  // Step 3: solve A cos(t) + B sin(t) = C for the arm angle t.
  return 0;`,
      ],
    ],
    checkpoints: {
      runMs: 5000,
      rules: [
        wired("servo1", "PWM", "uno:3", "Arm 1's servo signal goes to D3"),
        wired("servo3", "PWM", "uno:6", "Arm 3's servo signal goes to D6"),
        {
          type: "drawingMatches",
          tool: "pointer",
          target: DELTA_CIRCLE,
          closed: true,
          tolerance: 0.004,
          minPrecision: 0.8,
          label: "The effector traces the 30 mm circle",
        },
        { type: "serialContains", text: "circle done", label: "The sketch finishes the circle" },
      ],
    },
    steps: {
      1: [
        wired("servo1", "PWM", "uno:3", "Arm 1's servo signal goes to D3"),
        wired("servo3", "PWM", "uno:6", "Arm 3's servo signal goes to D6"),
      ],
    },
    startUnwired: ["servo3:PWM"],
    variants: {
      "no-effector-offset": {
        about:
          "Forgets that the rods meet the effector 30 mm from its centre: each arm solves for a point too far out, and the circle shrinks and sinks.",
        expect: "fail",
        failing: ["The effector traces the 30 mm circle"],
        edits: [
          [
            "float u = x * cos(phi) - z * sin(phi) + EFF - BASE;",
            "float u = x * cos(phi) - z * sin(phi) - BASE;",
          ],
        ],
      },
      "arms-not-rotated": {
        about:
          "Solves every arm as if it pointed along +x (phi = 0): all three servos get the same angle, so the effector only moves up and down.",
        expect: "fail",
        failing: ["The effector traces the 30 mm circle"],
        edits: [
          [
            "arm[i].write(90 + degrees(armAngle(i * 2 * PI / 3, x, y, z)));",
            "arm[i].write(90 + degrees(armAngle(0, x, y, z)));",
          ],
        ],
      },
    },
  },
  // -------------------------------------------------------------------------------------------
  // Machines: plotter, CNC and 3D printer
  {
    course: "machines-plotter-cnc-printer",
    slug: "01-pan-tilt-laser",
    example: "robot-pan-tilt",
    start: [
      [
        `  pan.write(90 + degrees(atan2(left, WALL)));
  tilt.write(90 + degrees(atan2(up - HEIGHT, sqrt(WALL * WALL + left * left))));`,
        `  // Step 2: pan by atan2(left, WALL), tilt by atan2(up - HEIGHT, horizontal distance).
  pan.write(90);
  tilt.write(90);`,
      ],
    ],
    checkpoints: {
      runMs: 5000,
      rules: [
        wired("servo1", "PWM", "uno:3", "The pan servo's signal goes to D3"),
        {
          type: "drawingMatches",
          tool: "laser",
          target: [
            [1, 0.1],
            [1, -0.1],
          ],
          tolerance: 0.01,
          minHeight: 0.08,
          label: "The dot draws the square's 200 mm width on the wall",
        },
        {
          type: "drawingMatches",
          tool: "laser",
          target: [
            [1, 0.1],
            [1, -0.1],
          ],
          tolerance: 0.01,
          // The bottom edge: every dot between 90 and 110 mm up must lie along it.
          minHeight: 0.09,
          maxHeight: 0.11,
          label: "The square's bottom edge is 100 mm up the wall",
        },
      ],
    },
    steps: { 1: [wired("servo1", "PWM", "uno:3", "The pan servo's signal goes to D3")] },
    startUnwired: ["servo1:PWM"],
    variants: {
      "ignores-height": {
        about: "Forgets the laser's 100 mm height: the square is drawn 100 mm too high.",
        expect: "fail",
        failing: ["The square's bottom edge is 100 mm up the wall"],
        edits: [["atan2(up - HEIGHT, ", "atan2(up, "]],
      },
      "pan-reversed": {
        about:
          "Turns the pan the wrong way (90 - angle): the square is mirrored, which still covers the same width.",
        expect: "pass",
        edits: [
          [
            "pan.write(90 + degrees(atan2(left, WALL)));",
            "pan.write(90 - degrees(atan2(left, WALL)));",
          ],
        ],
      },
    },
  },
  {
    course: "machines-plotter-cnc-printer",
    slug: "02-xy-plotter",
    example: "robot-plotter",
    start: [
      [
        `  long n = max(dx, dy), err = n / 2;
  for (long i = 0; i < n; i++) {
    if (dx >= dy) {
      pulse(X_STEP); posX += sx;
      err -= dy;
      if (err < 0) { pulse(Y_STEP); posY += sy; err += dx; }
    } else {
      pulse(Y_STEP); posY += sy;
      err -= dx;
      if (err < 0) { pulse(X_STEP); posX += sx; err += dy; }
    }
    wait(usPerStep);
  }`,
        `  // Step 3: step both axes together with Bresenham's algorithm. For now, X then Y.
  for (long i = 0; i < dx; i++) { pulse(X_STEP); posX += sx; wait(usPerStep); }
  for (long i = 0; i < dy; i++) { pulse(Y_STEP); posY += sy; wait(usPerStep); }`,
      ],
    ],
    checkpoints: {
      runMs: 12_000,
      rules: [
        ...STEP_WIRING_X,
        {
          type: "drawingMatches",
          tool: "pen",
          target: [plot(10, 10), plot(50, 10), plot(50, 50), plot(10, 50)],
          closed: true,
          tolerance: 0.0015,
          minPrecision: 0.3,
          label: "The pen draws the 40 mm square",
        },
        {
          type: "drawingMatches",
          tool: "pen",
          target: [0, 1, 2, 3, 4, 5].map((i) => {
            const a = (((i * 2) % 5) * 2 * Math.PI) / 5 - Math.PI / 2;
            return plot(110 + 20 * Math.cos(a), 30 + 20 * Math.sin(a));
          }),
          tolerance: 0.0015,
          // The square is drawn too: only some of the ink is on the star.
          minPrecision: 0.45,
          label: "The pen draws the star with straight lines",
        },
      ],
    },
    steps: { 1: STEP_WIRING_X },
    startUnwired: ["drvX:DIR"],
    variants: {
      "x-then-y": {
        about:
          "Moves X fully, then Y: squares come out right, but each diagonal of the star becomes a staircase corner.",
        expect: "fail",
        failing: ["The pen draws the star with straight lines"],
        edits: [
          [
            "  long n = max(dx, dy), err = n / 2;",
            "  for (long i = 0; i < dx; i++) { pulse(X_STEP); posX += sx; wait(usPerStep); }\n  for (long i = 0; i < dy; i++) { pulse(Y_STEP); posY += sy; wait(usPerStep); }\n  long n = 0, err = 0;",
          ],
        ],
      },
      "pen-never-down": {
        about:
          "Swaps PEN_UP and PEN_DOWN: the pen hovers while drawing and touches down only between shapes.",
        expect: "fail",
        failing: ["The pen draws the 40 mm square"],
        edits: [
          [
            "const int PEN_PIN = 9, PEN_UP = 60, PEN_DOWN = 120;",
            "const int PEN_PIN = 9, PEN_UP = 120, PEN_DOWN = 60;",
          ],
        ],
      },
      "wrong-steps-per-mm": {
        about:
          "Uses 25 steps per mm (a lead screw's number) on the belts: everything is drawn five times too big.",
        expect: "fail",
        failing: ["The pen draws the 40 mm square"],
        edits: [["const float STEPS_PER_MM = 5.0;", "const float STEPS_PER_MM = 25.0;"]],
      },
    },
  },
  {
    course: "machines-plotter-cnc-printer",
    slug: "03-cnc-and-gcode",
    example: "robot-cnc",
    start: [
      [
        `  int g = (int)word(line, 'G', -1);
  if (strchr(line, 'M') && (int)word(line, 'M', 0) == 2) return;
  if (g != 0 && g != 1) return;  // G21, G90: millimetres and absolute moves, our only modes
  feed = word(line, 'F', feed);
  float nx = word(line, 'X', x), ny = word(line, 'Y', y), nz = word(line, 'Z', zmm);`,
        `  // Step 3: read G, F, X, Y and Z from the line with word(); keep the old value if missing.
  int g = -1;
  float nx = x, ny = y, nz = zmm;`,
      ],
    ],
    checkpoints: {
      runMs: 25_000,
      rules: [
        wired("drvZ", "STEP", "uno:4", "The Z driver's STEP goes to D4"),
        {
          type: "drawingMatches",
          tool: "spindle",
          target: [cnc(10, 10), cnc(10, 40)],
          tolerance: 0.002,
          minPrecision: 0.2,
          label: "The I is cut",
        },
        {
          type: "drawingMatches",
          tool: "spindle",
          target: [cnc(25, 10), cnc(45, 10), cnc(45, 40), cnc(25, 40)],
          closed: true,
          tolerance: 0.002,
          minPrecision: 0.6,
          maxHeight: CNC.top - 0.0005,
          label: "The O is cut 1 mm deep",
        },
      ],
    },
    steps: { 1: [wired("drvZ", "STEP", "uno:4", "The Z driver's STEP goes to D4")] },
    startUnwired: ["drvZ:STEP"],
    variants: {
      "feed-ignored": {
        about:
          "Ignores F and cuts at the rapid speed: the grooves come out the same, because the sandbox has no cutting force (a real bit would break). It shows what the checks cannot see.",
        expect: "pass",
        edits: [["  feed = word(line, 'F', feed);", "  feed = 2000;"]],
      },
      "never-plunges": {
        about:
          "Stops one step short of the surface (Z10 instead of Z11): the bit only skims the wood and cuts nothing.",
        expect: "fail",
        failing: ["The I is cut", "The O is cut 1 mm deep"],
        edits: [
          ['  "G1 Z11 F300\\n"\n  "G1 Y40 F600\\n"', '  "G1 Z9.5 F300\\n"\n  "G1 Y40 F600\\n"'],
          ['  "G1 Z11 F300\\n"\n  "G1 X45 F600\\n"', '  "G1 Z9.5 F300\\n"\n  "G1 X45 F600\\n"'],
        ],
      },
    },
  },
  {
    course: "machines-plotter-cnc-printer",
    slug: "04-3d-printer",
    example: "robot-printer",
    start: [
      [
        `    if (++count % XY_STEPS_PER_E == 0) pulse(E_STEP);`,
        `    // Step 3: feed the extruder one step every XY_STEPS_PER_E steps of the head.`,
      ],
    ],
    checkpoints: {
      runMs: 14_000,
      rules: [
        wired("drvE", "STEP", "uno:12", "The extruder driver's STEP goes to D12"),
        {
          type: "drawingMatches",
          tool: "hotend",
          target: [bed(40, 40), bed(60, 40), bed(60, 60), bed(40, 60)],
          closed: true,
          tolerance: 0.0015,
          maxHeight: PRINTER.plate + 0.0003,
          label: "The first layer is a 20 mm square on the plate",
        },
        {
          type: "drawingMatches",
          tool: "hotend",
          target: [bed(40, 40), bed(60, 40), bed(60, 60), bed(40, 60)],
          closed: true,
          tolerance: 0.0015,
          minHeight: PRINTER.plate + 0.0009,
          maxHeight: PRINTER.plate + 0.0011,
          label: "The fifth layer sits 0.8 mm above the first",
        },
      ],
    },
    steps: { 1: [wired("drvE", "STEP", "uno:12", "The extruder driver's STEP goes to D12")] },
    startUnwired: ["drvE:STEP"],
    variants: {
      "layer-too-tall": {
        about:
          "Raises Z 1 mm per layer instead of 0.2 mm: the fifth layer is printed in the air, 4 mm up.",
        expect: "fail",
        failing: ["The fifth layer sits 0.8 mm above the first"],
        edits: [
          ["const int LAYERS = 5, LAYER_Z_STEPS = 5;", "const int LAYERS = 5, LAYER_Z_STEPS = 25;"],
        ],
      },
      "no-z": {
        about: "Never raises Z: all five layers are laid at the first layer's height.",
        expect: "fail",
        failing: ["The fifth layer sits 0.8 mm above the first"],
        edits: [["    layerUp();\n", "\n"]],
      },
    },
  },
  {
    course: "machines-plotter-cnc-printer",
    slug: "05-ball-turret",
    example: "robot-turret",
    start: [
      [
        `void fire() {
  feed.write(150);  // push one ball between the wheels
  delay(300);
  feed.write(30);
  delay(500);
}`,
        `// Step 3: swing the feed servo past 90 to push one ball in, then back.
void fire() {
}`,
      ],
    ],
    checkpoints: {
      runMs: 5000,
      rules: [
        wired("servo3", "PWM", "uno:6", "The feed servo's signal goes to D6"),
        wired("l298n1", "ENA", "uno:11", "The flywheels' ENA goes to D11"),
        ...[1, 2, 3].map((i) => ({
          type: "objectInZone",
          object: `launcher:ball${i}`,
          zone: "target",
          label: `Ball ${i} ends on the target`,
        })),
      ],
    },
    steps: {
      1: [
        wired("servo3", "PWM", "uno:6", "The feed servo's signal goes to D6"),
        wired("l298n1", "ENA", "uno:11", "The flywheels' ENA goes to D11"),
      ],
    },
    startUnwired: ["servo3:PWM"],
    variants: {
      "fires-before-spin-up": {
        about:
          "Fires after 0.3 s instead of 1.5 s: the flywheels are at a quarter of their speed, and every ball drops short.",
        expect: "fail",
        failing: ["Ball 1 ends on the target", "Ball 2 ends on the target"],
        edits: [["delay(1500);            // spin up", "delay(300);             // spin up"]],
      },
      "too-much-power": {
        about:
          "Runs the flywheels at 43% (110) instead of 35%: the balls leave 20% faster and roll past the target.",
        expect: "fail",
        failing: ["Ball 1 ends on the target"],
        edits: [["analogWrite(ENA, 90);", "analogWrite(ENA, 110);"]],
      },
      "steeper-aim": {
        about:
          "Aims at 15° instead of 10°: at this low speed the ball rolls most of the way, so the range barely changes and the balls still stop on the target.",
        expect: "pass",
        edits: [["tilt.write(90 + 10);", "tilt.write(90 + 15);"]],
      },
    },
  },
  // -------------------------------------------------------------------------------------------
  // Conveyor and sorting
  {
    course: "conveyor-and-sorting",
    slug: "01-sorting-conveyor",
    example: "robot-conveyor",
    start: [
      [
        `  if (block && !onBlock) {
    if (r > 2 * b && r > 2 * g) {
      Serial.println("red");
      redSeenAt = millis();
      waiting = true;
    } else Serial.println("blue");
  }
  onBlock = block;`,
        `  // Step 3: when a block arrives (block && !onBlock), decide red or blue and remember
  // when a red one was seen.
  onBlock = block;`,
      ],
    ],
    checkpoints: {
      runMs: 6000,
      rules: [
        wired("color1", "SDA", "uno:A4", "The colour sensor's SDA goes to A4"),
        wired("color1", "SCL", "uno:A5", "The colour sensor's SCL goes to A5"),
        {
          type: "objectInZone",
          object: "red1",
          zone: "bin",
          label: "The red block ends in the bin",
        },
        {
          type: "objectInZone",
          object: "blue1",
          zone: "end",
          atEnd: false,
          label: "The blue block rides to the end of the belt",
        },
      ],
    },
    steps: {
      1: [
        wired("color1", "SDA", "uno:A4", "The colour sensor's SDA goes to A4"),
        wired("color1", "SCL", "uno:A5", "The colour sensor's SCL goes to A5"),
      ],
    },
    startUnwired: ["color1:SDA"],
    variants: {
      "pushes-everything": {
        about:
          "Pushes every block, without looking at its colour: the blue one ends in the bin too.",
        expect: "fail",
        failing: ["The blue block rides to the end of the belt"],
        edits: [["    if (r > 2 * b && r > 2 * g) {", "    if (true) {"]],
      },
      "pushes-too-early": {
        about:
          "Pushes as soon as the sensor sees red: the block is still 150 mm before the pusher.",
        expect: "fail",
        failing: ["The red block ends in the bin"],
        edits: [["const unsigned long TRAVEL_MS = 560;", "const unsigned long TRAVEL_MS = 0;"]],
      },
      "pwm-on-d9": {
        about:
          "Puts the belt's ENA on D9, a Timer1 pin: Servo.h takes Timer1 over, analogWrite on D9 stops working and the belt never moves.",
        expect: "fail",
        failing: ["The red block ends in the bin"],
        edits: [["const int ENA = 6, IN1 = 8, IN2 = 7;", "const int ENA = 9, IN1 = 8, IN2 = 7;"]],
      },
    },
  },
  // -------------------------------------------------------------------------------------------
  // Legged robots: the humanoid (L2)
  {
    course: "legged-robots",
    slug: "06-humanoid-weight-shift",
    example: "robot-humanoid",
    start: [
      [
        `  moveTo(SHIFT, CROUCH, 0, SHIFT, CROUCH, 0, 400);
  moveTo(SHIFT, LIFT, 0, SHIFT, CROUCH, 0, 1000);
  Serial.println("on one foot");`,
        `  // Step 3: lean onto the right foot (both hips SHIFT), then fold the left knee to LIFT.`,
      ],
      [
        `  moveTo(SHIFT, CROUCH, -STEP, SHIFT, CROUCH, STEP, 600);
  moveTo(SHIFT, LIFT, -STEP, SHIFT, CROUCH, STEP, 200);
  moveTo(SHIFT, LIFT, STEP, SHIFT, CROUCH, -STEP, 200);
  moveTo(SHIFT, CROUCH, STEP, SHIFT, CROUCH, -STEP, 400);
  // Lean onto the left foot, and the same with the right leg.
  moveTo(-SHIFT, CROUCH, STEP, -SHIFT, CROUCH, -STEP, 600);
  moveTo(-SHIFT, CROUCH, STEP, -SHIFT, LIFT, -STEP, 200);
  moveTo(-SHIFT, CROUCH, -STEP, -SHIFT, LIFT, STEP, 200);
  moveTo(-SHIFT, CROUCH, -STEP, -SHIFT, CROUCH, STEP, 400);
  Serial.println("step");`,
        `  // Step 4: lean right, lift and swing the left leg, put it down; then the same on the left.
  delay(1000);`,
      ],
    ],
    startUnwired: ["servo10:PWM"],
    checkpoints: {
      runMs: 40_000,
      rules: [
        wired("servo10", "PWM", "pca1:PWM9", "The right ankle roll servo goes to PCA9685 output 9"),
        {
          type: "serialContains",
          text: "on one foot",
          label: "The robot balances on its right foot",
        },
        {
          type: "maxTilt",
          maxDeg: 15,
          label: "The body never tilts more than 15° (it does not fall)",
        },
        {
          type: "withinTime",
          zone: "finish",
          maxMs: 40_000,
          label: "It walks 20 cm forward, into the green zone, within 40 s",
        },
      ],
    },
    steps: {
      1: [
        wired("servo10", "PWM", "pca1:PWM9", "The right ankle roll servo goes to PCA9685 output 9"),
      ],
    },
    variants: {
      "lift-without-leaning": {
        about:
          "Lifts the foot without leaning first (SHIFT 0): the centre of mass stays between the feet, over nothing, and the robot falls toward the lifted leg.",
        expect: "fail",
        failing: ["The body never tilts more than 15° (it does not fall)"],
        edits: [["const float SHIFT = 14;", "const float SHIFT = 0;"]],
      },
      "fast-moves": {
        about:
          "Moves each pose in 100 ms instead of 600 ms: the lean throws the body past the standing foot and the robot topples.",
        expect: "fail",
        failing: ["The body never tilts more than 15° (it does not fall)"],
        edits: [["const unsigned long MOVE_MS = 600;", "const unsigned long MOVE_MS = 100;"]],
      },
    },
  },
];

/** Every file the generator writes under content/courses, with its JSON body. */
export function lessonFiles(): { path: string; body: unknown }[] {
  const out: { path: string; body: unknown }[] = [];
  for (const l of LESSONS) {
    const base = example(l.example);
    const dir = `${l.course}/${l.slug}`;
    out.push({ path: `${dir}/solution.json`, body: base });
    out.push({
      path: `${dir}/start.json`,
      body: withCode(base, edit(base.code, l.start), l.startUnwired),
    });
    out.push({
      path: `${dir}/checkpoints.json`,
      body: { world: l.checkpoints.world ?? base.world, ...l.checkpoints },
    });
    for (const [n, rules] of Object.entries(l.steps ?? {}))
      out.push({ path: `${dir}/steps/${n}.json`, body: { runMs: 10, rules } });
    for (const [name, v] of Object.entries(l.variants))
      out.push({
        path: `${dir}/variants/${name}.json`,
        body: {
          about: v.about,
          expect: v.expect,
          failing: v.failing ?? [],
          reasonIncludes: v.reasonIncludes ?? [],
          warnings: [],
          project: withCode(base, edit(base.code, v.edits), v.unwire) as Project,
        },
      });
  }
  return out;
}
