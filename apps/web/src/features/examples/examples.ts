import type { Part, Project, Wire } from "@iotsprout/circuit";

/**
 * Starter examples: a circuit and a sketch that runs on it. The playground loads them from
 * its Examples menu; examples.compile.test.ts compiles and runs each one.
 */
export interface Example {
  id: string;
  title: string;
  /** What the sketch does, shown next to the picker. */
  summary: string;
  /** Circuit plus code (project.code). */
  project: Project;
}

const part = (id: string, type: string, x: number, y: number, props: Part["props"] = {}): Part => ({
  id,
  type,
  x,
  y,
  rotation: 0,
  props,
});

const wire = (
  id: string,
  from: string,
  to: string,
  color = "green",
  points: Wire["points"] = [],
): Wire => {
  const ref = (s: string) => {
    const [p = "", pin = ""] = s.split(/:(.*)/s);
    return { part: p, pin };
  };
  return { id, from: ref(from), to: ref(to), color, points };
};

const uno = part("uno", "arduino-uno", 0, 200);
const project = (code: string, parts: Part[], wires: Wire[]): Project => ({
  version: 1,
  board: "arduino-uno",
  parts: [uno, ...parts],
  wires,
  code,
});

// Wire bend points are in canvas pixels. The board sits at (0, 200): its top header is at
// y = 209 and its bottom header at y = 391.5. Pin 13 is at x = 125, pin 9 at x = 163.
/** An LED and resistor from a top-header pin to GND.1, placed above that pin. */
function ledOn(pin: string, pinX: number, n: number, color: string, ledX: number) {
  const r = `r${n}`;
  const led = `led${n}`;
  const rx = ledX + 70;
  return {
    parts: [
      part(r, "resistor", rx, 100, { resistance: 220 }),
      part(led, "led", ledX, 60, { color }),
    ],
    wires: [
      wire(`w${n}a`, `uno:${pin}`, `${r}:2`, "orange", [
        [pinX, 150 + n * 6],
        [rx + 80, 150 + n * 6],
        [rx + 80, 105.65],
      ]),
      wire(`w${n}b`, `${r}:1`, `${led}:A`, "green", [[ledX + 25, 105.65]]),
      wire(`w${n}c`, `${led}:C`, "uno:GND.1", "black", [
        [ledX + 15, 130 + n * 4],
        [115.5, 130 + n * 4],
      ]),
    ],
  };
}

const blinkCircuit = ledOn("13", 125, 1, "red", 60);

const BLINK = `// Blink: turn the LED on pin 13 on and off every second.
const int LED = 13;

void setup() {
  pinMode(LED, OUTPUT);
}

void loop() {
  digitalWrite(LED, HIGH);
  delay(1000);
  digitalWrite(LED, LOW);
  delay(1000);
}
`;

const BUTTON = `// Button: hold the button to light the LED.
// INPUT_PULLUP keeps pin 2 HIGH; pressing the button connects it to GND (LOW).
const int BUTTON = 2;
const int LED = 13;

void setup() {
  pinMode(BUTTON, INPUT_PULLUP);
  pinMode(LED, OUTPUT);
}

void loop() {
  bool pressed = digitalRead(BUTTON) == LOW;
  digitalWrite(LED, pressed ? HIGH : LOW);
}
`;

const FADE = `// Fade: analogWrite sets the LED brightness on PWM pin 9 (0 = off, 255 = full).
const int LED = 9;

void setup() {
  pinMode(LED, OUTPUT);
}

void loop() {
  for (int level = 0; level <= 255; level += 5) {
    analogWrite(LED, level);
    delay(30);
  }
  for (int level = 255; level >= 0; level -= 5) {
    analogWrite(LED, level);
    delay(30);
  }
}
`;

const SERIAL = `// Serial: print a greeting and a counter. Type in the Serial monitor to get an echo.
int count = 0;

void setup() {
  Serial.begin(9600);
  Serial.println("Hello from IoTSprout!");
}

void loop() {
  while (Serial.available()) {
    String line = Serial.readStringUntil('\\n');
    Serial.print("You sent: ");
    Serial.println(line);
  }
  Serial.print("count = ");
  Serial.println(count);
  count++;
  delay(500);
}
`;

const POT = `// Potentiometer: turn the knob and watch the value (0-1023) in the Serial plotter.
const int KNOB = A0;

void setup() {
  Serial.begin(9600);
}

void loop() {
  int value = analogRead(KNOB);
  Serial.println(value);
  delay(50);
}
`;

const SERVO = `// Servo: sweep from 0 to 180 degrees and back.
#include <Servo.h>

Servo servo;

void setup() {
  servo.attach(9);
}

void loop() {
  for (int angle = 0; angle <= 180; angle += 5) {
    servo.write(angle);
    delay(30);
  }
  for (int angle = 180; angle >= 0; angle -= 5) {
    servo.write(angle);
    delay(30);
  }
}
`;

