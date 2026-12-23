import { sumoRing } from "@iotsprout/world/spec";
import { OFFICIAL } from "../competitions/official";
import { raceProject, sumoProject } from "./competitionSamples";
import { raceSketch, sumoSketch } from "./competitionSketches";
import { gatesProject } from "./droneSamples";
import type { LessonFiles } from "./droneLessons";
import type { RobotProject } from "./samples";

/*
 * The Competitions course (T15.25), built from the competition starters so every lesson's
 * solution is exactly what the leaderboard grades. competition.lessons.test.ts writes the
 * project files into content/courses/competitions with WRITE_LESSONS=1 and checks them
 * otherwise; the lesson texts are written by hand next to them.
 *
 * The final checks of lessons 2–4 are the competitions' official checkpoints (official.ts),
 * so a lesson that passes is a run the leaderboard accepts.
 */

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

const SUMO_WIRES = [
  wired("edge1", "OUT1", "uno:A0", "The left edge eye's OUT1 goes to A0"),
  wired("edge1", "OUT2", "uno:A1", "The centre edge eye's OUT2 goes to A1"),
  wired("edge1", "OUT3", "uno:A2", "The right edge eye's OUT3 goes to A2"),
];

/** Lesson 1: stay in the ring. The edge sensors and the back-off are the learner's. */
function edgeLesson(): LessonFiles {
  // Against a passive opponent: the lesson is about not driving out, not about winning.
  const solution: RobotProject = { ...sumoProject(), world: sumoRing("passive") };
  const start = withCode(
    solution,
    edit(
      solution.code,
      `  if (edge != 2 && state != BACK_OFF && state != TURN) {`,
      `  // Step 3: when an edge eye sees white, back off and turn away from that side.
  if (false && edge != 2 && state != BACK_OFF && state != TURN) {`,
    ),
  );
  const rules = [
    ...SUMO_WIRES,
    {
      type: "stayInZone",
      zone: "ring",
      label: "The robot stays inside the ring for 20 s",
    },
    {
      type: "pushOut",
      object: "opponent",
      zone: "ring",
      label: "The robot pushes the standing opponent out",
    },
  ];
  return {
    course: "competitions",
    dir: "01-stay-in-the-ring",
    start,
    solution,
    checkpoints: { runMs: 20000, rules },
    steps: { 1: { runMs: 10, rules: SUMO_WIRES } },
    variants: {
      "white-means-high": {
        about:
          "The left eye's test reads HIGH as white: on the black ring it always seems to be at the edge, and on the real white border it sees black, so the robot drives out over its left side.",
        expect: "fail",
        failing: ["The robot stays inside the ring for 20 s"],
        project: withCode(
          solution,
          edit(
            solution.code,
            "  if (digitalRead(EDGE[0]) == LOW) return -1;",
            "  if (digitalRead(EDGE[0]) == HIGH) return -1;",
          ),
        ),
      },
      "no-back-off": {
        about:
          "It turns at the edge but never backs off first: still moving outward, the robot's nose crosses the border while it turns.",
        expect: "fail",
        failing: ["The robot stays inside the ring for 20 s"],
        project: withCode(
          solution,
          edit(solution.code, "      drive(-200, -200);", "      drive(200, 200);"),
        ),
      },
    },
  };
}

/** Lesson 2: find and push the hunter. The search and the charge are the learner's. */
function sumoLesson(): LessonFiles {
  const solution = sumoProject();
  const start = withCode(
    solution,
    edit(
      solution.code,
      `    case SEARCHING:
      drive(SEARCH, -SEARCH);  // spin right on the spot, sweeping the sonar round
      if (cm < SEE_CM) enter(ATTACK_ST);
      break;
    case ATTACK_ST:
      drive(ATTACK, ATTACK);
      // Not seen for HOLD_MS (it slid away sideways): search again.
      if (now - lastSeen > HOLD_MS) enter(SEARCHING);
      break;`,
      `    case SEARCHING:
      // Step 2: spin slowly on the spot; when the sonar sees something within SEE_CM, attack.
      break;
    case ATTACK_ST:
      // Step 3: charge at full speed; go back to searching once it has not been seen for HOLD_MS.
      break;`,
    ),
  );
  const official = OFFICIAL.sumo.checkpoints;
  return {
    course: "competitions",
    dir: "02-sumo-find-and-push",
    start,
    solution,
    checkpoints: official,
    variants: {
      "gives-up-on-contact": {
        about:
          "It stops charging as soon as the sonar loses the echo. Touching the opponent, the sonar is inside its 2 cm minimum and hears nothing, so the robot turns away just when it should push.",
        expect: "fail",
        failing: ["The opponent is pushed out"],
        project: withCode(solution, sumoSketch({ holdMs: 0 })),
      },
      "half-power-charge": {
        about: "Charging at half power loses the pushing match: the hunter pushes the robot out.",
        expect: "fail",
        failing: ["The opponent is pushed out"],
        project: withCode(solution, sumoSketch({ attack: 128 })),
      },
    },
  };
}

