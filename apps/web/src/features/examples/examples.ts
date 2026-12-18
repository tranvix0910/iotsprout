import type { Part, Project, Wire } from "@iotsprout/circuit";
import * as MODULE from "./moduleSketches";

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
const project = (
  code: string,
  parts: Part[],
  wires: Wire[],
  board: Project["board"] = "arduino-uno",
): Project => ({
  version: 1,
  board,
  parts: [board === "arduino-uno" ? uno : part("uno", board, 0, 200), ...parts],
  wires,
  code,
});
/** Wires from "a b color" specs, numbered w1, w2… Straight lines; tidy them on the canvas. */
const wires = (...specs: string[]) =>
  specs.map((spec, i) => {
    const [from = "", to = "", color = "green"] = spec.split(" ");
    return wire(`w${i + 1}`, from, to, color);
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

// --- One example per part family run by a device model ---------------------------------------

const LCD = `// LCD: print text on a 16x2 LCD with an I2C backpack (address 0x27), and count seconds.
#include <Wire.h>
#include <LiquidCrystal_I2C.h>

LiquidCrystal_I2C lcd(0x27, 16, 2);

void setup() {
  lcd.init();
  lcd.backlight();
  lcd.print("Hello, IoTSprout");
}

void loop() {
  lcd.setCursor(0, 1);
  lcd.print("Uptime: ");
  lcd.print(millis() / 1000);
  lcd.print(" s");
  delay(200);
}
`;

const OLED = `// OLED: draw text and shapes on a 128x64 SSD1306 display over I2C (address 0x3C).
#include <Wire.h>
#include <Adafruit_GFX.h>
#include <Adafruit_SSD1306.h>

Adafruit_SSD1306 display(128, 64, &Wire, -1);

void setup() {
  Serial.begin(9600);
  if (!display.begin(SSD1306_SWITCHCAPVCC, 0x3C)) {
    Serial.println("Display not found");
    for (;;) {}
  }
  display.clearDisplay();
  display.setTextSize(2);
  display.setTextColor(SSD1306_WHITE);
  display.setCursor(0, 0);
  display.print("IoTSprout");
  display.drawRect(0, 24, 60, 30, SSD1306_WHITE);
  display.fillCircle(96, 40, 14, SSD1306_WHITE);
  display.display();
  Serial.println("Drawn");
}

void loop() {}
`;

const KEYPAD = `// Keypad: print each key pressed on the 4x4 membrane keypad.
#include <Keypad.h>

const byte ROWS = 4;
const byte COLS = 4;
char keys[ROWS][COLS] = {
  {'1', '2', '3', 'A'},
  {'4', '5', '6', 'B'},
  {'7', '8', '9', 'C'},
  {'*', '0', '#', 'D'},
};
byte rowPins[ROWS] = {9, 8, 7, 6};
byte colPins[COLS] = {5, 4, 3, 2};
Keypad keypad = Keypad(makeKeymap(keys), rowPins, colPins, ROWS, COLS);

void setup() {
  Serial.begin(9600);
  Serial.println("Press a key");
}

void loop() {
  char key = keypad.getKey();
  if (key) {
    Serial.print("Key: ");
    Serial.println(key);
  }
}
`;

const IR = `// IR remote: decode the remote's buttons with IRremote and print each command.
#include <IRremote.hpp>

const int IR_PIN = 2;

void setup() {
  Serial.begin(9600);
  IrReceiver.begin(IR_PIN);
  Serial.println("Point the remote and press a button");
}

void loop() {
  if (IrReceiver.decode()) {
    if (!(IrReceiver.decodedIRData.flags & IRDATA_FLAGS_IS_REPEAT)) {
      Serial.print("Command: 0x");
      Serial.println(IrReceiver.decodedIRData.command, HEX);
    }
    IrReceiver.resume();
  }
}
`;

const DHT = `// DHT22: read temperature and humidity every 2 seconds.
// Select the sensor to change its readings.
#include <DHT.h>

DHT dht(2, DHT22);

void setup() {
  Serial.begin(9600);
  dht.begin();
}

void loop() {
  delay(2000);
  float t = dht.readTemperature();
  float h = dht.readHumidity();
  Serial.print("Temperature: ");
  Serial.print(t, 1);
  Serial.print(" C  Humidity: ");
  Serial.print(h, 1);
  Serial.println(" %");
}
`;

const ULTRASONIC = `// Ultrasonic: measure the distance with an HC-SR04. Select the sensor to move the obstacle.
const int TRIG = 9;
const int ECHO = 10;

void setup() {
  Serial.begin(9600);
  pinMode(TRIG, OUTPUT);
  pinMode(ECHO, INPUT);
}

void loop() {
  digitalWrite(TRIG, LOW);
  delayMicroseconds(2);
  digitalWrite(TRIG, HIGH);
  delayMicroseconds(10);
  digitalWrite(TRIG, LOW);
  unsigned long us = pulseIn(ECHO, HIGH, 30000UL);
  // Sound travels 0.0343 cm per microsecond (343 m/s), there and back.
  Serial.print("Distance: ");
  Serial.print(us * 0.0343 / 2, 0);
  Serial.println(" cm");
  delay(250);
}
`;

const NEOPIXEL = `// NeoPixel ring: a rainbow chases around a 16-LED ring.
#include <Adafruit_NeoPixel.h>

const int PIN = 6;
const int COUNT = 16;
Adafruit_NeoPixel ring(COUNT, PIN, NEO_GRB + NEO_KHZ800);

void setup() {
  ring.begin();
  ring.setBrightness(80);
}

void loop() {
  static uint16_t hue = 0;
  for (int i = 0; i < COUNT; i++) {
    ring.setPixelColor(i, ring.ColorHSV(hue + i * 65536L / COUNT));
  }
  ring.show();
  hue += 1024;
  delay(30);
}
`;

const STEPPER = `// Stepper: turn a bipolar stepper one full turn each way with the Stepper library.
#include <Stepper.h>

const int STEPS = 200; // full steps per turn
Stepper motor(STEPS, 8, 9, 10, 11);

void setup() {
  Serial.begin(9600);
  motor.setSpeed(60); // rpm
}

void loop() {
  Serial.println("clockwise");
  motor.step(STEPS);
  delay(500);
  Serial.println("counter-clockwise");
  motor.step(-STEPS);
  delay(500);
}
`;

const PICO_BLINK = `// Pico blink: Arduino-Pico on the Nano RP2040 Connect (an RP2040, like the Raspberry Pi
// Pico). The built-in LED and the LED on header D2 blink every half second.
const int LED = D2;

void setup() {
  pinMode(LED_BUILTIN, OUTPUT);
  pinMode(LED, OUTPUT);
  Serial.begin(115200);
}

void loop() {
  digitalWrite(LED_BUILTIN, HIGH);
  digitalWrite(LED, HIGH);
  Serial.println("on");
  delay(500);
  digitalWrite(LED_BUILTIN, LOW);
  digitalWrite(LED, LOW);
  Serial.println("off");
  delay(500);
}
`;

EXAMPLES.push(
  {
    id: "lcd",
    title: "LCD (I2C)",
    summary: "LiquidCrystal_I2C prints a greeting and the uptime on a 16x2 LCD.",
    project: project(
      LCD,
      [part("lcd1", "lcd1602-i2c", 320, 20, { pins: "i2c", address: 0x27 })],
      wires(
        "lcd1:GND uno:GND.2 black",
        "lcd1:VCC uno:5V red",
        "lcd1:SDA uno:A4",
        "lcd1:SCL uno:A5 blue",
      ),
    ),
  },
  {
    id: "oled",
    title: "OLED display",
    summary: "Adafruit_SSD1306 draws text, a rectangle and a circle on a 128x64 OLED.",
    project: project(
      OLED,
      [part("oled1", "ssd1306", 330, 40, { address: 0x3c })],
      wires(
        "oled1:GND uno:GND.2 black",
        "oled1:VIN uno:5V red",
        "oled1:DATA uno:A4",
        "oled1:CLK uno:A5 blue",
      ),
    ),
  },
  {
    id: "keypad",
    title: "Keypad",
    summary: "The Keypad library prints each key you press on the 4x4 keypad.",
    project: project(
      KEYPAD,
      [part("kp1", "membrane-keypad", 330, -120, { columns: "4", connector: true, pressed: "" })],
      wires(
        "kp1:R1 uno:9",
        "kp1:R2 uno:8",
        "kp1:R3 uno:7",
        "kp1:R4 uno:6",
        "kp1:C1 uno:5 blue",
        "kp1:C2 uno:4 blue",
        "kp1:C3 uno:3 blue",
        "kp1:C4 uno:2 blue",
      ),
    ),
  },
  {
    id: "ir-remote",
    title: "IR remote",
    summary: "IRremote decodes the remote's buttons and prints each NEC command.",
    project: project(
      IR,
      [part("ir1", "ir-receiver", 320, 60), part("remote1", "ir-remote", 420, -20)],
      wires("ir1:GND uno:GND.1 black", "ir1:VCC uno:5V red", "ir1:DAT uno:2"),
    ),
  },
  {
    id: "dht22",
    title: "Temperature and humidity",
    summary: "The DHT library reads the DHT22 every 2 s. Select the sensor to change its values.",
    project: project(
      DHT,
      [part("dht1", "dht22", 320, 40, { temperature: 24, humidity: 40 })],
      wires("dht1:VCC uno:5V red", "dht1:SDA uno:2", "dht1:GND uno:GND.1 black"),
    ),
  },
  {
    id: "ultrasonic",
    title: "Ultrasonic distance",
    summary: "pulseIn times the HC-SR04's echo and prints the distance in cm.",
    project: project(
      ULTRASONIC,
      [part("sonar1", "hc-sr04", 300, 40, { distance: 100 })],
      wires(
        "sonar1:VCC uno:5V red",
        "sonar1:TRIG uno:9",
        "sonar1:ECHO uno:10 blue",
        "sonar1:GND uno:GND.1 black",
      ),
    ),
  },
  {
    id: "neopixel",
    title: "NeoPixel ring",
    summary: "Adafruit_NeoPixel chases a rainbow around a 16-LED ring.",
    project: project(
      NEOPIXEL,
      [part("ring1", "led-ring", 320, 20, { pixels: 16 })],
      wires("ring1:GND uno:GND.1 black", "ring1:VCC uno:5V red", "ring1:DIN uno:6"),
    ),
  },
  {
    id: "stepper",
    title: "Stepper motor",
    summary: "The Stepper library turns the motor one full turn each way.",
    project: project(
      STEPPER,
      [part("motor1", "stepper-motor", 320, -60, { size: "23" })],
      wires(
        "motor1:A+ uno:8",
        "motor1:A- uno:9 blue",
        "motor1:B+ uno:10 orange",
        "motor1:B- uno:11 yellow",
      ),
    ),
  },
  {
    id: "pico-blink",
    title: "Pico blink (RP2040)",
    summary: "Arduino-Pico on the Nano RP2040 Connect blinks the built-in LED and an LED on D2.",
    project: project(
      PICO_BLINK,
      [
        part("r1", "resistor", 220, 100, { resistance: 220 }),
        part("led1", "led", 160, 60, { color: "green" }),
      ],
      wires("uno:D2 r1:2 orange", "r1:1 led1:A", "led1:C uno:GND.1 black"),
      "nano-rp2040-connect",
    ),
  },
);

// Modules and sensors IoTSprout draws itself.
EXAMPLES.push(
  {
    id: "epaper",
    title: "E-paper display",
    summary:
      'Raw SSD1680 commands over SPI draw a title, a circle and a refresh count on a 2.9" e-paper.',
    project: project(
      MODULE.EPAPER,
      [part("epd1", "epaper-290", 330, 0, { size: "2.9" })],
      wires(
        "epd1:VCC uno:5V red",
        "epd1:GND uno:GND.2 black",
        "epd1:DIN uno:11 blue",
        "epd1:CLK uno:13 yellow",
        "epd1:CS uno:10 orange",
        "epd1:DC uno:9 green",
        "epd1:RST uno:8 white",
        "epd1:BUSY uno:7 purple",
      ),
    ),
  },
  {
    id: "epaper-213-bwr",
    title: 'E-paper 2.13" black/white/red',
    summary: 'Writes the black and red RAMs of a 2.13" tricolour panel (SSD1680) and refreshes it.',
    project: project(
      MODULE.EPAPER_213_BWR,
      [part("epd1", "epaper-213-bwr", 330, 0, { size: "2.13-bwr" })],
      wires(
        "epd1:VCC uno:5V red",
        "epd1:GND uno:GND.2 black",
        "epd1:DIN uno:11 blue",
        "epd1:CLK uno:13 yellow",
        "epd1:CS uno:10 orange",
        "epd1:DC uno:9 green",
        "epd1:RST uno:8 white",
        "epd1:BUSY uno:7 purple",
      ),
    ),
  },
  {
    id: "epaper-290-bwr",
    title: 'E-paper 2.9" black/white/red',
    summary: 'Writes the black and red RAMs of a 2.9" tricolour panel (SSD1680) and refreshes it.',
    project: project(
      MODULE.EPAPER_290_BWR,
      [part("epd1", "epaper-290-bwr", 330, 0, { size: "2.9-bwr" })],
      wires(
        "epd1:VCC uno:5V red",
        "epd1:GND uno:GND.2 black",
        "epd1:DIN uno:11 blue",
        "epd1:CLK uno:13 yellow",
        "epd1:CS uno:10 orange",
        "epd1:DC uno:9 green",
        "epd1:RST uno:8 white",
        "epd1:BUSY uno:7 purple",
      ),
    ),
  },
  {
    id: "epaper-420",
    title: 'E-paper 4.2"',
    summary: 'Draws a border and a circle on a 4.2" 400x300 black-and-white panel.',
    project: project(
      MODULE.EPAPER_420,
      [part("epd1", "epaper-420", 330, 0, { size: "4.2" })],
      wires(
        "epd1:VCC uno:5V red",
        "epd1:GND uno:GND.2 black",
        "epd1:DIN uno:11 blue",
        "epd1:CLK uno:13 yellow",
        "epd1:CS uno:10 orange",
        "epd1:DC uno:9 green",
        "epd1:RST uno:8 white",
        "epd1:BUSY uno:7 purple",
      ),
    ),
  },
  {
    id: "epaper-565",
    title: 'E-paper 5.65" seven-colour',
    summary: 'Streams seven colour bars to a 5.65" ACeP panel, two pixels per byte.',
    project: project(
      MODULE.EPAPER_565,
      [part("epd1", "epaper-565", 330, 0, { size: "5.65" })],
      wires(
        "epd1:VCC uno:5V red",
        "epd1:GND uno:GND.2 black",
        "epd1:DIN uno:11 blue",
        "epd1:CLK uno:13 yellow",
        "epd1:CS uno:10 orange",
        "epd1:DC uno:9 green",
        "epd1:RST uno:8 white",
        "epd1:BUSY uno:7 purple",
      ),
    ),
  },
  {
    id: "epaper-750",
    title: 'E-paper 7.5"',
    summary: 'Full refresh of a 7.5" UC8179 panel, then a partial refresh of one corner.',
    project: project(
      MODULE.EPAPER_750,
      [part("epd1", "epaper-750", 330, 0, { size: "7.5" })],
      wires(
        "epd1:VCC uno:5V red",
        "epd1:GND uno:GND.2 black",
        "epd1:DIN uno:11 blue",
        "epd1:CLK uno:13 yellow",
        "epd1:CS uno:10 orange",
        "epd1:DC uno:9 green",
        "epd1:RST uno:8 white",
        "epd1:BUSY uno:7 purple",
      ),
    ),
  },
  {
    id: "oled-i2c",
    title: "OLED (4-pin I2C)",
    summary:
      "Adafruit_SSD1306 shows a title, the uptime and a progress bar on a 4-pin OLED module.",
    project: project(
      MODULE.OLED_I2C,
      [part("oled1", "ssd1306-i2c", 330, 40, { address: 0x3c })],
      wires(
        "oled1:GND uno:GND.2 black",
        "oled1:VCC uno:5V red",
        "oled1:SCL uno:A5 blue",
        "oled1:SDA uno:A4",
      ),
    ),
  },
  {
    id: "bmp280",
    title: "Pressure sensor (BMP280)",
    summary:
      "The Adafruit BMP280 library prints temperature, pressure and altitude. Select the sensor to change them.",
    project: project(
      MODULE.BMP280,
      [part("bmp1", "bmp280", 330, 60, { temperature: 22, pressure: 1013.25 })],
      wires(
        "bmp1:VCC uno:5V red",
        "bmp1:GND uno:GND.2 black",
        "bmp1:SCL uno:A5 blue",
        "bmp1:SDA uno:A4",
        "bmp1:CSB uno:5V red",
        "bmp1:SDO uno:GND.3 black",
      ),
    ),
  },
  {
    id: "photodiode",
    title: "Photodiode light sensor",
    summary:
      "analogRead turns the photodiode's AO into lux; DO switches the built-in LED. Select it to change the light.",
    project: project(
      MODULE.PHOTODIODE,
      [part("pd1", "photodiode-module", 320, 60, { lux: 300, threshold: 1 })],
      wires(
        "pd1:VCC uno:5V red",
        "pd1:GND uno:GND.2 black",
        "pd1:DO uno:2",
        "pd1:AO uno:A0 orange",
      ),
    ),
  },
  {
    id: "dht11",
    title: "Temperature and humidity (DHT11)",
    summary:
      "The DHT sensor library reads whole degrees and percent every 2 s. Select it to change them.",
    project: project(
      MODULE.DHT11,
      [part("dht1", "dht11", 300, 60, { temperature: 24, humidity: 40 })],
      wires("dht1:VCC uno:5V red", "dht1:GND uno:GND.2 black", "dht1:DATA uno:2"),
    ),
  },
  {
    id: "ds18b20",
    title: "1-Wire thermometer (DS18B20)",
    summary:
      "OneWire and DallasTemperature read the sensor on pin 2 once a second. Select it to change it.",
    project: project(
      MODULE.DS18B20,
      [part("ds1", "ds18b20", 300, 60, { temperature: 22 })],
      wires("ds1:VDD uno:5V red", "ds1:GND uno:GND.2 black", "ds1:DQ uno:2"),
    ),
  },
  {
    id: "soil-moisture",
    title: "Soil moisture sensor",
    summary:
      "analogRead turns AOUT into a moisture percentage; the LED asks for water when it is dry.",
    project: project(
      MODULE.SOIL_MOISTURE,
      [part("soil1", "soil-moisture", 320, 60, { moisture: 30 })],
      wires("soil1:VCC uno:5V red", "soil1:GND uno:GND.2 black", "soil1:AOUT uno:A0 orange"),
    ),
  },
  {
    id: "ttp223",
    title: "Touch sensor (TTP223)",
    summary: "Each tap on the touch pad toggles the built-in LED. Tap the pad while running.",
    project: project(
      MODULE.TTP223,
      [part("touch1", "ttp223", 320, 60)],
      wires("touch1:VCC uno:5V red", "touch1:GND uno:GND.2 black", "touch1:SIG uno:2"),
    ),
  },
  {
    id: "line-sensor",
    title: "Line tracking sensor",
    summary:
      "Three TCRT5000 channels tell a line follower which way to steer. Select it to move the line.",
    project: project(
      MODULE.LINE_SENSOR,
      [part("line1", "line-sensor", 300, 40, { line2: true })],
      wires(
        "line1:VCC uno:5V red",
        "line1:GND uno:GND.2 black",
        "line1:OUT1 uno:2",
        "line1:OUT2 uno:3 blue",
        "line1:OUT3 uno:4 yellow",
      ),
    ),
  },
  {
    id: "gps",
    title: "GPS (NEO-6M)",
    summary:
      "The sketch parses the module's NMEA $GPGGA sentences and prints the position. Select it to move it.",
    project: project(
      MODULE.GPS,
      [part("gps1", "gps-neo6m", 330, 40, { latitude: 48.85837, longitude: 2.294481 })],
      wires(
        "gps1:VCC uno:5V red",
        "gps1:GND uno:GND.2 black",
        "gps1:TX uno:0 yellow",
        "gps1:RX uno:1 blue",
      ),
    ),
  },
  {
    id: "ds3231",
    title: "Real-time clock (DS3231)",
    summary:
      "RTClib prints the time and temperature each second; alarm 1 pulls INT/SQW low after 3 s.",
    project: project(
      MODULE.DS3231,
      [part("rtc1", "ds3231", 330, 60, { initTime: "now", temperature: 25 })],
      wires(
        "rtc1:GND uno:GND.2 black",
        "rtc1:VCC uno:5V red",
        "rtc1:SDA uno:A4",
        "rtc1:SCL uno:A5 blue",
        "rtc1:SQW uno:2 orange",
      ),
    ),
  },
  {
    id: "a4988",
    title: "Stepper driver (A4988)",
    summary: "STEP and DIR pulses turn the motor one turn forward and half a turn back.",
    project: project(
      MODULE.A4988,
      [part("drv1", "a4988", 330, 60, { stepsPerRev: 200 })],
      wires(
        "drv1:STEP uno:3",
        "drv1:DIR uno:4 blue",
        "drv1:EN uno:5 orange",
        "drv1:VDD uno:5V red",
        "drv1:VMOT uno:VIN red",
        "drv1:GND.1 uno:GND.2 black",
        "drv1:GND.2 uno:GND.3 black",
        "drv1:SLP drv1:RST white",
      ),
    ),
  },
  {
    id: "l293d",
    title: "DC motor driver (L293D)",
    summary: "analogWrite on EN1 ramps motor 1's speed; IN1 and IN2 choose the direction.",
    project: project(
      MODULE.L293D,
      [part("hb1", "l293d", 330, 60, { rpm: 120 })],
      wires(
        "hb1:EN1 uno:9",
        "hb1:IN1 uno:8 blue",
        "hb1:IN2 uno:7 orange",
        "hb1:VCC1 uno:5V red",
        "hb1:VCC2 uno:VIN red",
        "hb1:GND.1 uno:GND.2 black",
      ),
    ),
  },
  {
    id: "dc-motor",
    title: "DC motor",
    summary: "An L293D spins a DC motor at full and half speed (PWM), then backward, then brakes.",
    project: project(
      MODULE.DC_MOTOR,
      [part("hb1", "l293d", 330, 60, { rpm: 120 }), part("motor1", "dc-motor", 440, -30)],
      wires(
        "hb1:EN1 uno:9",
        "hb1:IN1 uno:8 blue",
        "hb1:IN2 uno:7 orange",
        "hb1:VCC1 uno:5V red",
        "hb1:VCC2 uno:VIN red",
        "hb1:GND.1 uno:GND.2 black",
        "motor1:+ hb1:OUT1 red",
        "motor1:- hb1:OUT2 black",
      ),
    ),
  },
  {
    id: "l298n",
    title: "Dual motor driver (L298N)",
    summary: "PWM on ENA sets motor A's speed; motor B runs at full speed through its ENB jumper.",
    project: project(
      MODULE.L298N,
      [
        part("drv1", "l298n", 200, 30, { enaJumper: false, enbJumper: true }),
        part("motorA", "dc-motor", 90, -40),
        part("motorB", "dc-motor", 350, -40),
      ],
      wires(
        "drv1:ENA uno:9",
        "drv1:IN1 uno:8 blue",
        "drv1:IN2 uno:7 orange",
        "drv1:IN3 uno:5 yellow",
        "drv1:IN4 uno:4 white",
        "drv1:12V uno:VIN red",
        "drv1:GND uno:GND.2 black",
        "motorA:+ drv1:OUT1 red",
        "motorA:- drv1:OUT2 black",
        "motorB:+ drv1:OUT3 red",
        "motorB:- drv1:OUT4 black",
      ),
    ),
  },
  {
    id: "uln2003",
    title: "28BYJ-48 geared motor (ULN2003)",
    summary:
      "One output turn with 2048 full steps (Stepper library), one back with 4096 half steps.",
    project: project(
      MODULE.ULN2003,
      [part("step1", "uln2003-stepper", 330, 40)],
      wires(
        "step1:IN1 uno:8",
        "step1:IN2 uno:9 blue",
        "step1:IN3 uno:10 orange",
        "step1:IN4 uno:11 yellow",
        "step1:VCC uno:5V red",
        "step1:GND uno:GND.2 black",
      ),
    ),
  },
  {
    id: "relay-module",
    title: "Relay module",
    summary: "Two active-low relays switch two LEDs on and off in turn through their NO contacts.",
    project: project(
      MODULE.RELAY_MODULE,
      [
        part("relay1", "relay-module-2", 330, 40, { trigger: "low" }),
        part("r1", "resistor", 470, 0, { resistance: 220 }),
        part("led1", "led", 520, -40, { color: "yellow" }),
        part("r2", "resistor", 470, 90, { resistance: 220 }),
        part("led2", "led", 520, 50, { color: "orange" }),
      ],
      wires(
        "relay1:VCC uno:5V red",
        "relay1:GND uno:GND.2 black",
        "relay1:IN1 uno:7",
        "relay1:IN2 uno:6 blue",
        "relay1:COM1 uno:5V red",
        "relay1:COM2 uno:5V red",
        "relay1:NO1 r1:1 yellow",
        "r1:2 led1:A yellow",
        "led1:C uno:GND.1 black",
        "relay1:NO2 r2:1 orange",
        "r2:2 led2:A orange",
        "led2:C uno:GND.3 black",
      ),
    ),
  },
);

// Displays and RFID: MAX7219 matrices, the TM1637 clock display, the RC522 reader.
EXAMPLES.push(
  {
    id: "max7219-matrix",
    title: "LED matrix (MAX7219)",
    summary: "LedControl draws a smiley on the 8x8 matrix, then runs a dot across every LED.",
    project: project(
      MODULE.MAX7219_MATRIX,
      [part("mx1", "max7219-matrix", 360, 40)],
      wires(
        "mx1:VCC uno:5V red",
        "mx1:GND uno:GND.2 black",
        "mx1:DIN uno:11",
        "mx1:CS uno:10 orange",
        "mx1:CLK uno:13 blue",
      ),
    ),
  },
  {
    id: "max7219-matrix-4",
    title: "LED matrix 4-in-1 (MAX7219)",
    summary: "Four chained MAX7219 matrices scroll a message from right to left.",
    project: project(
      MODULE.MAX7219_MATRIX_4,
      [part("mx1", "max7219-matrix-4", 0, 40)],
      wires(
        "mx1:VCC uno:5V red",
        "mx1:GND uno:GND.2 black",
        "mx1:DIN uno:11",
        "mx1:CS uno:10 orange",
        "mx1:CLK uno:13 blue",
      ),
    ),
  },
  {
    id: "tm1637",
    title: "4-digit display (TM1637)",
    summary:
      "TM1637Display counts minutes and seconds with a blinking colon and rising brightness.",
    project: project(
      MODULE.TM1637,
      [part("disp1", "tm1637", 330, 60)],
      wires(
        "disp1:CLK uno:2",
        "disp1:DIO uno:3 blue",
        "disp1:VCC uno:5V red",
        "disp1:GND uno:GND.2 black",
      ),
    ),
  },
  {
    id: "mfrc522",
    title: "RFID reader (RC522)",
    summary:
      "The MFRC522 library prints the UID and block 4 of the card. Select the reader to present or remove the card.",
    project: project(
      MODULE.MFRC522_READER,
      [part("rfid1", "mfrc522", 330, -60, { card: false, uid: "DE AD BE EF" })],
      wires(
        "rfid1:SDA uno:10 orange",
        "rfid1:SCK uno:13 blue",
        "rfid1:MOSI uno:11",
        "rfid1:MISO uno:12 yellow",
        "rfid1:RST uno:9 white",
        "rfid1:GND uno:GND.2 black",
        "rfid1:3.3V uno:3.3V red",
      ),
    ),
  },
  {
    id: "tb6612",
    title: "Robot motor driver (TB6612FNG)",
    summary: "Two DC motors forward, then spinning in place, then standby: a robot car's drive.",
    project: project(
      MODULE.TB6612,
      [
        part("tb1", "tb6612", 330, 40),
        part("motorA", "dc-motor", 460, -30),
        part("motorB", "dc-motor", 460, 100),
      ],
      wires(
        "tb1:PWMA uno:5",
        "tb1:AIN1 uno:7 blue",
        "tb1:AIN2 uno:8 orange",
        "tb1:STBY uno:9 white",
        "tb1:BIN1 uno:4 yellow",
        "tb1:BIN2 uno:2 blue",
        "tb1:PWMB uno:6",
        "tb1:GND.1 uno:GND.2 black",
        "tb1:VCC uno:5V red",
        "tb1:VM uno:VIN red",
        "tb1:GND.2 uno:GND.3 black",
        "motorA:+ tb1:AO1 red",
        "motorA:- tb1:AO2 black",
        "motorB:+ tb1:BO1 red",
        "motorB:- tb1:BO2 black",
      ),
    ),
  },
  {
    id: "pca9685",
    title: "16-channel servo driver (PCA9685)",
    summary: "Two servos on a PCA9685 sweep in opposite directions, set over I2C.",
    project: project(
      MODULE.PCA9685_SERVOS,
      [
        part("pca1", "pca9685", 300, 150),
        part("servo0", "servo", 110, -30),
        part("servo1", "servo", 340, -30),
      ],
      wires(
        "pca1:GND uno:GND.2 black",
        "pca1:SCL uno:A5 blue",
        "pca1:SDA uno:A4",
        "pca1:VCC uno:5V red",
        "pca1:V+ uno:5V red",
        "servo0:PWM pca1:PWM0 orange",
        "servo0:V+ uno:5V red",
        "servo0:GND uno:GND.3 black",
        "servo1:PWM pca1:PWM1 orange",
        "servo1:V+ uno:5V red",
        "servo1:GND uno:GND.3 black",
      ),
    ),
  },
  {
    id: "esc",
    title: "Brushless motor and ESC",
    summary: "The ESC arms at minimum throttle, then the propeller speeds up in 10% steps.",
    project: project(
      MODULE.ESC,
      [part("esc1", "esc", 330, 60, { kv: 2300, volts: 11.1 })],
      wires("esc1:SIG uno:9 orange", "esc1:GND uno:GND.2 black", "esc1:VBAT uno:VIN red"),
    ),
  },
);

// Robot sensors (Phase 15): distance, compass, depth, power, colour, line, encoders, RC, wind, lidar.
const i2c = (id: string) =>
  wires(
    `${id}:VCC uno:5V red`,
    `${id}:GND uno:GND.2 black`,
    `${id}:SCL uno:A5 blue`,
    `${id}:SDA uno:A4`,
  );
EXAMPLES.push(
  {
    id: "vl53l0x",
    title: "Laser distance (VL53L0X)",
    summary:
      "The Pololu VL53L0X library prints the distance in mm. Select the sensor to move the target.",
    project: project(
      MODULE.VL53L0X,
      [part("tof1", "vl53l0x", 330, 60, { distance: 500 })],
      i2c("tof1"),
    ),
  },
  {
    id: "vl53l1x",
    title: "Long-range laser distance (VL53L1X)",
    summary:
      "Continuous ranging up to 4 m with the range status. Select the sensor to move the target.",
    project: project(
      MODULE.VL53L1X,
      [part("tof1", "vl53l1x", 330, 60, { distance: 1500 })],
      i2c("tof1"),
    ),
  },
  {
    id: "qmc5883l",
    title: "Compass (QMC5883L)",
    summary:
      "Raw field registers and the heading from magnetic north. Select the module to turn it.",
    project: project(
      MODULE.QMC5883L,
      [part("mag1", "qmc5883l", 330, 60, { heading: 30 })],
      i2c("mag1"),
    ),
  },
  {
    id: "hmc5883l",
    title: "Compass (HMC5883L)",
    summary:
      "The Honeywell compass in continuous mode, axes X, Z, Y. Select the module to turn it.",
    project: project(
      MODULE.HMC5883L,
      [part("mag1", "hmc5883l", 330, 60, { heading: 30 })],
      i2c("mag1"),
    ),
  },
  {
    id: "ms5837",
    title: "Depth sensor (MS5837)",
    summary:
      "Pressure, water temperature and depth from the Blue Robotics library. Select it to dive.",
    project: project(
      MODULE.MS5837,
      [part("depth1", "ms5837", 330, 60, { depth: 1.5 })],
      i2c("depth1"),
    ),
  },
  {
    id: "ina219",
    title: "Battery monitor (INA219)",
    summary:
      "Bus voltage, current and power of a 2S battery. Select the module to change the load.",
    project: project(
      MODULE.INA219,
      [part("ina1", "ina219", 330, 60, { busVoltage: 7.4, current: 0.35 })],
      i2c("ina1"),
    ),
  },
  {
    id: "tcs34725",
    title: "Colour sensor (TCS34725)",
    summary:
      "Raw RGB and clear counts and the colour's name. Select the sensor to change the surface.",
    project: project(MODULE.TCS34725, [part("rgb1", "tcs34725", 330, 60)], i2c("rgb1")),
  },
  {
    id: "robot-inputs",
    title: "Robot inputs: obstacle, bumper, encoder, line array",
    summary:
      "An IR obstacle sensor, a bumper, a wheel encoder and a QTR-8RC array in one sketch. Select each part to change what it senses.",
    project: project(
      MODULE.ROBOT_INPUTS,
      [
        part("ir1", "ir-obstacle", 400, -40, { distance: 40 }),
        part("bump1", "limit-switch", 400, 20),
        part("enc1", "wheel-encoder", 400, 80),
        part("qtr1", "qtr-8", 90, 40, { line: "00011000" }),
      ],
      wires(
        "ir1:VCC uno:5V red",
        "ir1:GND uno:GND.2 black",
        "ir1:OUT uno:2 yellow",
        "bump1:VCC uno:5V red",
        "bump1:GND uno:GND.2 black",
        "bump1:SIG uno:3 orange",
        "enc1:VCC uno:5V red",
        "enc1:GND uno:GND.2 black",
        "enc1:A uno:4",
        "enc1:B uno:5 blue",
        "qtr1:VCC uno:5V red",
        "qtr1:GND uno:GND.3 black",
        "qtr1:1 uno:6",
        "qtr1:2 uno:7",
        "qtr1:3 uno:8",
        "qtr1:4 uno:9",
        "qtr1:5 uno:10",
        "qtr1:6 uno:11",
        "qtr1:7 uno:12",
        "qtr1:8 uno:13",
      ),
    ),
  },
  {
    id: "rc-ppm",
    title: "RC receiver (PPM)",
    summary: "Decodes the PPM pulse train with an interrupt and prints channels 1–4 in µs.",
    project: project(
      MODULE.RC_PPM,
      [part("rx1", "rc-receiver", 330, 40, { ch1: 1200, ch2: 1800 })],
      wires("rx1:VCC uno:5V red", "rx1:GND uno:GND.2 black", "rx1:PPM uno:2 yellow"),
    ),
  },
  {
    id: "rc-sbus",
    title: "RC receiver (SBUS, Mega)",
    summary:
      "Reads SBUS frames on the Mega's Serial1 and prints channels 1–4 and the failsafe flag.",
    project: project(
      MODULE.RC_SBUS,
      [part("rx1", "rc-receiver", 420, -60, { inverted: false })],
      wires("rx1:VCC uno:5V red", "rx1:GND uno:GND.2 black", "rx1:SBUS uno:19 yellow"),
      "arduino-mega",
    ),
  },
  {
    id: "wind-sensor",
    title: "Wind vane and anemometer",
    summary:
      "Wind direction from the vane's resistor ladder and speed from the cup switch closures.",
    project: project(
      MODULE.WIND,
      [part("wind1", "wind-sensor", 330, 30, { speed: 24, direction: 225 })],
      wires("wind1:GND uno:GND.2 black", "wind1:VANE uno:A0 yellow", "wind1:SPEED uno:2 blue"),
    ),
  },
  {
    id: "rplidar",
    title: "360° lidar (RPLIDAR A1, Mega)",
    summary:
      "Starts a scan and prints the nearest distance ahead, right, behind and left on each turn.",
    project: project(
      MODULE.LIDAR,
      [part("lidar1", "rplidar-a1", 420, -100)],
      wires(
        "lidar1:VCC uno:5V red",
        "lidar1:GND uno:GND.2 black",
        "lidar1:TX uno:19 yellow",
        "lidar1:RX uno:18 blue",
      ),
      "arduino-mega",
    ),
  },
);

export const exampleById = (id: string) => EXAMPLES.find((e) => e.id === id);
