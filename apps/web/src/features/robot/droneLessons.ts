import type { RobotProject } from "./samples";
import {
  deliveryProject,
  gatesCourse,
  gatesProject,
  gimbalProject,
  hexaProject,
  hoverProject,
} from "./droneSamples";
import { gimbalSketch, hexaSketch, quadSketch } from "./droneSketches";

/*
 * The projects of the two drone courses (T15.21), built from the same builders as the starters,
 * so a lesson's solution is exactly what its /robotics starter flies. `scripts/` would not
 * resolve these TypeScript imports, so drones.lessons.test.ts writes them into
 * content/courses/ when run with WRITE_LESSONS=1, and checks them otherwise.
 *
 * Each lesson: a start project (the circuit wired, the sketch with the lesson's part left to
 * write), the solution, checkpoints with world rules, and wrong variants a test proves fail.
 */

export interface LessonVariant {
  about: string;
  expect: "pass" | "fail";
  failing: string[];
  reasonIncludes?: string[];
  project: RobotProject;
}

export interface LessonFiles {
  course: string;
  dir: string;
  start: RobotProject;
  solution: RobotProject;
  checkpoints: object;
  steps?: Record<number, object>;
  variants: Record<string, LessonVariant>;
}

const withCode = (p: RobotProject, code: string): RobotProject => ({ ...p, code });

/** Replaces `from` (which must be there) with `to`. */
function edit(code: string, from: string, to: string): string {
  if (!code.includes(from)) throw new Error(`Sketch edit not found: ${from.slice(0, 60)}`);
  return code.replace(from, to);
}

const wired = (part: string, pin: string, net: string, label: string) => ({
  type: "partConnected",
  part,
  pin,
  toNet: net,
  label,
});

/* ---------------- Course 1: Drone basics ---------------- */

const HOVER_PLAN: [number, number][] = [
  [0, 1],
  [15, 0],
];
const hoverCode = quadSketch({
  title: "Quadcopter: take off, hover at 1 m, land",
  plan: HOVER_PLAN,
});

/** Lesson 1: forces and the test rig (D1). The PID is the learner's to write. */
function rigLesson(): LessonFiles {
  const solution = gimbalProject();
  const start = withCode(
    solution,
    edit(
      solution.code,
      "  float u = pidStep(level, 0 - roll, -rollRate, dt);",
      "  float u = 0;  // Step 3: replace 0 with the PID: pidStep(level, 0 - roll, -rollRate, dt)",
    ),
  );
  const rules = [
    wired("esc1", "SIG", "nano:9", "The left ESC's signal goes to D9"),
    wired("esc2", "SIG", "nano:10", "The right ESC's signal goes to D10"),
    {
      type: "maxTilt",
      maxDeg: 3,
      fromMs: 6000,
      label: "The bar stays within 3° of level after 6 s",
    },
  ];
  return {
    course: "drone-basics",
    dir: "01-test-rig",
    start,
    solution,
    checkpoints: { runMs: 10000, rules },
    steps: { 1: { runMs: 10, rules: rules.slice(0, 2) } },
    variants: {
      "p-only": {
        about:
          "Only the proportional term: the bar overshoots, swings and slams into its stop, because nothing damps it.",
        expect: "fail",
        failing: ["The bar stays within 3° of level after 6 s"],
        project: withCode(solution, gimbalSketch({ kp: 0.012, ki: 0, kd: 0 })),
      },
      "wrong-sign": {
        about: "The correction goes the wrong way: the low end gets less thrust and falls further.",
        expect: "fail",
        failing: ["The bar stays within 3° of level after 6 s"],
        project: withCode(
          solution,
          edit(
            solution.code,
            "  escWrite(0, BASE + u);  // left",
            "  escWrite(0, BASE - u);  // left",
          ),
        ),
      },
      "pd-is-enough-here": {
        about:
          "P and D without I: the trim clip leaves a small steady lean, still inside 3°, so it passes.",
        expect: "pass",
        failing: [],
        project: withCode(solution, gimbalSketch({ kp: 0.012, ki: 0, kd: 0.002 })),
      },
    },
  };
}

