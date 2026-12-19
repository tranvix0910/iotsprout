import type { Checkpoints as CheckpointsSchema } from "@iotsprout/circuit";
import type { z } from "zod";
import { ackermannAngle } from "@iotsprout/world";
import { laneLoopPath, PARKING } from "@iotsprout/world/spec";
import { CAR_EXAMPLES } from "./carSamples";
import {
  FIGURE_EIGHT_SKETCH,
  LANE_KEEPING_SKETCH,
  PARKING_SKETCH,
  TRAFFIC_LIGHT_SKETCH,
} from "./carSketches";
import type { RobotProject } from "./samples";

/*
 * The projects and checks of the "Car-like steering" course (content/courses/car-like-steering),
 * built from the same starter projects as the /robotics pages. `carCourse.gen.test.ts` writes
 * them as JSON (GEN_CONTENT=1) and checks the files on disk still match (always), so a change
 * to a starter cannot silently leave the lessons behind.
 */

/** Checkpoints as written in a lesson file (defaults filled in on load). */
type Checkpoints = z.input<typeof CheckpointsSchema>;

export interface LessonFiles {
  slug: string;
  start: RobotProject;
  solution: RobotProject;
  checkpoints: Checkpoints;
  steps?: Record<number, Checkpoints>;
  variants: Record<
    string,
    {
      about: string;
      expect: "pass" | "fail";
      failing: string[];
      reasonIncludes: string[];
      warnings?: string[];
      project: RobotProject;
    }
  >;
}

const project = (id: string) => structuredClone(CAR_EXAMPLES.find((e) => e.id === id)!.project);

/** A copy of `p` with its sketch edited by plain string replacements (each must match). */
function withCode(p: RobotProject, ...edits: [string, string][]): RobotProject {
  let code = p.code;
  for (const [from, to] of edits) {
    if (!code.includes(from)) throw new Error(`Edit not found: ${from}`);
    code = code.replace(from, to);
  }
  return { ...structuredClone(p), code };
}

/** A copy of `p` without the wires matching `drop` (for wiring steps). */
function without(p: RobotProject, drop: (w: RobotProject["wires"][number]) => boolean) {
  return { ...structuredClone(p), wires: p.wires.filter((w) => !drop(w)) };
}

const wiredTo = (part: string) => (w: RobotProject["wires"][number]) =>
  w.from.part === part || w.to.part === part;

// --- Lesson 1: Ackermann steering, figure eight ---------------------------------------------

const START_FIGURE_EIGHT = `// Ackermann car: drive a figure eight.
// Step 2 fills in steer() and drive(); step 3 writes loop().
#include <Servo.h>

const int STEER = 10;                  // steering servo signal
// L298N channel A: the rear motor. ENA must not be D9 or D10: Servo.h uses Timer1, and
// analogWrite on those pins stops working once a servo is attached.
const int ENA = 6, IN1 = 8, IN2 = 7;
const int CENTRE = 90;                 // servo angle that points the wheels straight ahead
const int MAX_STEER = 30;              // the knuckles stop at +-30 degrees

Servo steering;

// Step 2: steering angle in degrees, positive turns left.
void steer(float deg) {
}

// Step 2: motor drive from -255 (full reverse) to 255 (full forward).
void drive(int speed) {
}

void setup() {
  pinMode(ENA, OUTPUT);
  pinMode(IN1, OUTPUT);
  pinMode(IN2, OUTPUT);
  steering.attach(STEER);
}

void loop() {
  // Step 3: a left loop, then a right loop.
}
`;

