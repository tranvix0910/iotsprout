import type { Project } from "@iotsprout/circuit";
import type { WorldSpecInput } from "@iotsprout/world/spec";
import { lineHard, lineMedium, livingRoom, obstacleRoom, warehouse } from "@iotsprout/world/spec";
import { lineCar5, robotSpec } from "@iotsprout/robot";
import type { RobotProject } from "./samples";
import { WHEELED_EXAMPLES } from "./wheeledSamples";

/*
 * The projects of the wheeled-robot lessons (T15.13), built from the starter projects so a
 * lesson's robot, circuit and sandbox are the ones its robot page opens.
 * wheeledLessons.gen.test.ts writes them to content/courses; each lesson's text, checkpoints and
 * step checks are written by hand next to them.
 *
 * A lesson is a solution sketch, a start sketch (the skeleton the learner fills in) and
 * variants: edits of the solution that must fail the checkpoints (common mistakes) or pass
 * them (other correct answers). An edit replaces text that must occur in the solution.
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
  base: RobotProject;
  world?: WorldSpecInput;
  solution: string;
  start: string;
  /** Wires the start project leaves for the learner, by "part:pin" of the wire's `from`. */
  startUnwired?: string[];
  variants: Record<string, Variant>;
}

const example = (id: string) => WHEELED_EXAMPLES.find((e) => e.id === id)!.project;

function edit(code: string, edits: [string, string][] = []): string {
  for (const [find, replace] of edits) {
    if (!code.includes(find)) throw new Error(`variant edit not found: ${find}`);
    code = code.replace(find, replace);
  }
  return code;
}

function withCode(p: RobotProject, code: string, world?: WorldSpecInput, unwire: string[] = []) {
  const drop = new Set(unwire);
  return {
    ...p,
    wires: p.wires.filter(
      (w) => !drop.has(`${w.from.part}:${w.from.pin}`) && !drop.has(`${w.to.part}:${w.to.pin}`),
    ),
    code,
    world: world ?? p.world,
  };
}

/** The motor helper every lesson sketch shares (from the starter sketches). */
const DRIVE = `const int ENA = 9, IN1 = 8, IN2 = 7, IN3 = 5, IN4 = 4, ENB = 3;  // L298N

// Set each side's speed, -255 (full backward) to 255 (full forward).
void drive(int left, int right) {
  left = constrain(left, -255, 255);
  right = constrain(right, -255, 255);
  digitalWrite(IN1, left >= 0 ? HIGH : LOW);
  digitalWrite(IN2, left >= 0 ? LOW : HIGH);
  digitalWrite(IN3, right >= 0 ? HIGH : LOW);
  digitalWrite(IN4, right >= 0 ? LOW : HIGH);
  analogWrite(ENA, abs(left));
  analogWrite(ENB, abs(right));
}

void motorPins() {
  int outs[] = {ENA, IN1, IN2, IN3, IN4, ENB};
  for (int p : outs) pinMode(p, OUTPUT);
}`;

const SONAR = `long distanceCm() {
  digitalWrite(TRIG, LOW);
  delayMicroseconds(2);
  digitalWrite(TRIG, HIGH);
  delayMicroseconds(10);
  digitalWrite(TRIG, LOW);
  long us = pulseIn(ECHO, HIGH, 30000);  // no echo within 30 ms: nothing in range
  return us == 0 ? 500 : us / 58;
}`;

// ---------------------------------------------------------------------------------------------
// Self-driving basics

/** A 3 m hallway with a wall at its end; stop in the zone 15–30 cm before it. */
export function hallway(): WorldSpecInput {
  return {
    version: 1,
    name: "Hallway with an end wall",
    floor: { kind: "flat", size: [3, 1.2] },
    walls: [
      { from: [1.3, -0.5], to: [1.3, 0.5], height: 0.2, thickness: 0.02 },
      { from: [-1.4, -0.5], to: [1.3, -0.5], height: 0.05, thickness: 0.02 },
      { from: [-1.4, 0.5], to: [1.3, 0.5], height: 0.05, thickness: 0.02 },
    ],
    spawn: { position: [-1.1, 0], heading: 0 },
    // The car's centre stops 15–30 cm + its 11 cm nose before the wall face at 1.29 m.
    goals: [{ id: "stop", center: [0.955, 0], halfSize: [0.075, 0.2] }],
  };
}