/** Lesson 2: mixing (D3). The mixer table is the learner's to fill in. */
function mixingLesson(): LessonFiles {
  const solution = hoverProject();
  const MIX = `float MIX[4][3] = {
  {-1, +1, -1},  // 1 front right
  {-1, -1, +1},  // 2 rear right
  {+1, -1, -1},  // 3 rear left
  {+1, +1, +1},  // 4 front left
};`;
  const start = withCode(
    solution,
    edit(
      hoverCode,
      MIX,
      `// Step 3: fill in the signs {roll, pitch, yaw} for each motor.
float MIX[4][3] = {
  {0, 0, 0},  // 1 front right
  {0, 0, 0},  // 2 rear right
  {0, 0, 0},  // 3 rear left
  {0, 0, 0},  // 4 front left
};`,
    ),
  );
  const rules = [
    {
      type: "holdAltitude",
      altitude: 1,
      tolerance: 0.1,
      fromMs: 6000,
      toMs: 16000,
      label: "The quad holds 1 m ± 10 cm for 10 s",
    },
    { type: "maxTilt", maxDeg: 15, label: "It never tilts more than 15°" },
  ];
  return {
    course: "drone-basics",
    dir: "02-mixing",
    start,
    solution: withCode(solution, hoverCode),
    checkpoints: { runMs: 22000, rules },
    variants: {
      "roll-swapped": {
        about:
          "Roll signs swapped left for right: a lean to the right gets more thrust on the left and the quad flips at once.",
        expect: "fail",
        failing: ["It never tilts more than 15°"],
        project: withCode(
          solution,
          edit(
            hoverCode,
            MIX,
            `float MIX[4][3] = {
  {+1, +1, -1},  // 1 front right
  {+1, -1, +1},  // 2 rear right
  {-1, -1, -1},  // 3 rear left
  {-1, +1, +1},  // 4 front left
};`,
          ),
        ),
      },
      "yaw-feeds-spin": {
        about:
          "The yaw term pushes the spin on instead of damping it: the quad spins up faster and faster until it loses control.",
        expect: "fail",
        failing: ["It never tilts more than 15°"],
        project: withCode(
          solution,
          edit(hoverCode, "float y = -0.004 * yawRate;", "float y = 0.02 * yawRate;"),
        ),
      },
    },
  };
}

/** Lesson 3: ESCs and safety. Arming and the throttle cut. */
function escLesson(): LessonFiles {
  const solution = withCode(hoverProject(), hoverCode);
  const start = withCode(
    solution,
    edit(
      hoverCode,
      "  delay(1500);  // ESCs arm after a second at 1000 us",
      "  // Step 2: give the ESCs time to arm here (they need a second at 1000 us).",
    ),
  );
  const rules = [
    wired("esc1", "SIG", "nano:9", "ESC 1 (front right) is on D9"),
    wired("esc2", "SIG", "nano:10", "ESC 2 (rear right) is on D10"),
    wired("esc3", "SIG", "nano:11", "ESC 3 (rear left) is on D11"),
    wired("esc4", "SIG", "nano:6", "ESC 4 (front left) is on D6"),
    { type: "serialContains", text: "armed", label: "The sketch reports that the ESCs are armed" },
    {
      type: "holdAltitude",
      altitude: 1,
      tolerance: 0.1,
      fromMs: 6000,
      toMs: 16000,
      label: "The quad takes off and holds 1 m",
    },
    {
      type: "holdAltitude",
      altitude: 0.115,
      tolerance: 0.03,
      fromMs: 21000,
      label: "It lands and stops its motors",
    },
  ];
  return {
    course: "drone-basics",
    dir: "03-escs-and-safety",
    start,
    solution,
    checkpoints: { runMs: 23000, rules },
    steps: { 1: { runMs: 10, rules: rules.slice(0, 4) } },
    variants: {
      "no-arming-wait": {
        about:
          "No wait for the ESCs: the sketch starts flying while they are still disarmed, the integral winds up, and the quad leaps when they finally arm.",
        expect: "fail",
        failing: ["The quad takes off and holds 1 m"],
        project: start,
      },
      "never-lands": {
        about: "The landing step is missing: the quad hovers until the battery runs out.",
        expect: "fail",
        failing: ["It lands and stops its motors"],
        project: withCode(
          solution,
          quadSketch({ title: "Quadcopter: take off, hover at 1 m, land", plan: [[0, 1]] }),
        ),
      },
    },
  };
}

/* ---------------- Course 2: Multirotor flight control ---------------- */

