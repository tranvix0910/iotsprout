import { heliProject, trainerProject, vtolProject, wingProject } from "./aircraftSamples";
import { heliSketch, trainerSketch, vtolSketch, wingSketch } from "./aircraftSketches";
import type { LessonFiles } from "./droneLessons";
import type { RobotProject } from "./samples";

/*
 * The "Airplanes and helicopters" course (T15.22), built from the same builders as the
 * /robotics starters, so each lesson's solution is exactly what its starter flies.
 * aircraft.lessons.test.ts writes the files into content/courses/aircraft-and-helicopters with
 * WRITE_LESSONS=1 and checks them otherwise. The world rules are shared with
 * aircraft.compile.test.ts (AIRCRAFT_RULES).
 */

const COURSE = "aircraft-and-helicopters";
const withCode = (p: RobotProject, code: string): RobotProject => ({ ...p, code });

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

/** The world checks of each starter, by example id. */
export const AIRCRAFT_RULES = {
  "aircraft-trainer": {
    runMs: 60000,
    rules: [
      {
        type: "visitZones",
        zones: ["corner1", "corner2", "corner3", "corner4"],
        label: "It flies the four corners of the circuit in order",
      },
      {
        type: "holdAltitude",
        altitude: 9,
        tolerance: 4,
        fromMs: 18000,
        toMs: 38000,
        label: "It flies the circuit between 5 and 13 m",
      },
      { type: "maxTilt", maxDeg: 40, label: "It never banks or pitches more than 40°" },
      {
        type: "reachZone",
        zone: "landing",
        stay: true,
        label: "It lands and stops in the landing zone",
      },
      {
        // Parked on its wheels the fuselage centre is 15 cm up. (Not "stopAt": three free axles
        // under a light airframe creep at a couple of cm/s, above its 1 cm/s "still".)
        type: "holdAltitude",
        altitude: 0.15,
        tolerance: 0.1,
        fromMs: 57000,
        label: "It is down on its wheels at the end",
      },
    ],
  },
  "aircraft-flying-wing": {
    runMs: 40000,
    rules: [
      {
        type: "holdAltitude",
        altitude: 10,
        tolerance: 6,
        fromMs: 10000,
        label: "It never comes down: above 4 m from 10 s on",
      },
      { type: "maxTilt", maxDeg: 45, label: "It never banks more than 45°" },
      {
        type: "visitZones",
        zones: ["corner1"],
        label: "It circles out over the first circuit corner",
      },
    ],
  },
  "aircraft-helicopter": {
    runMs: 25000,
    rules: [
      {
        type: "holdAltitude",
        altitude: 1,
        tolerance: 0.15,
        fromMs: 11000,
        toMs: 18000,
        label: "It hovers at 1 m ± 15 cm",
      },
      {
        type: "holdHeading",
        heading: 0,
        tolerance: 15,
        label: "It keeps its nose within 15° of where it took off",
      },
      { type: "maxTilt", maxDeg: 15, label: "It never tilts more than 15°" },
      {
        type: "reachZone",
        zone: "apron",
        stay: true,
        label: "It lands back within 3 m of the pad",
      },
    ],
  },
  "aircraft-vtol": {
    runMs: 32000,
    rules: [
      {
        type: "holdAltitude",
        altitude: 8,
        tolerance: 0.6,
        fromMs: 12000,
        toMs: 15000,
        label: "It hovers at 8 m as a quad",
      },
      {
        type: "holdAltitude",
        altitude: 8,
        tolerance: 1.5,
        fromMs: 15000,
        label: "It holds 8 m ± 1.5 m through the transition and on the wing",
      },
      { type: "maxTilt", maxDeg: 20, label: "It never tilts more than 20°" },
      {
        type: "visitZones",
        zones: ["corner1"],
        label: "It flies out over the first circuit corner on the wing",
      },
    ],
  },
};

/** Lesson 1: lift, drag, angle of attack and the trainer's circuit (D9). */
function trainerLesson(): LessonFiles {
  const solution = trainerProject();
  const cp = AIRCRAFT_RULES["aircraft-trainer"];
  const rules = [
    wired("servo1", "PWM", "nano:3", "The aileron servo's signal goes to D3"),
    wired("servo2", "PWM", "nano:5", "The elevator servo's signal goes to D5"),
    wired("esc1", "SIG", "nano:9", "The ESC's signal goes to D9"),
    ...cp.rules,
  ];
  return {
    course: COURSE,
    dir: "01-trainer-circuit",
    start: withCode(
      solution,
      edit(
        solution.code,
        "  float e = constrain(2 * (wantPitch - pitch) - 0.3 * pitchRate, -25, 25);",
        "  float e = 0;  // Step 4: the pitch loop: constrain(2 * (wantPitch - pitch) - 0.3 * pitchRate, -25, 25)",
      ),
    ),
    solution,
    checkpoints: { runMs: cp.runMs, rules },
    steps: { 1: { runMs: 10, rules: rules.slice(0, 3) } },
    variants: {
      "ailerons-reversed": {
        about:
          "The aileron servo is reversed: every roll correction rolls the plane further, so it rolls over on the first turn and never flies the circuit.",
        expect: "fail",
        failing: [
          "It flies the four corners of the circuit in order",
          "It flies the circuit between 5 and 13 m",
          "It never banks or pitches more than 40°",
        ],
        project: withCode(solution, trainerSketch({ aileronSign: -1 })),
      },
    },
  };
}

