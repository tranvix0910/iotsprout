import type { Part, Project, Wire } from "@iotsprout/circuit";
import blinkHex from "@iotsprout/sim-core/fixtures/blink.hex";
import buttonHex from "@iotsprout/sim-core/fixtures/button.hex";
import analogHex from "@iotsprout/sim-core/fixtures/analog_read.hex";
import servoHex from "@iotsprout/sim-core/fixtures/servo.hex";
import toneHex from "@iotsprout/sim-core/fixtures/tone.hex";

/**
 * Built-in circuits with prebuilt firmware from sim-core's test fixtures. They drive the canvas
 * until the editor and compiler are wired in (Phase 5).
 */
export interface Example {
  id: string;
  title: string;
  /** What the sketch does, shown next to the picker. */
  summary: string;
  hex: string;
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
const project = (parts: Part[], wires: Wire[]): Project => ({
  version: 1,
  board: "arduino-uno",
  parts: [uno, ...parts],
  wires,
  code: "",
});

// Wire bend points are in canvas pixels. The board sits at (0, 200): its top header is at
// y = 209 and its bottom header at y = 391.5.
const ledCircuit = (color: string) => ({
  parts: [
    part("r1", "resistor", 130, 100, { resistance: 220 }),
    part("led1", "led", 60, 60, { color }),
  ],
  wires: [
    wire("w1", "uno:13", "r1:2", "orange", [
      [125, 150],
      [210, 150],
      [210, 105.65],
    ]),
    wire("w2", "r1:1", "led1:A", "green", [[85, 105.65]]),
    wire("w3", "led1:C", "uno:GND.1", "black", [
      [75, 130],
      [115.5, 130],
    ]),
  ],
});

export const EXAMPLES: Example[] = [
  {
    id: "blink",
    title: "Blink",
    summary: "Pin 13 turns the LED on and off every second.",
    hex: blinkHex,
    project: project(ledCircuit("red").parts, ledCircuit("red").wires),
  },
  {
    id: "button",
    title: "Button",
    summary: "Hold the button (pin 2, INPUT_PULLUP) to light the LED on pin 13.",
    hex: buttonHex,
    project: project(
      [
        part("btn1", "pushbutton", 300, 40, { color: "red", pressed: false }),
        ...ledCircuit("green").parts,
      ],
      [
        ...ledCircuit("green").wires,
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
    id: "servo",
    title: "Servo",
    summary: "The servo on pin 9 turns to 90°.",
    hex: servoHex,
    project: project(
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
    id: "tone",
    title: "Buzzer",
    summary: "tone(8, 440) plays an A on the buzzer. Turn your sound on.",
    hex: toneHex,
    project: project(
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
    id: "potentiometer",
    title: "Potentiometer",
    summary: "Turn the knob while running; the sketch prints analogRead(A0) to Serial.",
    hex: analogHex,
    project: project(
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
];