/** Lesson 1: angle and rate loops (the cascade). */
function cascadeLesson(): LessonFiles {
  const solution = withCode(hoverProject(), hoverCode);
  const CASCADE = `  float r = pidStep(rollRateP, ANGLE_KP * (wantRoll - roll) - rollRate, 0, dt);
  float p = pidStep(pitchRateP, ANGLE_KP * (wantPitch - pitch) - pitchRate, 0, dt);`;
  const start = withCode(
    solution,
    edit(
      hoverCode,
      CASCADE,
      `  // Step 2: the cascade. Angle error -> wanted rate; wanted rate - measured rate -> motors.
  float r = 0;
  float p = 0;`,
    ),
  );
  const rules = [
    {
      type: "holdAltitude",
      altitude: 1,
      tolerance: 0.1,
      fromMs: 6000,
      toMs: 16000,
      label: "The quad holds 1 m ± 10 cm for 10 s",
    },
    { type: "maxTilt", maxDeg: 15, label: "It never tilts more than 15°" },
  ];
  return {
    course: "multirotor-flight-control",
    dir: "01-angle-and-rate-loops",
    start,
    solution,
    checkpoints: { runMs: 22000, rules },
    variants: {
      "angle-loop-only": {
        about:
          "The rate loop is left out (the angle error drives the motors directly): with the 20 ms ESC delay and the motor lag, the quad oscillates and flips.",
        expect: "fail",
        failing: ["It never tilts more than 15°"],
        project: withCode(
          solution,
          edit(
            hoverCode,
            CASCADE,
            `  float r = pidStep(rollRateP, ANGLE_KP * (wantRoll - roll), 0, dt);
  float p = pidStep(pitchRateP, ANGLE_KP * (wantPitch - pitch), 0, dt);`,
          ),
        ),
      },
      "rate-damping-wrong-sign": {
        about:
          "A wrong PID: the rate gain is negative, so every wobble grows until the quad crashes.",
        expect: "fail",
        failing: ["The quad holds 1 m ± 10 cm for 10 s", "It never tilts more than 15°"],
        project: withCode(
          solution,
          edit(
            hoverCode,
            "Pid rollRateP = {0.0012, 0, 0, 0, 0};",
            "Pid rollRateP = {-0.0012, 0, 0, 0, 0};",
          ),
        ),
      },
    },
  };
}

/** Lesson 2: altitude hold with the BMP280 and the downward VL53L0X. */
function altitudeLesson(): LessonFiles {
  const tofSolution = hoverCode;
  const baroSolution = quadSketch({
    title: "Quadcopter: altitude hold on the BMP280 barometer",
    plan: HOVER_PLAN,
    altitude: "baro",
  });
  const solution = withCode(hoverProject({ baro: true }), tofSolution);
  const start = withCode(
    solution,
    edit(
      tofSolution,
      "  float thr = HOVER + pidStep(altP, sp - h, step / dt - vz, dt);",
      "  float thr = HOVER;  // Step 3: add the altitude PID: pidStep(altP, sp - h, step / dt - vz, dt)",
    ),
  );
  const rules = [
    wired("tof1", "SDA", "nano:A4", "The VL53L0X's SDA goes to A4"),
    wired("baro1", "SDA", "nano:A4", "The BMP280's SDA goes to A4"),
    {
      type: "holdAltitude",
      altitude: 1,
      tolerance: 0.1,
      fromMs: 6000,
      toMs: 16000,
      label: "The quad holds 1 m ± 10 cm for 10 s",
    },
    { type: "maxTilt", maxDeg: 15, label: "It never tilts more than 15°" },
  ];
  return {
    course: "multirotor-flight-control",
    dir: "02-altitude-hold",
    start,
    solution,
    checkpoints: { runMs: 22000, rules },
    steps: { 1: { runMs: 10, rules: rules.slice(0, 2) } },
    variants: {
      "no-integral": {
        about:
          "No integral term and a hover guess that is too low: the quad settles 25 cm under the target and stays there.",
        expect: "fail",
        failing: ["The quad holds 1 m ± 10 cm for 10 s"],
        project: withCode(
          solution,
          quadSketch({ title: "x", plan: HOVER_PLAN, tuning: { altKi: 0, hover: 0.3 } }),
        ),
      },
      "barometer-only": {
        about:
          "The barometer alone, fused with the accelerometer: it holds height to about ±15 cm, too loose for ±10 cm. That is why indoor drones look down with a laser.",
        expect: "fail",
        failing: ["The quad holds 1 m ± 10 cm for 10 s"],
        project: withCode(solution, baroSolution),
      },
    },
  };
}

