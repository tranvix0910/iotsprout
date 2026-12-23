import type { Project } from "@iotsprout/circuit";
import { EXO_DOWN, EXO_LEVEL } from "@iotsprout/robot";
import { SPECIAL_ROBOT_EXAMPLES } from "./specialRobotSamples";
import type { RobotProject } from "./samples";

/*
 * The projects and checkpoints of the special-robots course (T15.33), built from the starter
 * projects so a lesson's robot, circuit and sandbox are the ones its robot page opens.
 * specialLessons.gen.test.ts writes them to content/courses/special-robots; each lesson's text
 * is written by hand next to them.
 *
 * A lesson is a solution sketch (the starter's), a start sketch (the skeleton the learner fills
 * in) and variants: edits of the solution that must fail the checkpoints (common mistakes) or
 * pass them (other correct answers). An edit replaces text that must occur in the solution.
 */

interface Variant {
  about: string;
  expect: "pass" | "fail";
  failing?: string[];
  /** [find, replace] pairs applied to the solution's code. */
  edits?: [string, string][];
  /** Wires to drop from the solution's circuit, by "part:pin". */
  unwire?: string[];
}

interface LessonDef {
  slug: string;
  example: string;
  /** [find, replace] pairs that turn the solution into the start sketch. */
  start: [string, string][];
  startUnwired?: string[];
  checkpoints: { runMs: number; rules: unknown[] };
  /** Step number → its own checks (usually the wiring). */
  steps?: Record<number, unknown[]>;
  variants: Record<string, Variant>;
}

export const COURSE = "special-robots";

const example = (id: string) => SPECIAL_ROBOT_EXAMPLES.find((e) => e.id === id)!.project;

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

const CLIMB = "The robot climbs 1 m up the wall and holds there";
const CABLE = "The robot climbs to the stop and holds there";
const ROLL = "The sphere ends on the target spot";
const SLITHER = "The snake slithers 1 m forward";
const LIFT = "The forearm is lifted level";
const EXO_WAITS = "The servo lowers the arm when the muscle relaxes";
const HELD = "The ball is held in the palm";
const GENTLE = "The fingers stop on the ball without crushing it";
const HAND_WAITS = "The hand stays open until the muscle contracts";