const DRIVE_STRAIGHT = `// Drive straight down the hallway and stop before the wall at its end.
// The HC-SR04 at the front measures the distance to the wall: TRIG on 11, ECHO on 12.
${DRIVE}

const int TRIG = 11, ECHO = 12;
const int STOP_CM = 20;  // stop this far from the wall

${SONAR}

void setup() {
  Serial.begin(115200);
  motorPins();
  pinMode(TRIG, OUTPUT);
  pinMode(ECHO, INPUT);
}

void loop() {
  long cm = distanceCm();
  Serial.println(cm);
  if (cm > STOP_CM) drive(180, 180);
  else drive(0, 0);
  delay(20);
}
`;

const DRIVE_STRAIGHT_START = `// Drive straight down the hallway and stop before the wall at its end.
// The HC-SR04 at the front measures the distance to the wall: TRIG on 11, ECHO on 12.
const int ENA = 9, IN1 = 8, IN2 = 7, IN3 = 5, IN4 = 4, ENB = 3;  // L298N
const int TRIG = 11, ECHO = 12;

// Step 1: write drive(left, right) and motorPins() here.

// Step 3: write distanceCm() here.

void setup() {
  Serial.begin(115200);
  // Step 1: set up the motor pins. Step 3: TRIG is an output, ECHO an input.
}

void loop() {
  // Step 2: drive forward. Step 3: stop when the wall is 20 cm away.
}
`;

/** The practice floor with zones at the corners of the square the starter drives. */
export function squareCourse(): WorldSpecInput {
  return {
    version: 1,
    name: "Practice floor with a square",
    floor: {
      kind: "flat",
      size: [4, 4],
      lines: [
        {
          points: [
            [0, 0],
            [0.7, 0],
            [0.7, -0.7],
            [0, -0.7],
          ],
          closed: true,
          color: "#9ca3af",
          width: 0.01,
        },
      ],
    },
    spawn: { position: [0, 0], heading: 0 },
    goals: [
      { id: "start", center: [0, 0], radius: 0.15 },
      { id: "corner1", center: [0.7, 0], radius: 0.15 },
      { id: "corner2", center: [0.7, -0.7], radius: 0.15 },
      { id: "corner3", center: [0, -0.7], radius: 0.15 },
    ],
  };
}

const SQUARE_START = `// Drive a square: forward, turn 90 degrees left, four times, then stop.
const int ENA = 9, IN1 = 8, IN2 = 7, IN3 = 5, IN4 = 4, ENB = 3;  // L298N
${DRIVE.split("\n").slice(1).join("\n")}

const int SPEED = 180;
// Step 1: how long to drive one side, and how long one 90 degree turn takes.

void setup() {
  Serial.begin(115200);
  motorPins();
  // Step 2: four times: drive a side, stop, turn left, stop.
}

void loop() {}
`;

const LINE5 = `// Line follower with a 5-channel sensor bar: OUT1 (far left) to OUT5 (far right) on A0-A4.
// Each eye reads HIGH over the black line. The error is the line's position under the bar:
// -2 (under the far left eye) ... 0 (centred) ... +2 (far right).
${DRIVE}

const int EYES[5] = {A0, A1, A2, A3, A4};
const int BASE = 150;  // speed on a straight
const float KP = 55;   // how hard to steer per unit of error
float lastError = 0;

// The line's position under the bar, or the last one if no eye sees it.
float lineError() {
  int seen = 0;
  float sum = 0;
  for (int i = 0; i < 5; i++)
    if (digitalRead(EYES[i]) == HIGH) {
      sum += i - 2;
      seen++;
    }
  if (seen == 0) return lastError < 0 ? -2.5 : 2.5;  // lost: it went off the side it was on
  return sum / seen;
}

void setup() {
  motorPins();
  for (int p : EYES) pinMode(p, INPUT);
}

void loop() {
  float error = lineError();
  lastError = error;
  float turn = KP * error;
  // Line to the right (positive error): speed up the left wheel to turn right.
  drive(BASE + turn, BASE - turn);
  delay(2);
}
`;