/** Lesson 3: position hold and GPS waypoints through gates. */
function waypointsLesson(): LessonFiles {
  const solution = gatesProject();
  const start = withCode(
    solution,
    edit(
      solution.code,
      "    if (sqrt(ex * ex + ez * ez) < 0.4 && wp < NWP - 1) wp++;",
      "    // Step 3: when within 40 cm of WP[wp], move on to the next waypoint (not past the last).",
    ),
  );
  const rules = [
    wired("gps1", "TX", "nano:0", "The GPS's TX goes to the Nano's RX (D0)"),
    {
      type: "passGates",
      gates: ["g1", "g2", "g3"],
      label: "The quad flies through the three gates in order",
    },
    { type: "reachZone", zone: "pad", stay: true, label: "It lands on the pad" },
    { type: "noCollision", label: "It never touches a gate" },
  ];
  return {
    course: "multirotor-flight-control",
    dir: "03-gps-waypoints",
    start,
    solution,
    checkpoints: { runMs: 40000, world: gatesCourse(), rules },
    steps: { 1: { runMs: 10, rules: rules.slice(0, 1) } },
    variants: {
      "straight-to-the-pad": {
        about:
          "Only the pad as a waypoint: the quad flies straight over and reaches the pad, but misses gate 2.",
        expect: "fail",
        failing: ["The quad flies through the three gates in order"],
        project: withCode(
          solution,
          edit(
            solution.code,
            /const float WP\[NWP\]\[2\] = \{[^;]*\};/.exec(solution.code)![0],
            "const float WP[NWP][2] = {{9, 0}, {9, 0}, {9, 0}, {9, 0}, {9, 0}, {9, 0}, {9, 0}};",
          ),
        ),
      },
    },
  };
}

/** Lesson 4: the delivery drone (D12). */
function deliveryLesson(): LessonFiles {
  const solution = deliveryProject();
  const start = withCode(
    solution,
    edit(
      solution.code,
      "      hook.write(180);\n      dropped = true;",
      "      // Step 3: open the hook here (servo to 180 degrees).\n      dropped = true;",
    ),
  );
  const rules = [
    wired("servo1", "PWM", "nano:3", "The hook servo's signal goes to D3"),
    {
      type: "objectInZone",
      object: "parcel",
      zone: "target",
      atEnd: true,
      label: "The parcel lands in the target circle",
    },
    { type: "maxTilt", maxDeg: 20, label: "The drone never tilts more than 20°" },
  ];
  return {
    course: "multirotor-flight-control",
    dir: "04-parcel-delivery",
    start,
    solution,
    checkpoints: { runMs: 30000, rules },
    steps: { 1: { runMs: 10, rules: rules.slice(0, 1) } },
    variants: {
      "drop-at-takeoff": {
        about: "The hook opens at start-up: the parcel falls at the take-off spot, 4 m short.",
        expect: "fail",
        failing: ["The parcel lands in the target circle"],
        project: withCode(
          solution,
          edit(solution.code, "  hook.write(0);\n", "  hook.write(180);\n"),
        ),
      },
    },
  };
}

/** Lesson 5: motor failure on a hexacopter (D6). */
function hexaLesson(): LessonFiles {
  const solution = hexaProject();
  const start = withCode(solution, hexaSketch({ detect: false }));
  const rules = [
    {
      type: "holdAltitude",
      altitude: 1.015,
      tolerance: 0.1,
      fromMs: 5000,
      toMs: 7900,
      label: "The hexa hovers at 1 m before the failure",
    },
    { type: "maxTilt", maxDeg: 20, label: "It never tilts more than 20°" },
    {
      type: "holdAltitude",
      altitude: 0.115,
      tolerance: 0.03,
      fromMs: 13000,
      label: "It is down on its skids, upright, by 13 s",
    },
  ];
  return {
    course: "multirotor-flight-control",
    dir: "05-motor-failure",
    start,
    solution,
    checkpoints: { runMs: 16000, rules },
    variants: {
      "keep-the-opposite-motor": {
        about:
          "The dead motor is cut, but its opposite partner keeps running: five motors cannot balance, and the hexa tips past 20°.",
        expect: "fail",
        failing: ["It never tilts more than 20°"],
        project: withCode(
          solution,
          edit(
            solution.code,
            "      alive[(dead + 3) % 6] = false;",
            "      // (the opposite motor keeps running)",
          ),
        ),
      },
    },
  };
}

export const DRONE_LESSONS = (): LessonFiles[] => [
  rigLesson(),
  mixingLesson(),
  escLesson(),
  cascadeLesson(),
  altitudeLesson(),
  waypointsLesson(),
  deliveryLesson(),
  hexaLesson(),
];
