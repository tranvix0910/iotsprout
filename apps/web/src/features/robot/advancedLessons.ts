import type { Project } from "@iotsprout/circuit";
import { laneLoopCentre } from "@iotsprout/world/spec";
import { ADVANCED_EXAMPLES } from "./advancedSamples";
import { SWARM_OFFSETS } from "./droneSamples";
import type { RobotProject } from "./samples";

/*
 * The projects and checkpoints of the "Lidar, maps and cameras" and "Multi-robot systems"
 * courses (T15.27–T15.29), built from the starter projects so a lesson's robot, circuit and
 * sandbox are the ones its robot page opens. advancedLessons.gen.test.ts writes them to
 * content/courses; each lesson's text is written by hand next to them.
 *
 * A lesson is a solution sketch (the starter's), a start sketch (the skeleton the learner fills
 * in) and variants: edits of the solution that must fail the checkpoints (common mistakes).
 * An edit replaces text that must occur in the solution.
 */

interface Variant {
  about: string;
  failing: string[];
  edits: [string, string][];
}

interface LessonDef {
  course: string;
  slug: string;
  example: string;
  start: [string, string][];
  checkpoints: { runMs: number; inputs?: unknown[]; rules: unknown[] };
  steps?: Record<number, unknown[]>;
  variants: Record<string, Variant>;
}

const example = (id: string) => ADVANCED_EXAMPLES.find((e) => e.id === id)!.project;

function edit(code: string, edits: [string, string][]): string {
  for (const [find, replace] of edits) {
    if (!code.includes(find)) throw new Error(`lesson edit not found: ${find}`);
    code = code.replace(find, replace);
  }
  return code;
}

const withCode = (p: RobotProject, code: string): RobotProject => ({ ...p, code });

const wired = (part: string, pin: string, toNet: string, label: string) => ({
  type: "partConnected",
  part,
  pin,
  toNet,
  label,
});

const GOAL = "The car reaches the goal and stops there";
const NO_HIT = "The car never touches a wall or furniture";
const LANE = "The car stays in the middle of the lane for more than a lap";
const LANE_SAFE = "The car never leaves the floor or hits anything";
const CONVOY = "The followers keep 15–45 cm behind the car ahead";
const APART = "No two robots ever touch";
const EAST = "Car 0 crosses and reaches the east goal";
const NORTH = "Car 1 crosses and reaches the north goal";
const BOX = "The cars are never in the crossing together";
const TRIANGLE = "Drones 1 and 2 hold their places in the triangle";
const SPREAD = "The drones always keep 80 cm apart";

export const LIDAR_COURSE = "lidar-maps-and-cameras";
export const MULTI_COURSE = "multi-robot-systems";
export const ML_COURSE = "swarms-and-machine-learning";
const SHARES = "The car shares its steering on drive/turn";
const ECHO = "A command on drive/cmd steers the car and is echoed on drive/turn";
// Near the end, so the turn it commands cannot take the car out of the lane before the run ends.
const CMD_AT = 29800;