const LINE5_START = `// Line follower with a 5-channel sensor bar: OUT1 (far left) to OUT5 (far right) on A0-A4.
${DRIVE}

const int EYES[5] = {A0, A1, A2, A3, A4};
const int BASE = 150;

// Step 2: write lineError(): -2 (far left) ... 0 (centred) ... +2 (far right).

void setup() {
  motorPins();
  // Step 1: the five sensor pins are inputs.
}

void loop() {
  // Step 3: steer in proportion to the error.
}
`;

const PID = LINE5.replace(
  "const int BASE = 150;  // speed on a straight",
  "const int BASE = 200;  // speed on a straight",
)
  .replace(
    "const float KP = 55;   // how hard to steer per unit of error",
    "const float KP = 80;   // how hard to steer per unit of error\nconst float KD = 150;  // how hard to resist the error changing",
  )
  .replace(
    "  float turn = KP * error;",
    "  // P reacts to where the line is, D to how fast it moves under the bar.\n  float turn = KP * error + KD * (error - lastError);",
  )
  .replace("  float error = lineError();\n  lastError = error;\n", "  float error = lineError();\n")
  .replace(
    "  delay(2);\n}",
    "  lastError = error;\n  delay(20);  // a fixed 20 ms loop, so the D term sees the same time step each time\n}",
  )
  .replace(
    "// Line follower with a 5-channel sensor bar",
    "// PD line follower with a 5-channel sensor bar",
  );

const PID_START = LINE5.replace(
  "const float KP = 55;   // how hard to steer per unit of error",
  "const float KP = 55;   // how hard to steer per unit of error\n// Step 2: add KD, the derivative gain.",
)
  .replace(
    "  float turn = KP * error;",
    "  // Step 2: add the derivative term KD * (error - lastError).\n  float turn = KP * error;",
  )
  .replace(
    "const int BASE = 150;  // speed on a straight",
    "const int BASE = 150;  // Step 3: raise it to 200",
  );

/** The scanning avoider's sketch, the starter's (ENA on pin 6, the servo on 10). */
const SCAN = example("robot-scanner").code;
const SCAN_START = `// Obstacle avoider with a scanning sonar: an HC-SR04 on an SG90 servo (signal on pin 10).
// The Servo library uses Timer1, which turns off analogWrite on pins 9 and 10, so the
// L298N's ENA is on pin 6 here instead of 9.
#include <Servo.h>
const int ENA = 6, IN1 = 8, IN2 = 7, IN3 = 5, IN4 = 4, ENB = 3;  // L298N
${DRIVE.split("\n").slice(1).join("\n")}

const int TRIG = 11, ECHO = 12;
Servo pan;

${SONAR}

// Step 2: write lookAt(angle): turn the servo, wait for it, measure.

void setup() {
  Serial.begin(115200);
  motorPins();
  pinMode(TRIG, OUTPUT);
  pinMode(ECHO, INPUT);
  // Step 1: attach the servo on pin 10 and centre it (90 degrees).
}

void loop() {
  // Step 3: drive while the way ahead is clear; else look both ways and turn to the open side.
}
`;

const WALL = example("robot-wall").code;
const WALL_START = `// Wall follower: keep the wall on the right at 15 cm. The side HC-SR04 (TRIG 11, ECHO 12)
// measures the distance; a front HC-SR04 (TRIG 10, ECHO 2) sees the corner coming.
${DRIVE}

const int SIDE_TRIG = 11, SIDE_ECHO = 12, FRONT_TRIG = 10, FRONT_ECHO = 2;
const float TARGET = 15;  // cm from the wall
const int BASE = 150;

long distanceCm(int trig, int echo) {
  digitalWrite(trig, LOW);
  delayMicroseconds(2);
  digitalWrite(trig, HIGH);
  delayMicroseconds(10);
  digitalWrite(trig, LOW);
  long us = pulseIn(echo, HIGH, 30000);
  return us == 0 ? 500 : us / 58;
}

void setup() {
  Serial.begin(115200);
  motorPins();
  pinMode(SIDE_TRIG, OUTPUT);
  pinMode(FRONT_TRIG, OUTPUT);
  pinMode(SIDE_ECHO, INPUT);
  pinMode(FRONT_ECHO, INPUT);
}

void loop() {
  // Step 2: steer with a PD controller on the side distance.
  // Step 3: turn left on the spot when the front sonar sees a wall closer than 22 cm.
}
`;