/** Lesson 3: the line race. Slowing in bends is the learner's. */
function raceLesson(): LessonFiles {
  const solution = raceProject();
  const start = withCode(
    solution,
    edit(
      solution.code,
      `  float turn = KP * error + KD * (error - lastError);
  lastError = error;
  // Slow down in bends: the bigger the error, the lower the base speed.
  int base = BASE - 25 * abs(error);`,
      `  // Step 2: the PD controller: turn = KP * error + KD * (error - lastError), then remember
  // the error for next time. Step 3: slow down in bends (base = BASE - 25 * |error|).
  float turn = 0;
  int base = BASE;`,
    ),
  );
  return {
    course: "competitions",
    dir: "03-line-race",
    start,
    solution,
    checkpoints: OFFICIAL["line-race"].checkpoints,
    variants: {
      "steers-the-wrong-way": {
        about:
          "Left and right are swapped in drive(): the car turns away from the line and loses it.",
        expect: "fail",
        failing: ["One full lap"],
        project: withCode(
          solution,
          edit(solution.code, "drive(base + turn, base - turn)", "drive(base - turn, base + turn)"),
        ),
      },
      "too-gentle": {
        about:
          "A proportional gain of 15 steers too gently for the hairpin: the car runs wide off the line.",
        expect: "fail",
        failing: ["One full lap"],
        project: withCode(solution, raceSketch({ kp: 15 })),
      },
      "p-only-still-laps": {
        about:
          "Without the D term the car wobbles more but still laps, 1.4 s slower: on this loop the D term buys time, not the finish.",
        expect: "pass",
        failing: [],
        project: withCode(solution, raceSketch({ kd: 0 })),
      },
    },
  };
}

/** Lesson 4: the drone gate race (the GPS quad of the drone courses). */
function gateLesson(): LessonFiles {
  const solution = gatesProject();
  const waypoints = "{1.2, 0}, {2.8, 0}, {3.7, 1.5}, {5.3, 1.5}, {6.2, 0}, {7.8, 0}, {9, 0}";
  if (!solution.code.includes(waypoints)) throw new Error("gate race waypoints moved");
  const start = withCode(
    solution,
    edit(
      solution.code,
      `const float WP[NWP][2] = {${waypoints}};`,
      `// Step 2: a point before and after each gate, then the pad at (9, 0).
const float WP[NWP][2] = {{9, 0}, {9, 0}, {9, 0}, {9, 0}, {9, 0}, {9, 0}, {9, 0}};`,
    ),
  );
  return {
    course: "competitions",
    dir: "04-drone-gate-race",
    start,
    solution,
    checkpoints: OFFICIAL["gate-race"].checkpoints,
    variants: {
      "straight-for-the-pad": {
        about:
          "Waypoints only at the gates' centres: the quad cuts the corner into gate 2 at an angle and clips its post.",
        expect: "fail",
        failing: ["No gate touched"],
        project: withCode(
          solution,
          edit(
            solution.code,
            `const float WP[NWP][2] = {${waypoints}};`,
            "const float WP[NWP][2] = {{2, 0}, {4.5, 1.5}, {7, 0}, {9, 0}, {9, 0}, {9, 0}, {9, 0}};",
          ),
        ),
      },
      "skips-gate-two": {
        about: "The S bend is left out: the quad flies straight past gate 2 and never passes it.",
        expect: "fail",
        failing: ["Through the three gates to the pad"],
        project: withCode(
          solution,
          edit(
            solution.code,
            `const float WP[NWP][2] = {${waypoints}};`,
            "const float WP[NWP][2] = {{1.2, 0}, {2.8, 0}, {4.5, 0}, {5.3, 0}, {6.2, 0}, {7.8, 0}, {9, 0}};",
          ),
        ),
      },
    },
  };
}

export const COMPETITION_LESSONS = (): LessonFiles[] => [
  edgeLesson(),
  sumoLesson(),
  raceLesson(),
  gateLesson(),
];