export const LESSONS: LessonDef[] = [
  {
    course: LIDAR_COURSE,
    slug: "01-lidar-map-and-astar",
    example: "robot-lidar-map",
    start: [[`bool ok = astar();`, `bool ok = false;  // Step 4: plan with astar() on the map`]],
    checkpoints: {
      runMs: 40000,
      rules: [
        wired("lidar1", "TX", "mega:19", "The lidar's TX goes to RX1 (D19)"),
        { type: "reachZone", zone: "goal", stay: true, label: GOAL },
        { type: "noCollision", label: NO_HIT },
        { type: "serialContains", text: "goal", label: "The sketch reports the goal" },
      ],
    },
    steps: { 1: [wired("lidar1", "TX", "mega:19", "The lidar's TX goes to RX1 (D19)")] },
    variants: {
      "no-plan": {
        about:
          "Drives straight at the goal without planning: the half wall is in the way and the car runs into it.",
        failing: [GOAL],
        edits: [
          [
            `bool ok = astar();`,
            `bool ok = true;
      pathC[0] = col(GOAL_X);
      pathR[0] = row(GOAL_Z);
      pathLen = 1;
      pathAt = 0;`,
          ],
        ],
      },
      "no-inflation": {
        about:
          "Plans for a point, not a car: the path hugs the half wall's end and the car's side clips it.",
        failing: [NO_HIT],
        edits: [["  const int R = 2;", "  const int R = 0;"]],
      },
    },
  },
  {
    course: LIDAR_COURSE,
    slug: "02-camera-lane-keeping",
    example: "robot-lane-camera",
    start: [["  int turn = KP * error;", "  int turn = 0;  // Step 4: steer by KP × error"]],
    checkpoints: {
      runMs: 30000,
      rules: [
        {
          type: "mqttSubscribes",
          topic: "camera/cam1",
          label: "The sketch subscribes to camera/cam1",
        },
        {
          type: "pathError",
          path: [...laneLoopCentre(), laneLoopCentre()[0]!],
          maxMean: 0.05,
          maxError: 0.12,
          minDistance: 6,
          label: LANE,
        },
        { type: "noCollision", label: LANE_SAFE },
      ],
    },
    variants: {
      "sign-flipped": {
        about:
          "Steers away from the lane centre: the first error grows instead of shrinking, and the car leaves the lane.",
        failing: [LANE],
        edits: [["  int turn = KP * error;", "  int turn = -KP * error;"]],
      },
      "no-width-memory": {
        about:
          "Forgets the lane width, so it needs both lines in view: in the first curve one line leaves the picture and the car goes straight on.",
        failing: [LANE],
        edits: [
          [
            ` else if (left >= 0 && halfW[r] > 0) {
    centre[r] = left + halfW[r];
  } else if (right >= 0 && halfW[r] > 0) {
    centre[r] = right - halfW[r];
  }`,
            "",
          ],
        ],
      },
    },
  },
  {
    course: MULTI_COURSE,
    slug: "01-platoon",
    example: "robot-platoon",
    start: [
      ["    duty = aheadDuty + KP * error;", "    duty = 0;  // Step 4: feedforward plus feedback"],
    ],
    checkpoints: {
      runMs: 11000,
      rules: [
        wired("sonar1", "ECHO", "uno:12", "The sonar's ECHO goes to D12"),
        {
          type: "platoon",
          min: 0.15,
          max: 0.45,
          minShare: 0.9,
          minDistance: 2,
          fromMs: 1500,
          label: CONVOY,
        },
        { type: "robotsApart", min: 0.19, label: APART },
      ],
    },
    steps: { 1: [wired("sonar1", "ECHO", "uno:12", "The sonar's ECHO goes to D12")] },
    variants: {
      "feedback-only": {
        about:
          "Uses only the sonar with a weak gain, no feedforward: each follower reacts after the gap has grown and falls behind.",
        failing: [CONVOY],
        edits: [
          ["    duty = aheadDuty + KP * error;", "    duty = KP * error;"],
          ["const float KP = 4;", "const float KP = 1;"],
        ],
      },
      "listens-to-itself": {
        about:
          "Subscribes to its own topic instead of the car ahead's: the followers never hear the leader and start late.",
        failing: [CONVOY],
        edits: [
          [
            'sprintf(aheadTopic, "platoon/%d/duty", id - 1);',
            'sprintf(aheadTopic, "platoon/%d/duty", id);',
          ],
        ],
      },
    },
  },
  {
    course: MULTI_COURSE,
    slug: "02-crossroads",
    example: "robot-crossroads",
    start: [
      [
        "    if (state == WAIT && clear) {",
        "    if (state == WAIT) {  // Step 4: wait for car 0's clear",
      ],
    ],
    checkpoints: {
      runMs: 14000,
      rules: [
        { type: "reachZone", zone: "east", stay: true, robot: 0, label: EAST },
        { type: "reachZone", zone: "north", stay: true, robot: 1, label: NORTH },
        { type: "robotsApart", min: 0.25, label: BOX },
        { type: "noCollision", label: "Neither car hits anything" },
      ],
    },
    variants: {
      "no-give-way": {
        about: "Car 1 drives straight through its stop line: it meets car 0 in the crossing.",
        failing: [BOX],
        edits: [
          ["      state = WAIT;", "      state = CROSS;"],
          ['      Serial.println("waiting");', '      Serial.println("no stop");'],
        ],
      },
      "never-told": {
        about: "Car 0 never publishes clear: car 1 waits at its line for ever, safe but stuck.",
        failing: [NORTH],
        edits: [['      mqtt.publish("cross/0", "clear");', ""]],
      },
    },
  },
  {
    course: MULTI_COURSE,
    slug: "03-drone-swarm",
    example: "drone-swarm",
    start: [
      [
        "      tx = leadKnown ? leadX + OFFSET[id][0] : START[id][0];",
        "      tx = START[id][0];  // Step 4: fly to the leader + OFFSET",
      ],
      ["      tz = leadKnown ? leadZ + OFFSET[id][1] : START[id][1];", "      tz = START[id][1];"],
    ],
    checkpoints: {
      runMs: 20000,
      rules: [
        {
          type: "formation",
          offsets: SWARM_OFFSETS.slice(1),
          tolerance: 0.6,
          altitude: 1,
          minShare: 0.8,
          fromMs: 9000,
          label: TRIANGLE,
        },
        { type: "robotsApart", min: 0.8, label: SPREAD },
      ],
    },
    variants: {
      "no-feedforward": {
        about:
          "Followers chase only where the leader is, not how fast it moves: they lag behind their places.",
        failing: [TRIANGLE],
        edits: [
          ["    float ffx = id > 0 ? leadVx : 0;", "    float ffx = 0;"],
          ["    float ffz = id > 0 ? leadVz : 0;", "    float ffz = 0;"],
        ],
      },
      "same-offset": {
        about: "Gives both followers the same place: they fly to the same spot and come too close.",
        failing: [SPREAD],
        edits: [["{-1.5, 1.2}, {-1.5, -1.2}", "{-1.5, 1.2}, {-1.5, 1.2}"]],
      },
    },
  },
  {
    course: ML_COURSE,
    slug: "01-behaviour-cloning",
    example: "robot-behaviour-cloning",
    start: [['  mqtt.subscribe("drive/cmd");', "  // Step 3: subscribe to drive/cmd"]],
    checkpoints: {
      runMs: 30000,
      inputs: [{ atMs: CMD_AT, topic: "drive/cmd", payload: "117" }],
      rules: [
        {
          type: "mqttSubscribes",
          topic: "camera/cam1",
          label: "The sketch subscribes to camera/cam1",
        },
        { type: "mqttSubscribes", topic: "drive/cmd", label: "The sketch subscribes to drive/cmd" },
        { type: "mqttPublishes", topic: "drive/turn", withinMs: 2000, label: SHARES },
        {
          type: "pathError",
          path: [...laneLoopCentre(), laneLoopCentre()[0]!],
          maxMean: 0.05,
          maxError: 0.12,
          minDistance: 6,
          label: LANE,
        },
        { type: "mqttPublishes", topic: "drive/turn", text: "117", label: ECHO },
        { type: "noCollision", label: LANE_SAFE },
      ],
    },
    variants: {
      "no-echo": {
        about:
          "Obeys drive/cmd but does not echo it: the recorder would pair the model's own pictures with stale steering.",
        failing: [ECHO],
        edits: [
          [
            `  itoa(turn, buf, 10);
  mqtt.publish("drive/turn", buf);  // what the car steers, for recording`,
            "",
          ],
        ],
      },
      "never-shares": {
        about:
          "The lane keeper keeps its steering to itself: there is nothing to record, so no model can be trained.",
        failing: [SHARES],
        edits: [
          [
            `  // A12: share the steering, so a program outside the car can learn it from the pictures.
  char buf[8];
  itoa(turn, buf, 10);
  mqtt.publish("drive/turn", buf);`,
            "",
          ],
        ],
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
    out.push({ path: `${dir}/start.json`, body: withCode(base, edit(base.code, l.start)) });
    out.push({ path: `${dir}/checkpoints.json`, body: { world: base.world, ...l.checkpoints } });
    for (const [n, rules] of Object.entries(l.steps ?? {}))
      out.push({ path: `${dir}/steps/${n}.json`, body: { runMs: 10, rules } });
    for (const [name, v] of Object.entries(l.variants))
      out.push({
        path: `${dir}/variants/${name}.json`,
        body: {
          about: v.about,
          expect: "fail",
          failing: v.failing,
          reasonIncludes: [],
          warnings: [],
          project: withCode(base, edit(base.code, v.edits)) as Project,
        },
      });
  }
  return out;
}