const MELODY = `// Buzzer melody: play the first notes of "Twinkle, Twinkle, Little Star". Turn your sound on.
const int BUZZER = 8;

// Note frequencies in Hz.
const int NOTE_C4 = 262, NOTE_D4 = 294, NOTE_E4 = 330;
const int NOTE_F4 = 349, NOTE_G4 = 392, NOTE_A4 = 440;

// Each note and how many beats it lasts.
const int melody[] = {NOTE_C4, NOTE_C4, NOTE_G4, NOTE_G4, NOTE_A4, NOTE_A4, NOTE_G4,
                      NOTE_F4, NOTE_F4, NOTE_E4, NOTE_E4, NOTE_D4, NOTE_D4, NOTE_C4};
const int beats[] = {1, 1, 1, 1, 1, 1, 2, 1, 1, 1, 1, 1, 1, 2};
const int NOTES = sizeof(melody) / sizeof(melody[0]);
const int BEAT_MS = 300;

void setup() {}

void loop() {
  for (int i = 0; i < NOTES; i++) {
    int ms = beats[i] * BEAT_MS;
    tone(BUZZER, melody[i], ms * 0.9);
    delay(ms);
  }
  delay(1000);
}
`;

const TRAFFIC = `// Traffic light: green, then yellow, then red, over and over.
const int RED = 13;
const int YELLOW = 12;
const int GREEN = 11;

void setup() {
  pinMode(RED, OUTPUT);
  pinMode(YELLOW, OUTPUT);
  pinMode(GREEN, OUTPUT);
}

void light(int pin, int ms) {
  digitalWrite(RED, pin == RED);
  digitalWrite(YELLOW, pin == YELLOW);
  digitalWrite(GREEN, pin == GREEN);
  delay(ms);
}

void loop() {
  light(GREEN, 3000);
  light(YELLOW, 1000);
  light(RED, 3000);
}
`;

const red = ledOn("13", 125, 1, "red", 380);
const yellow = ledOn("12", 134.5, 2, "yellow", 220);
const green = ledOn("11", 144, 3, "green", 60);

export const EXAMPLES: Example[] = [
  {
    id: "blink",
    title: "Blink",
    summary: "Pin 13 turns the LED on and off every second.",
    project: project(BLINK, blinkCircuit.parts, blinkCircuit.wires),
  },
  {
    id: "button",
    title: "Button",
    summary: "Hold the button (pin 2, INPUT_PULLUP) to light the LED on pin 13.",
    project: project(
      BUTTON,
      [
        part("btn1", "pushbutton", 300, 40, { color: "red", pressed: false }),
        ...ledOn("13", 125, 1, "green", 60).parts,
      ],
      [
        ...ledOn("13", 125, 1, "green", 60).wires,
        wire("w4", "uno:2", "btn1:1.l", "blue", [[236.5, 53]]),
        wire("w5", "btn1:2.r", "uno:GND.3", "black", [
          [390, 72],
          [390, 420],
          [179, 420],
        ]),
      ],
    ),
  },
  {
    id: "fade",
    title: "Fade",
    summary: "analogWrite on pin 9 fades the LED up and down.",
    project: project(
      FADE,
      ledOn("9", 163, 1, "blue", 60).parts,
      ledOn("9", 163, 1, "blue", 60).wires,
    ),
  },
  {
    id: "serial",
    title: "Serial",
    summary: "Prints to the Serial monitor and echoes what you send.",
    project: project(SERIAL, [], []),
  },
  {
    id: "potentiometer",
    title: "Potentiometer",
    summary: "Turn the knob while running; analogRead(A0) shows in the Serial plotter.",
    project: project(
      POT,
      [part("pot1", "potentiometer", 300, 420, { value: 512 })],
      [
        wire("w1", "pot1:VCC", "uno:5V", "red", [
          [349, 530],
          [160, 530],
        ]),
        wire("w2", "pot1:SIG", "uno:A0", "green", [
          [339, 515],
          [208, 515],
        ]),
        wire("w3", "pot1:GND", "uno:GND.1", "black", [
          [329, 500],
          [290, 500],
          [290, 180],
          [115.5, 180],
        ]),
      ],
    ),
  },
  {
    id: "servo",
    title: "Servo",
    summary: "The servo on pin 9 sweeps from 0° to 180° and back.",
    project: project(
      SERVO,
      [part("servo1", "servo", 340, 40)],
      [
        wire("w1", "servo1:GND", "uno:GND.1", "black", [
          [280, 90],
          [280, 150],
          [115.5, 150],
        ]),
        wire("w2", "servo1:V+", "uno:5V", "red", [
          [290, 99.5],
          [290, 430],
          [160, 430],
        ]),
        wire("w3", "servo1:PWM", "uno:9", "orange", [
          [300, 109],
          [300, 170],
          [163, 170],
        ]),
      ],
    ),
  },
  {
    id: "melody",
    title: "Buzzer melody",
    summary: "tone() on pin 8 plays a tune on the buzzer. Turn your sound on.",
    project: project(
      MELODY,
      [part("bz1", "buzzer", 160, 40)],
      [
        wire("w1", "uno:8", "bz1:2", "orange", [
          [173, 160],
          [197, 160],
        ]),
        wire("w2", "bz1:1", "uno:GND.1", "black", [
          [187, 140],
          [115.5, 140],
        ]),
      ],
    ),
  },
  {
    id: "traffic-light",
    title: "Traffic light",
    summary: "Green, yellow and red LEDs on pins 11, 12 and 13 take turns.",
    project: project(
      TRAFFIC,
      [...red.parts, ...yellow.parts, ...green.parts],
      [...red.wires, ...yellow.wires, ...green.wires],
    ),
  },
];

export const exampleById = (id: string) => EXAMPLES.find((e) => e.id === id);