function figureEight(): LessonFiles {
  const solution = project("robot-ackermann");
  const start = without(
    { ...structuredClone(solution), code: START_FIGURE_EIGHT },
    wiredTo("servo1"),
  );
  const world = solution.world;
  const servoRules: Checkpoints["rules"] = [
    {
      type: "partConnected",
      part: "servo1",
      pin: "PWM",
      toNet: "uno:10",
      label: "The servo's signal goes to D10",
    },
    {
      type: "partConnected",
      part: "servo1",
      pin: "V+",
      toNet: "5V",
      label: "The servo's V+ goes to 5V",
    },
    {
      type: "partConnected",
      part: "servo1",
      pin: "GND",
      toNet: "GND",
      label: "The servo's GND goes to GND",
    },
  ];
  const checkpoints: Checkpoints = {
    runMs: 16000,
    world,
    rules: [
      servoRules[0]!,
      {
        type: "servoAngle",
        joint: "fl-steer",
        // The servo reads 90° straight ahead; the inner wheel turns more than the 25° command.
        angle: 90 + ackermannAngle(25, 0.18, -0.09),
        tolerance: 2,
        afterMs: 3000,
        label: "At 3 s the inner (left) front wheel turns about 31° for a 25° command",
      },
      {
        type: "servoAngle",
        joint: "fl-steer",
        angle: 90 + ackermannAngle(-25, 0.18, -0.09),
        tolerance: 2,
        afterMs: 11000,
        label: "At 11 s the left wheel is the outer wheel of a right turn, about 20° right",
      },
      {
        type: "reachZone",
        zone: "left-loop",
        label: "The car drives the left loop",
      },
      {
        type: "reachZone",
        zone: "right-loop",
        label: "The car drives the right loop",
      },
      { type: "noCollision", label: "The car hits nothing" },
    ],
  };
  return {
    slug: "01-ackermann-figure-eight",
    start,
    solution,
    checkpoints,
    steps: { 1: { runMs: 10, rules: servoRules } },
    variants: {
      "steer-on-d9": {
        about:
          "ENA on D9 next to the servo on D10: Servo.h takes Timer1, analogWrite on D9 stops working, so the motor never turns.",
        expect: "fail",
        failing: ["The car drives the left loop"],
        reasonIncludes: ["never reached"],
        project: withCode(
          {
            ...solution,
            wires: solution.wires.map((w) =>
              w.from.part === "l298n1" && w.from.pin === "ENA"
                ? { ...w, to: { part: "uno", pin: "9" } }
                : w,
            ),
          },
          ["const int ENA = 6, IN1 = 8, IN2 = 7;", "const int ENA = 9, IN1 = 8, IN2 = 7;"],
        ),
      },
      "one-direction-only": {
        about:
          "Both halves steer left: the car drives the same circle twice, never the right loop.",
        expect: "fail",
        failing: [
          "The car drives the right loop",
          "At 11 s the left wheel is the outer wheel of a right turn, about 20° right",
        ],
        reasonIncludes: ['never reached zone "right-loop"'],
        project: withCode(solution, [
          "  steer(-25);\n  delay(LOOP_MS);",
          "  steer(25);\n  delay(LOOP_MS);",
        ]),
      },
    },
  };
}

// --- Lesson 2: lane keeping with a PD loop ---------------------------------------------------

function laneKeeping(): LessonFiles {
  const solution = project("robot-lane-keeping");
  const start = withCode(without(solution, wiredTo("qtr1")), [
    `// One step of the PD steering loop: the line to the right (positive) needs a right turn
// (a negative angle).
void keepLane() {
  float offset = lineOffset();
  if (isnan(offset)) offset = lastOffset;  // lost: keep the last correction
  float angle = -(KP * offset + KD * (offset - lastOffset));
  lastOffset = offset;
  steer(angle);
}`,
    `// Step 3: the PD steering loop. Read lineOffset(), turn it into a steering angle and steer.
void keepLane() {
}`,
  ]);
  const path = laneLoopPath();
  const wiring: Checkpoints["rules"] = [
    {
      type: "partConnected",
      part: "qtr1",
      pin: "VCC",
      toNet: "5V",
      label: "The QTR's VCC goes to 5V",
    },
    {
      type: "partConnected",
      part: "qtr1",
      pin: "GND",
      toNet: "GND",
      label: "The QTR's GND goes to GND",
    },
    {
      type: "partConnected",
      part: "qtr1",
      pin: "1",
      toNet: "uno:2",
      label: "QTR sensor 1 goes to D2",
    },
    {
      type: "partConnected",
      part: "qtr1",
      pin: "8",
      toNet: "uno:A3",
      label: "QTR sensor 8 goes to A3",
    },
  ];
  const checkpoints: Checkpoints = {
    runMs: 20000,
    world: solution.world,
    rules: [
      wiring[2]!,
      wiring[3]!,
      {
        type: "pathError",
        path: [...path, path[0]!],
        maxMean: 0.03,
        maxError: 0.08,
        minDistance: 4,
        fromMs: 1000,
        label: "The car stays within 3 cm of the lane centre on average (8 cm at worst)",
      },
      {
        type: "reachZone",
        zone: "finish",
        label: "The car drives more than half way round the block",
      },
      { type: "noCollision", label: "The car hits nothing" },
    ],
  };
  return {
    slug: "02-lane-keeping",
    start,
    solution,
    checkpoints,
    steps: { 1: { runMs: 10, rules: wiring } },
    variants: {
      "p-only": {
        about:
          "Without the derivative term (KD = 0) the car still keeps the lane on this loop, a little less tightly.",
        expect: "pass",
        failing: [],
        reasonIncludes: [],
        project: withCode(solution, ["const float KD = 12.0;", "const float KD = 0.0;"]),
      },
      "wrong-sign": {
        about:
          "The steering sign is flipped: the car turns away from the line, so it runs off the lane at once.",
        expect: "fail",
        failing: ["The car stays within 3 cm of the lane centre on average (8 cm at worst)"],
        reasonIncludes: ["from the path on average"],
        project: withCode(solution, [
          "float angle = -(KP * offset + KD * (offset - lastOffset));",
          "float angle = KP * offset + KD * (offset - lastOffset);",
        ]),
      },
      "too-weak": {
        about: "KP = 0.2 steers too little: the car drifts wide in the first corner.",
        expect: "fail",
        failing: ["The car stays within 3 cm of the lane centre on average (8 cm at worst)"],
        reasonIncludes: ["from the path"],
        project: withCode(solution, ["const float KP = 1.6;", "const float KP = 0.2;"]),
      },
    },
  };
}

