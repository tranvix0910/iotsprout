import type { Project } from "@iotsprout/circuit";
import { robotSpec, twoWheelCar, type RobotSpec } from "@iotsprout/robot";
import type { WorldSpecInput } from "@iotsprout/world/spec";

/** A project with its robot and sandbox, as a saved robot project stores them. */
export type RobotProject = Project & { robot: RobotSpec; world: WorldSpecInput };

export interface RobotExample {
  id: string;
  title: string;
  summary: string;
  project: RobotProject;
}

/*
 * The first sample robot project (T15.7): the W1 2WD car with an HC-SR04 at its nose, in a
 * walled room. The sketch drives forward and turns right when a wall is closer than 25 cm,
 * the "obstacle avoidance" behaviour (A2) in its simplest form.
 */
export const AVOIDER_SKETCH = `// Obstacle avoider: drive forward; when the wall ahead is closer than 25 cm, turn right.
// L298N: ENA (pin 9) and ENB (pin 3) set the speed, IN1-IN4 the direction of each wheel.
const int ENA = 9, IN1 = 8, IN2 = 7, IN3 = 5, IN4 = 4, ENB = 3;
const int TRIG = 11, ECHO = 12;

long distanceCm() {
  digitalWrite(TRIG, LOW);
  delayMicroseconds(2);
  digitalWrite(TRIG, HIGH);
  delayMicroseconds(10);
  digitalWrite(TRIG, LOW);
  long us = pulseIn(ECHO, HIGH, 30000);  // no echo within 30 ms: nothing in range
  return us == 0 ? 500 : us / 58;
}

void drive(int left, int right) {
  // A negative speed turns that wheel backward.
  digitalWrite(IN1, left >= 0 ? HIGH : LOW);
  digitalWrite(IN2, left >= 0 ? LOW : HIGH);
  digitalWrite(IN3, right >= 0 ? HIGH : LOW);
  digitalWrite(IN4, right >= 0 ? LOW : HIGH);
  analogWrite(ENA, abs(left));
  analogWrite(ENB, abs(right));
}

void setup() {
  Serial.begin(115200);
  int outs[] = {ENA, IN1, IN2, IN3, IN4, ENB, TRIG};
  for (int p : outs) pinMode(p, OUTPUT);
  pinMode(ECHO, INPUT);
}

void loop() {
  long cm = distanceCm();
  Serial.println(cm);
  if (cm < 25) drive(160, -160);  // spin right on the spot
  else drive(200, 200);
  delay(50);
}
`;

/** The 2WD car with its motors on an L298N and an HC-SR04 looking ahead. */
export function avoiderRobot(): RobotSpec {
  const car = twoWheelCar();
  return robotSpec.parse({
    ...car,
    name: "2WD obstacle avoider",
    bodies: car.bodies.map((b) =>
      b.id === "chassis"
        ? {
            ...b,
            parts: [
              ...(b.parts ?? []),
              { id: "sonarMount", part: "sensor-hcsr04", at: [0.105, 0.012, 0] },
            ],
          }
        : b,
    ),
    // The wheels listen to the L298N's channels (the actuator bridge's input ids).
    joints: car.joints?.map((j) => ({
      ...j,
      drive: { ...j.drive, input: j.id === "left" ? "l298n1:A" : "l298n1:B" },
    })),
    // The sonar's face is at the front edge of the plate.
    sensors: [{ part: "sonar1", kind: "sonar", position: [0.113, 0.012, 0] }],
  });
}

/** A 2 × 2 m room with a box in it. */
export function walledRoom(): WorldSpecInput {
  const h = 1;
  const wall = (from: [number, number], to: [number, number]) => ({
    from,
    to,
    height: 0.15,
    thickness: 0.02,
  });
  return {
    version: 1,
    name: "Walled room",
    floor: { kind: "flat", size: [2.4, 2.4] },
    walls: [
      wall([-h, -h], [h, -h]),
      wall([h, -h], [h, h]),
      wall([h, h], [-h, h]),
      wall([-h, h], [-h, -h]),
    ],
    obstacles: [
      { shape: "box", size: [0.2, 0.15, 0.2], position: [0.45, 0.075, -0.4], color: "#b45309" },
    ],
    spawn: { position: [-0.5, 0.3], heading: 0 },
  };
}

const part = (
  id: string,
  type: string,
  x: number,
  y: number,
  props: Project["parts"][0]["props"] = {},
) => ({
  id,
  type,
  x,
  y,
  rotation: 0 as const,
  props,
});
const wires = (...specs: string[]) =>
  specs.map((spec, i) => {
    const [from = "", to = "", color = "green"] = spec.split(" ");
    const ref = (s: string) => {
      const [p = "", pin = ""] = s.split(/:(.*)/s);
      return { part: p, pin };
    };
    return { id: `w${i + 1}`, from: ref(from), to: ref(to), color, points: [] };
  });

export const ROBOT_EXAMPLES: RobotExample[] = [
  {
    id: "robot-avoider",
    title: "Robot: 2WD obstacle avoider",
    summary:
      "A 2WD car in a walled room drives forward and turns away from walls (open the Sandbox tab).",
    project: {
      version: 1,
      board: "arduino-uno",
      parts: [
        part("uno", "arduino-uno", 0, 200),
        // Motor B (right) is the L298N's channel B: m2 in the RobotSpec.
        part("l298n1", "l298n", 230, 0, { enaJumper: false, enbJumper: false }),
        part("sonar1", "hc-sr04", 440, 40, { distance: 100 }),
      ],
      wires: wires(
        "l298n1:ENA uno:9",
        "l298n1:IN1 uno:8 blue",
        "l298n1:IN2 uno:7 orange",
        "l298n1:IN3 uno:5 yellow",
        "l298n1:IN4 uno:4 white",
        "l298n1:ENB uno:3 purple",
        "l298n1:12V uno:VIN red",
        "l298n1:GND uno:GND.2 black",
        "sonar1:VCC uno:5V red",
        "sonar1:TRIG uno:11",
        "sonar1:ECHO uno:12 blue",
        "sonar1:GND uno:GND.1 black",
      ),
      code: AVOIDER_SKETCH,
      robot: avoiderRobot(),
      world: walledRoom(),
    },
  },
];