// ---------------------------------------------------------------------------------------------
// Robot vacuum and warehouse AGV

// The lesson grades by the stairs with seed 3: seed 42 sends the inverted-logic variant over
// enough floor to pass.
const VACUUM = example("robot-vacuum").code.replace("randomSeed(42);", "randomSeed(3);");

const BUMP = `// Robot vacuum, part 1: drive forward; when the bumper hits something, back off and turn by a
// random angle, so the robot covers the room instead of repeating one path.
// Bumper switch on pin 2: LOW while pressed (INPUT_PULLUP).
${DRIVE}

const int BUMP = 2;

void escape() {
  drive(0, 0);  // brake first
  delay(60);
  drive(-160, -160);
  delay(250);
  // Turn for 200-900 ms (about 50-230 degrees), left or right at random.
  if (random(2) == 0) drive(-170, 170);
  else drive(170, -170);
  delay(random(200, 900));
}

void setup() {
  Serial.begin(115200);
  motorPins();
  pinMode(BUMP, INPUT_PULLUP);
  randomSeed(42);
}

void loop() {
  if (digitalRead(BUMP) == LOW) {
    Serial.println("bump");
    escape();
  } else {
    drive(140, 140);
  }
}
`;

const BUMP_START = `// Robot vacuum, part 1: drive forward; when the bumper hits something, back off and turn.
// Bumper switch on pin 2: LOW while pressed (INPUT_PULLUP).
${DRIVE}

const int BUMP = 2;

// Step 2: write escape(): brake, back off, turn by a random angle.

void setup() {
  Serial.begin(115200);
  motorPins();
  // Step 1: the bumper pin is an input with the pull-up on.
}

void loop() {
  // Step 3: escape when the bumper is pressed, else drive forward.
}
`;

/** The living room with the robot near the stairwell, facing it. */
export function stairTop(): WorldSpecInput {
  return {
    ...livingRoom(),
    name: "Living room, by the stairs",
    spawn: { position: [0.7, -0.3], heading: -20 },
  };
}

const CLIFF_START = BUMP.replace(
  "// Robot vacuum, part 1: drive forward; when the bumper hits something, back off and turn by a\n// random angle, so the robot covers the room instead of repeating one path.\n// Bumper switch on pin 2: LOW while pressed (INPUT_PULLUP).",
  "// Robot vacuum, part 2: add cliff sensors so the robot never drives off the top of the stairs.\n// Bumper switch on pin 2: LOW while pressed. Cliff sensors: Step 1 wires them to A0 and A1.",
)
  .replace(
    "void loop() {\n  if (digitalRead(BUMP) == LOW) {",
    "void loop() {\n  // Step 2: read both cliff sensors first; a drop beats a bump.\n  if (digitalRead(BUMP) == LOW) {",
  )
  .replace("randomSeed(42);", "randomSeed(3);"); // the seed the solution grades with

const AGV = example("robot-agv").code;
const AGV_LINE = AGV.replace(/\n {2}if \(rfid\.PICC_IsNewCardPresent[\s\S]*?\n {2}\}\n\}/, "\n}")
  .replace("#include <SPI.h>\n#include <MFRC522.h>\n", "")
  .replace("MFRC522 rfid(10, 255);  // SDA on 10, no reset pin\n", "")
  .replace("  SPI.begin();\n  rfid.PCD_Init();\n", "")
  .replace(
    "// Warehouse AGV: follow the aisle line with a QTR-8RC array and report every RFID tag on the\n// floor.",
    "// Warehouse AGV, part 1: follow the aisle line with a QTR-8RC array.",
  )
  .replace(
    "; the RC522 on SPI\n// (SDA 10, SCK 13, MOSI 11, MISO 12) with its RST pin left unconnected.",
    ".",
  );