// --- Lesson 3: traffic lights ---------------------------------------------------------------

function trafficLights(): LessonFiles {
  const solution = project("robot-traffic-lights");
  const start = withCode(without(solution, wiredTo("rgb1")), [
    `  int seen = look();
  if (seen == STOP_LIGHT && !waiting) {`,
    `  // Step 3: stop at a red or yellow light and wait for green.
  int seen = NOTHING;
  if (seen == STOP_LIGHT && !waiting) {`,
  ]);
  const wiring: Checkpoints["rules"] = [
    {
      type: "partConnected",
      part: "rgb1",
      pin: "SDA",
      toNet: "uno:A4",
      label: "The TCS34725's SDA goes to A4",
    },
    {
      type: "partConnected",
      part: "rgb1",
      pin: "SCL",
      toNet: "uno:A5",
      label: "The TCS34725's SCL goes to A5",
    },
    {
      type: "partConnected",
      part: "rgb1",
      pin: "VCC",
      toNet: "5V",
      label: "The TCS34725's VCC goes to 5V",
    },
  ];
  const checkpoints: Checkpoints = {
    runMs: 12000,
    world: solution.world,
    rules: [
      wiring[0]!,
      wiring[1]!,
      {
        type: "withinTime",
        zone: "south-crossing",
        minMs: 4000,
        maxMs: 9000,
        label: "The car waits at the red light and crosses after it turns green (4–9 s)",
      },
      { type: "noCollision", label: "The car hits nothing" },
    ],
  };
  return {
    slug: "03-traffic-lights",
    start,
    solution,
    checkpoints,
    steps: { 1: { runMs: 10, rules: wiring } },
    variants: {
      "runs-the-red": {
        about: "The sketch never looks at the sensor: the car drives through the red light.",
        expect: "fail",
        failing: ["The car waits at the red light and crosses after it turns green (4–9 s)"],
        reasonIncludes: ["before"],
        project: withCode(solution, ["  int seen = look();", "  int seen = NOTHING;"]),
      },
      "never-goes": {
        about: "The car stops at red but never checks for green, so it waits forever.",
        expect: "fail",
        failing: ["The car waits at the red light and crosses after it turns green (4–9 s)"],
        reasonIncludes: ["never reached"],
        project: withCode(solution, ["  if (seen == GO_LIGHT) waiting = false;\n", ""]),
      },
    },
  };
}

// --- Lesson 4: parallel parking -------------------------------------------------------------

function parking(): LessonFiles {
  const solution = project("robot-parking");
  const start = withCode(solution, [
    `  } else if (state == ARC1) {
    steer(-MAX_STEER);
    drive(-SPEED);
    if (now - t0 >= ARC1_MS) {
      state = ARC2;
      t0 = now;
    }
  } else if (state == ARC2) {
    steer(MAX_STEER);
    drive(-SPEED);`,
    `  } else if (state == ARC1) {
    // Step 3: reverse on full right lock for ARC1_MS, then go to ARC2.
  } else if (state == ARC2) {
    // Step 3: reverse on full left lock.`,
  ]);
  const checkpoints: Checkpoints = {
    runMs: 14000,
    world: solution.world,
    rules: [
      {
        type: "reachZone",
        zone: "parallel-space",
        stay: true,
        label: "The car ends parked in the space, beside the curb",
      },
      {
        type: "noCollision",
        label: "The car touches neither the parked cars nor the curb",
      },
      { type: "maxTilt", maxDeg: 10, label: "The car stays on its wheels" },
    ],
  };
  return {
    slug: "04-parallel-parking",
    start,
    solution,
    checkpoints,
    variants: {
      "no-counter-steer": {
        about:
          "Both arcs on full right lock: the tail swings into the space but the car keeps turning, and its corner hits the curb.",
        expect: "fail",
        failing: ["The car touches neither the parked cars nor the curb"],
        reasonIncludes: ["hit something"],
        project: withCode(solution, [
          "    steer(MAX_STEER);\n    drive(-SPEED);",
          "    steer(-MAX_STEER);\n    drive(-SPEED);",
        ]),
      },
      "arc-too-long": {
        about:
          "The first arc runs 1.6 s instead of 1 s: the tail swings in too far and its right rear wheel hits the curb before the car can straighten.",
        expect: "fail",
        failing: ["The car touches neither the parked cars nor the curb"],
        reasonIncludes: ["hit something"],
        project: withCode(solution, [
          "const unsigned long ARC1_MS = 1000;",
          "const unsigned long ARC1_MS = 1600;",
        ]),
      },
    },
  };
}

export function carCourse(): LessonFiles[] {
  return [figureEight(), laneKeeping(), trafficLights(), parking()];
}

/** Sketches the course uses, so a test can tell a starter edit from a lesson edit. */
export const COURSE_SKETCHES = {
  FIGURE_EIGHT_SKETCH,
  LANE_KEEPING_SKETCH,
  TRAFFIC_LIGHT_SKETCH,
  PARKING_SKETCH,
};