/** Lesson 2: the flying wing and elevon mixing (D10). */
function wingLesson(): LessonFiles {
  const solution = wingProject();
  const cp = AIRCRAFT_RULES["aircraft-flying-wing"];
  const rules = [
    wired("servo1", "PWM", "nano:3", "The left elevon's signal goes to D3"),
    wired("servo2", "PWM", "nano:5", "The right elevon's signal goes to D5"),
    ...cp.rules,
  ];
  return {
    course: COURSE,
    dir: "02-flying-wing-elevons",
    start: withCode(
      solution,
      wingSketch({
        mix: "  // Step 3: elevon mixing. Both surfaces get the pitch; roll goes to them opposite.\n  surface(left, 0);\n  surface(right, 0);",
      }),
    ),
    solution,
    checkpoints: { runMs: cp.runMs, rules },
    steps: { 1: { runMs: 10, rules: rules.slice(0, 2) } },
    variants: {
      "roll-mixed-backwards": {
        about:
          "Roll mixed the wrong way round: the elevons roll the wing further into every bank, and it spirals into the ground seconds after the throw.",
        expect: "fail",
        failing: [
          "It never comes down: above 4 m from 10 s on",
          "It never banks more than 45°",
          "It circles out over the first circuit corner",
        ],
        project: withCode(solution, wingSketch({ rollSign: -1 })),
      },
    },
  };
}

/** Lesson 3: the helicopter's collective, cyclic and tail (D8). */
function heliLesson(): LessonFiles {
  const solution = heliProject();
  const cp = AIRCRAFT_RULES["aircraft-helicopter"];
  const rules = [
    wired("servo4", "PWM", "nano:10", "The tail pitch servo's signal goes to D10"),
    wired("esc1", "SIG", "nano:9", "The ESC's signal goes to D9"),
    ...cp.rules,
  ];
  return {
    course: COURSE,
    dir: "03-helicopter-hover",
    start: withCode(
      solution,
      edit(
        solution.code,
        "  float tail = constrain(3 + TAIL_SIGN * (0.05 * yawRate + 0.08 * iYaw), -20, 20);",
        "  float tail = 0;  // Step 4: the tail loop: constrain(3 + TAIL_SIGN * (0.05 * yawRate + 0.08 * iYaw), -20, 20)",
      ),
    ),
    solution,
    checkpoints: { runMs: cp.runMs, rules },
    steps: { 1: { runMs: 10, rules: rules.slice(0, 2) } },
    variants: {
      "tail-reversed": {
        about:
          "The tail feedback has the wrong sign: each yaw makes the tail push harder the same way, and the heli pirouettes and tumbles.",
        expect: "fail",
        failing: [
          "It hovers at 1 m ± 15 cm",
          "It keeps its nose within 15° of where it took off",
          "It never tilts more than 15°",
          "It lands back within 3 m of the pad",
        ],
        project: withCode(solution, heliSketch({ tailSign: -1 })),
      },
    },
  };
}

/** Lesson 4: the quad-plane's transition (D11). */
function vtolLesson(): LessonFiles {
  const solution = vtolProject();
  const cp = AIRCRAFT_RULES["aircraft-vtol"];
  const rules = [
    wired("esc5", "SIG", "nano:5", "The pusher ESC's signal goes to D5"),
    wired("servo2", "PWM", "nano:4", "The elevator servo's signal goes to D4"),
    ...cp.rules,
  ];
  return {
    course: COURSE,
    dir: "04-vtol-transition",
    start: withCode(
      solution,
      edit(
        solution.code,
        "    share = constrain(1 - (fwd - 4) / (CUT_AT - 4), 0, 1);",
        "    share = 0;  // Step 3: hand the weight over: constrain(1 - (fwd - 4) / (CUT_AT - 4), 0, 1)",
      ),
    ),
    solution,
    checkpoints: { runMs: cp.runMs, rules },
    steps: { 1: { runMs: 10, rules: rules.slice(0, 2) } },
    variants: {
      "wing-too-soon": {
        about:
          "The sketch switches to the wing at once, standing still: the lift motors stop with no airspeed, and the plane drops most of its height before the wing catches it.",
        expect: "fail",
        failing: ["It holds 8 m ± 1.5 m through the transition and on the wing"],
        project: withCode(solution, vtolSketch({ wingAt: 0 })),
      },
    },
  };
}

export const AIRCRAFT_LESSONS = (): LessonFiles[] => [
  trainerLesson(),
  wingLesson(),
  heliLesson(),
  vtolLesson(),
];