const AGV_LINE_START = AGV_LINE.replace(
  /\/\/ Each eye's fall time[\s\S]*?\n\}\n\nvoid setup/,
  "// Step 1: write readQtr(t): charge each eye, then time how long its pin takes to fall LOW.\n\nvoid setup",
).replace(
  /void loop\(\) \{[\s\S]*$/,
  "void loop() {\n  // Step 2: compute the line position (0-7000) and steer with a PD controller.\n}\n",
);

/** Stop at station B: the AGV sketch with a stop when the reader sees B's tag. */
const AGV_STATION = AGV.replace(
  "// Warehouse AGV: follow the aisle line with a QTR-8RC array and report every RFID tag on the\n// floor.",
  "// Warehouse AGV, part 2: follow the aisle and stop at station B, whose floor tag is B2B2B2B2.",
)
  .replace(
    "long lastError = 0;",
    "long lastError = 0;\nconst byte STATION_B[4] = {0xB2, 0xB2, 0xB2, 0xB2};\nbool arrived = false;",
  )
  .replace(
    "void loop() {\n  unsigned int t[8];",
    "void loop() {\n  if (arrived) {\n    drive(0, 0);\n    return;\n  }\n  unsigned int t[8];",
  )
  .replace(
    "    Serial.println();\n    rfid.PICC_HaltA();",
    '    Serial.println();\n    if (memcmp(rfid.uid.uidByte, STATION_B, 4) == 0) {\n      arrived = true;\n      drive(0, 0);\n      Serial.println("at station B");\n    }\n    rfid.PICC_HaltA();',
  );

const AGV_STATION_START = AGV.replace(
  "// Warehouse AGV: follow the aisle line with a QTR-8RC array and report every RFID tag on the\n// floor.",
  "// Warehouse AGV, part 2: follow the aisle and stop at station B, whose floor tag is B2B2B2B2.",
).replace(
  "    rfid.PICC_HaltA();",
  "    // Step 2: compare the UID with station B's and stop for good if it matches.\n    rfid.PICC_HaltA();",
);

export const LESSONS: LessonDef[] = [
  {
    course: "self-driving-basics",
    slug: "01-drive-straight",
    base: example("robot-square"),
    world: hallway(),
    solution: DRIVE_STRAIGHT,
    start: DRIVE_STRAIGHT_START,
    variants: {
      "one-motor-reversed": {
        about:
          "IN3 and IN4 are the wrong way round: the right wheel turns backward and the car spins on the spot.",
        expect: "fail",
        failing: ["The car stops in the zone before the wall"],
        edits: [
          [
            "  digitalWrite(IN3, right >= 0 ? HIGH : LOW);\n  digitalWrite(IN4, right >= 0 ? LOW : HIGH);",
            "  digitalWrite(IN3, right >= 0 ? LOW : HIGH);\n  digitalWrite(IN4, right >= 0 ? HIGH : LOW);",
          ],
        ],
      },
      "never-stops": {
        about:
          "The loop always drives: the car runs through the stop zone and pushes against the wall.",
        expect: "fail",
        failing: ["The car stops in the zone before the wall"],
        reasonIncludes: ["did not stay"],
        edits: [["  else drive(0, 0);", "  else drive(180, 180);"]],
      },
      "slower-and-closer": {
        about: "Other speeds and a 25 cm stop work as well.",
        expect: "pass",
        edits: [
          ["const int STOP_CM = 20;", "const int STOP_CM = 25;"],
          ["  if (cm > STOP_CM) drive(180, 180);", "  if (cm > STOP_CM) drive(130, 130);"],
        ],
      },
    },
  },
  {
    course: "self-driving-basics",
    slug: "02-turn-a-square",
    base: example("robot-square"),
    world: squareCourse(),
    solution: example("robot-square").code,
    start: SQUARE_START,
    variants: {
      "turns-right": {
        about:
          "Spinning the other way turns right: the car drives a square on the other side and misses the corners.",
        expect: "fail",
        failing: ["The car reaches the second corner"],
        edits: [
          [
            "    drive(-SPEED, SPEED);  // left wheel back, right forward: spin left on the spot",
            "    drive(SPEED, -SPEED);",
          ],
        ],
      },
      "turn-too-short": {
        about:
          "A 200 ms turn is only about 55 degrees: the car drives a lopsided shape and misses the corners.",
        expect: "fail",
        failing: ["The car reaches the second corner"],
        edits: [["const unsigned long TURN_MS = 295;", "const unsigned long TURN_MS = 200;"]],
      },
    },
  },
  {
    course: "self-driving-basics",
    slug: "04-five-eyes",
    base: { ...example("robot-pid-line"), robot: robotSpec.parse(lineCar5()) },
    world: lineMedium(),
    solution: LINE5,
    start: LINE5_START,
    startUnwired: ["line1:OUT1", "line1:OUT2", "line1:OUT3", "line1:OUT4", "line1:OUT5"],
    variants: {
      "steers-the-wrong-way": {
        about: "The steering sign is flipped: the car turns away from the line.",
        expect: "fail",
        failing: ["The car stays on the line most of the way"],
        reasonIncludes: ["on the line only"],
        edits: [["  drive(BASE + turn, BASE - turn);", "  drive(BASE - turn, BASE + turn);"]],
      },
      "gain-too-low": {
        about: "With KP 10 the car steers too gently and runs wide on the first bend.",
        expect: "fail",
        failing: ["The car stays on the line most of the way"],
        edits: [["const float KP = 55;", "const float KP = 10;"]],
      },
      "other-gain": {
        about: "KP 40 also follows the medium track.",
        expect: "pass",
        edits: [["const float KP = 55;", "const float KP = 40;"]],
      },
    },
  },
  {
    course: "self-driving-basics",
    slug: "05-pid-line",
    base: example("robot-pid-line"),
    world: lineHard(),
    solution: PID,
    start: PID_START,
    variants: {
      "p-only": {
        about: "Without the D term the car swings wide out of every hairpin and arrives too late.",
        expect: "fail",
        failing: ["The car reaches the end of the hard track within 15.5 s"],
        edits: [["const float KD = 150;", "const float KD = 0;"]],
      },
      "derivative-sign-flipped": {
        about: "A negative KD pushes the error further each time: the car weaves off the line.",
        expect: "fail",
        failing: ["The car stays on the line most of the way"],
        reasonIncludes: ["on the line only"],
        edits: [["const float KD = 150;", "const float KD = -150;"]],
      },
      "other-gains": {
        about: "KD between about 100 and 200 works as well.",
        expect: "pass",
        edits: [["const float KD = 150;", "const float KD = 100;"]],
      },
    },
  },
  {
    course: "self-driving-basics",
    slug: "06-scan-and-avoid",
    base: example("robot-scanner"),
    world: obstacleRoom(),
    solution: SCAN,
    start: SCAN_START,
    variants: {
      "servo-and-motor-on-one-timer": {
        about:
          "With ENA back on pin 9, Servo.h's Timer1 takes over its PWM: the left wheel never turns and the car only spins.",
        expect: "fail",
        failing: ["The car explores the room"],
        edits: [["const int ENA = 6,", "const int ENA = 9,"]],
      },
      "stops-too-late": {
        about: "Stopping at 6 cm leaves no room to turn: the car hits the first box.",
        expect: "fail",
        failing: ["The car never touches anything"],
        reasonIncludes: ["hit something"],
        edits: [["  if (ahead > 30) {", "  if (ahead > 6) {"]],
      },
    },
  },
  {
    course: "self-driving-basics",
    slug: "07-wall-following",
    base: example("robot-wall"),
    solution: WALL,
    start: WALL_START,
    variants: {
      "steers-away": {
        about:
          "The error's sign is flipped: the car steers the wrong way, toward the wall when it is too close, and hits it.",
        expect: "fail",
        failing: ["The car never touches a wall", "The car follows the wall to the corner"],
        reasonIncludes: ["hit something"],
        edits: [["  float error = side - TARGET;", "  float error = TARGET - side;"]],
      },
      "no-front-sonar": {
        about:
          "Without the front check the car never sees the corner coming: it stays pressed into it and never turns.",
        expect: "fail",
        failing: ["The car turns the corner and reaches the finish"],
        edits: [["  if (front < 22) {", "  if (false) {"]],
      },
    },
  },
  {
    course: "robot-vacuum-and-agv",
    slug: "01-bump-and-turn",
    base: example("robot-vacuum"),
    solution: BUMP,
    start: BUMP_START,
    variants: {
      "ignores-the-bumper": {
        about:
          "The sketch never reads the bumper: the robot drives into the first wall and pushes against it.",
        expect: "fail",
        failing: ["The robot cleans an eighth of the floor in 30 s"],
        edits: [["  if (digitalRead(BUMP) == LOW) {", "  if (false) {"]],
      },
      "pressed-means-high": {
        about:
          "With INPUT_PULLUP a pressed switch reads LOW. Testing for HIGH makes the robot escape all the time and spin in place.",
        expect: "fail",
        failing: ["The robot cleans an eighth of the floor in 30 s"],
        edits: [["  if (digitalRead(BUMP) == LOW) {", "  if (digitalRead(BUMP) == HIGH) {"]],
      },
    },
  },
  {
    course: "robot-vacuum-and-agv",
    slug: "02-cliff-sensors",
    base: example("robot-vacuum"),
    world: stairTop(),
    solution: VACUUM,
    start: CLIFF_START,
    startUnwired: ["cliffL:OUT", "cliffR:OUT"],
    variants: {
      "no-cliff-check": {
        about: "Without reading the cliff sensors the robot drives off the top of the stairs.",
        expect: "fail",
        failing: ["The robot never falls down the stairs"],
        edits: [["  if (cliffL || cliffR) {", "  if (false) {"]],
      },
      "cliff-logic-inverted": {
        about:
          "Taking LOW for a drop: the floor under the sensors looks like a cliff, so the robot backs and turns forever.",
        expect: "fail",
        failing: ["The robot keeps cleaning"],
        edits: [
          [
            "  bool cliffL = digitalRead(CLIFF_L) == HIGH;",
            "  bool cliffL = digitalRead(CLIFF_L) == LOW;",
          ],
          [
            "  bool cliffR = digitalRead(CLIFF_R) == HIGH;",
            "  bool cliffR = digitalRead(CLIFF_R) == LOW;",
          ],
        ],
      },
    },
  },
  {
    course: "robot-vacuum-and-agv",
    slug: "03-agv-line",
    base: example("robot-agv"),
    world: warehouse(),
    solution: AGV_LINE,
    start: AGV_LINE_START,
    variants: {
      "eyes-reversed": {
        about:
          "The QTR pins listed right to left: eye 1 is read as the far right one, so every correction turns the wrong way.",
        expect: "fail",
        failing: ["The AGV follows the aisle line"],
        reasonIncludes: ["on the line only"],
        edits: [
          [
            "const int QTR[8] = {2, A0, A1, A2, A3, 6, A4, A5};",
            "const int QTR[8] = {A5, A4, 6, A3, A2, A1, A0, 2};",
          ],
        ],
      },
      "steers-the-wrong-way": {
        about: "The steering sign is flipped: the AGV turns away from the line.",
        expect: "fail",
        failing: ["The AGV follows the aisle line"],
        edits: [["  drive(BASE + turn, BASE - turn);", "  drive(BASE - turn, BASE + turn);"]],
      },
    },
  },
  {
    course: "robot-vacuum-and-agv",
    slug: "04-agv-stations",
    base: example("robot-agv"),
    world: warehouse(),
    solution: AGV_STATION,
    start: AGV_STATION_START,
    variants: {
      "stops-at-any-tag": {
        about:
          "Stopping at the first tag it reads: the AGV stops at the depot, right where it started.",
        expect: "fail",
        failing: ["The AGV stops at station B", "The AGV reads station A's tag on the way"],
        edits: [["    if (memcmp(rfid.uid.uidByte, STATION_B, 4) == 0) {", "    if (true) {"]],
      },
      "never-halts-the-card": {
        about: "Forgetting PICC_HaltA() is fine here: each tag is only under the reader once.",
        expect: "pass",
        edits: [["    rfid.PICC_HaltA();", ""]],
      },
    },
  },
];

/** Every file the generator writes: [path under content/courses, JSON body]. */
export function lessonFiles(): { path: string; body: unknown }[] {
  const out: { path: string; body: unknown }[] = [];
  for (const l of LESSONS) {
    const dir = `${l.course}/${l.slug}`;
    const world = l.world ?? l.base.world;
    out.push({ path: `${dir}/solution.json`, body: withCode(l.base, l.solution, world) });
    out.push({
      path: `${dir}/start.json`,
      body: withCode(l.base, l.start, world, l.startUnwired),
    });
    for (const [name, v] of Object.entries(l.variants))
      out.push({
        path: `${dir}/variants/${name}.json`,
        body: {
          about: v.about,
          expect: v.expect,
          failing: v.failing ?? [],
          reasonIncludes: v.reasonIncludes ?? [],
          project: withCode(l.base, edit(l.solution, v.edits), world, v.unwire) as Project,
        },
      });
  }
  return out;
}