export const LESSONS: LessonDef[] = [
  {
    slug: "01-wall-climber",
    example: "robot-wall-climber",
    start: [
      [
        `  esc.writeMicroseconds(1000);
  delay(1200);
  // Full suction, and give the air under the skirt time to reach full pressure.
  esc.writeMicroseconds(2000);
  delay(800);`,
        `  // Step 2: arm the ESC (1000 us for over a second), then run the fan at full throttle and
  // wait for the pressure under the skirt to build.`,
      ],
    ],
    startUnwired: ["esc1:SIG"],
    checkpoints: {
      runMs: 9000,
      rules: [
        wired("esc1", "SIG", "uno:10", "The ESC's signal goes to D10"),
        {
          type: "holdAltitude",
          altitude: 0.9,
          tolerance: 0.05,
          fromMs: 7000,
          label: CLIMB,
        },
        { type: "serialContains", text: "top", label: "The sketch reports the top" },
      ],
    },
    steps: { 1: [wired("esc1", "SIG", "uno:10", "The ESC's signal goes to D10")] },
    variants: {
      "no-arming": {
        about:
          "Sends full throttle straight away: the ESC never sees the low throttle it needs to arm, the fan stays off, and the wheels spin on the wall.",
        expect: "fail",
        failing: [CLIMB],
        edits: [["  delay(1200);\n", ""]],
      },
      "half-throttle": {
        about:
          "Runs the fan at 40 % throttle (1400 us): pressure goes with the fan speed squared, so only 16 % of the suction; the wheels cannot grip.",
        expect: "fail",
        failing: [CLIMB],
        edits: [["esc.writeMicroseconds(2000);", "esc.writeMicroseconds(1400);"]],
      },
      "no-hold": {
        about:
          "Stops the motors at the top: a gear motor at duty 0 only brakes softly, and the robot rolls back down the wall.",
        expect: "fail",
        failing: [CLIMB],
        edits: [["drive(constrain(HOLD + KP * err, -255, 255));", "drive(0);"]],
      },
    },
  },
  {
    slug: "02-cable-climber",
    example: "robot-cable-climber",
    start: [
      [
        `  if (digitalRead(LIMIT) == LOW) {
    // At the top: hold, so the robot neither climbs into the stop nor slides back down.
    drive(HOLD);
    Serial.println("top");
    while (true) delay(1000);
  }
  drive(255);`,
        `  // Step 3: climb at full power until the limit switch (LOW when pressed) touches the stop,
  // then hold the robot there with the HOLD duty.`,
      ],
    ],
    startUnwired: ["limit1:SIG"],
    checkpoints: {
      runMs: 6000,
      rules: [
        wired("limit1", "SIG", "uno:2", "The limit switch's signal goes to D2"),
        { type: "holdAltitude", altitude: 1.5, tolerance: 0.04, fromMs: 4500, label: CABLE },
        { type: "serialContains", text: "top", label: "The sketch reports the top" },
      ],
    },
    steps: { 1: [wired("limit1", "SIG", "uno:2", "The limit switch's signal goes to D2")] },
    variants: {
      "no-hold": {
        about:
          "Switches the motors off at the top: the robot's weight back-drives the gearboxes and it slides back down the cable.",
        expect: "fail",
        failing: [CABLE],
        edits: [["const int HOLD = 60;", "const int HOLD = 0;"]],
      },
      "switch-active-high": {
        about:
          "Reads the switch as HIGH when pressed: with the pull-up it is HIGH from the start, so the robot holds at the bottom and never climbs.",
        expect: "fail",
        failing: [CABLE],
        edits: [["if (digitalRead(LIMIT) == LOW) {", "if (digitalRead(LIMIT) == HIGH) {"]],
      },
    },
  },
  {
    slug: "03-sphere-robot",
    example: "robot-sphere",
    start: [
      [
        `  Serial.println("roll");
  drive(SPEED);
  delay(ROLL_MS);

  Serial.println("brake");
  drive(-SPEED);
  delay(BRAKE_MS);
`,
        `  // Step 2: roll. Swing the pendulum forward (drive forward) for ROLL_MS.

  // Step 3: brake. Swing the pendulum back (drive backward) for BRAKE_MS.
`,
      ],
    ],
    checkpoints: {
      runMs: 8000,
      rules: [
        wired("l298n1", "ENA", "uno:6", "The L298N's ENA goes to D6"),
        { type: "reachZone", zone: "target", stay: true, label: ROLL },
        { type: "serialContains", text: "stopped", label: "The sketch finishes" },
      ],
    },
    variants: {
      "rolls-backward": {
        about:
          "Drives the motor the other way first: the pendulum swings back, and the shell rolls away from the target.",
        expect: "fail",
        failing: [ROLL],
        edits: [["  drive(SPEED);\n  delay(ROLL_MS);", "  drive(-SPEED);\n  delay(ROLL_MS);"]],
      },
      "full-power": {
        about:
          "Rolls at full power: the shell is twice as fast when the brake starts, and the same brake leaves it rolling past the target.",
        expect: "fail",
        failing: [ROLL],
        edits: [["const int SPEED = 128;  // half power", "const int SPEED = 255;"]],
      },
    },
  },
  {
    slug: "04-snake-robot",
    example: "robot-snake",
    start: [
      [
        `    servoAngle(i, 90 + AMPLITUDE * sin(2 * PI * FREQ * s - i * LAG));`,
        `    servoAngle(i, 90);  // Step 3: the serpentine wave, joint i LAG later than joint i - 1`,
      ],
    ],
    startUnwired: ["pca1:SDA"],
    checkpoints: {
      runMs: 12_000,
      rules: [
        wired("pca1", "SDA", "uno:A4", "The PCA9685's SDA goes to A4"),
        { type: "reachZone", zone: "finish", label: SLITHER },
      ],
    },
    steps: { 1: [wired("pca1", "SDA", "uno:A4", "The PCA9685's SDA goes to A4")] },
    variants: {
      "no-phase-lag": {
        about:
          "Every joint bends at the same time: the body flaps from side to side, but no wave travels down it, so it goes nowhere.",
        expect: "fail",
        failing: [SLITHER],
        edits: [["const float LAG = 0.9;", "const float LAG = 0;"]],
      },
      "wave-to-the-head": {
        about: "The wave runs from the tail to the head: the snake pushes itself backward.",
        expect: "fail",
        failing: [SLITHER],
        edits: [["- i * LAG", "+ i * LAG"]],
      },
      "tiny-amplitude": {
        about: "Bends each joint only 5°: the wave is too shallow to push on the ground.",
        expect: "fail",
        failing: [SLITHER],
        edits: [["const float AMPLITUDE = 30;", "const float AMPLITUDE = 5;"]],
      },
    },
  },
  {
    slug: "05-exoskeleton-arm",
    example: "robot-exoskeleton",
    start: [
      [
        `  bool lifting = level > THRESHOLD;`,
        `  bool lifting = false;  // Step 3: the muscle is working when the smoothed level is over THRESHOLD`,
      ],
    ],
    startUnwired: ["emg1:SIG"],
    checkpoints: {
      runMs: 10000,
      rules: [
        wired("emg1", "SIG", "uno:A0", "The EMG sensor's signal goes to A0"),
        {
          type: "servoAngle",
          joint: "elbow",
          angle: EXO_LEVEL,
          tolerance: 15,
          afterMs: 6500,
          label: LIFT,
        },
        // The wearer relaxes at 7.5 s: an assist that ignores the EMG keeps forcing the arm up.
        {
          type: "servoAngle",
          joint: "elbow",
          angle: EXO_DOWN,
          tolerance: 15,
          label: EXO_WAITS,
        },
      ],
    },
    steps: { 1: [wired("emg1", "SIG", "uno:A0", "The EMG sensor's signal goes to A0")] },
    variants: {
      "ignores-the-emg": {
        about:
          "Lifts whatever the EMG says: when the wearer relaxes, the servo keeps forcing the elbow up.",
        expect: "fail",
        failing: [EXO_WAITS],
        edits: [["  bool lifting = level > THRESHOLD;", "  bool lifting = true;"]],
      },
      "threshold-too-high": {
        about:
          "Sets the threshold above the strongest contraction's envelope: the exoskeleton never notices the wearer lifting.",
        expect: "fail",
        failing: [LIFT],
        edits: [["const int THRESHOLD = 300;", "const int THRESHOLD = 900;"]],
      },
      "degrees-not-mapped": {
        about:
          "Writes the 270° angle straight to Servo.write, which takes 0–180: 225 is clamped to 180, which on a 270° servo is only 180° and the forearm stays low.",
        expect: "fail",
        failing: [LIFT],
        edits: [
          [
            `  elbow.write(map(angle, 0, 270, 0, 180));

  static`,
            `  elbow.write(angle);

  static`,
          ],
        ],
      },
    },
  },
  {
    slug: "06-prosthetic-hand",
    example: "robot-prosthetic-hand",
    start: [
      [
        `    if (force < GRIP && angle < CLOSED) angle++;`,
        `    // Step 3: close one degree at a time until the FSR reads GRIP or the fingers are closed.`,
      ],
    ],
    startUnwired: ["fsr1:OUT"],
    checkpoints: {
      runMs: 6000,
      rules: [
        wired("fsr1", "OUT", "uno:A1", "The FSR's output goes to A1"),
        // The muscle is relaxed for the first second: a hand that ignores the EMG closes anyway.
        {
          type: "servoAngle",
          joint: "index",
          angle: 90,
          tolerance: 10,
          afterMs: 800,
          label: HAND_WAITS,
        },
        { type: "objectInZone", object: "ball", zone: "palm", label: HELD },
        { type: "servoAngle", joint: "index", angle: 165, tolerance: 7, label: GENTLE },
        { type: "serialContains", text: "gripped", label: "The sketch reports the grip" },
      ],
    },
    steps: { 1: [wired("fsr1", "OUT", "uno:A1", "The FSR's output goes to A1")] },
    variants: {
      "ignores-the-emg": {
        about:
          "Closes the hand whatever the EMG says: the fingers shut before the wearer asks for a grip.",
        expect: "fail",
        failing: [HAND_WAITS],
        edits: [["  if (emg > EMG_ON) {", "  if (true) {"]],
      },
      "ignores-the-fsr": {
        about:
          "Closes the fingers all the way whatever the FSR says: the servos push on at full torque into the ball, which a real one would crush.",
        expect: "fail",
        failing: [GENTLE],
        edits: [["if (force < GRIP && angle < CLOSED) angle++;", "if (angle < CLOSED) angle++;"]],
      },
      "emg-threshold-too-high": {
        about:
          "Sets the EMG threshold above the wearer's strongest contraction: the hand never closes.",
        expect: "fail",
        failing: [GENTLE],
        edits: [["const int EMG_ON = 400;", "const int EMG_ON = 1000;"]],
      },
    },
  },
];

/** Every file the generator writes under content/courses, with its JSON body. */
export function lessonFiles(): { path: string; body: unknown }[] {
  const out: { path: string; body: unknown }[] = [];
  for (const l of LESSONS) {
    const base = example(l.example);
    const dir = `${COURSE}/${l.slug}`;
    out.push({ path: `${dir}/solution.json`, body: base });
    out.push({
      path: `${dir}/start.json`,
      body: withCode(base, edit(base.code, l.start), l.startUnwired),
    });
    out.push({ path: `${dir}/checkpoints.json`, body: { world: base.world, ...l.checkpoints } });
    for (const [n, rules] of Object.entries(l.steps ?? {}))
      out.push({ path: `${dir}/steps/${n}.json`, body: { runMs: 10, rules } });
    for (const [name, v] of Object.entries(l.variants))
      out.push({
        path: `${dir}/variants/${name}.json`,
        body: {
          about: v.about,
          expect: v.expect,
          failing: v.failing ?? [],
          reasonIncludes: [],
          warnings: [],
          project: withCode(base, edit(base.code, v.edits), v.unwire) as Project,
        },
      });
  }
  return out;
}
