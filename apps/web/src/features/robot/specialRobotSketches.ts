import { PCA_DRIVER } from "./leggedSketches";

/*
 * Arduino sketches of the special robots (T15.33, plan X1–X6). Each is the starter project
 * opened from its /robotics page and the reference solution of its lesson in
 * content/courses/special-robots (specialLessons.ts builds the lesson files from them).
 */

export const CLIMBER_SKETCH = `// Wall climber: a ducted fan sucks the robot onto the wall, then the wheels drive it up.
// The ESC on D10 runs the fan; the L298N drives the wheels (ENA D6, IN1 D8, IN2 D7 left;
// ENB D5, IN3 D4, IN4 D2 right). A VL53L0X on the tail looks down the wall at the floor.
#include <Servo.h>
#include <Wire.h>
#include <VL53L0X.h>

const int ENA = 6, IN1 = 8, IN2 = 7, ENB = 5, IN3 = 4, IN4 = 2;
const int ESC_PIN = 10;
const int TARGET_MM = 1000;  // climb until the nose is 1 m up
const int HOLD = 90;         // duty that holds the robot still against gravity
const int KP = 2;            // extra duty per mm below the target

Servo esc;
VL53L0X tof;

void drive(int speed) {
  digitalWrite(IN1, speed >= 0 ? HIGH : LOW);
  digitalWrite(IN2, speed >= 0 ? LOW : HIGH);
  digitalWrite(IN3, speed >= 0 ? HIGH : LOW);
  digitalWrite(IN4, speed >= 0 ? LOW : HIGH);
  analogWrite(ENA, abs(speed));
  analogWrite(ENB, abs(speed));
}

void setup() {
  Serial.begin(115200);
  int outs[] = {ENA, IN1, IN2, ENB, IN3, IN4};
  for (int p : outs) pinMode(p, OUTPUT);
  drive(0);
  Wire.begin();
  tof.setTimeout(100);
  tof.init();

  // Arm the ESC: it needs a low throttle for a second before it spins the fan.
  esc.attach(ESC_PIN, 1000, 2000);
  esc.writeMicroseconds(1000);
  delay(1200);
  // Full suction, and give the air under the skirt time to reach full pressure.
  esc.writeMicroseconds(2000);
  delay(800);
  Serial.println("suction on");
}

bool atTop = false;

void loop() {
  int height = tof.readRangeSingleMillimeters();
  // Under 30 mm or over 2 m the VL53L0X reports 8190 or more: no valid reading.
  bool valid = height < 2000;
  Serial.print("height ");
  Serial.println(height);
  if (valid && height >= TARGET_MM && !atTop) {
    atTop = true;
    Serial.println("top");
  }
  if (atTop) {
    // Hold on. A gear motor at duty 0 only brakes softly, and the robot would roll back down:
    // HOLD balances its weight, and the height error corrects any drift (a P controller).
    int err = valid ? TARGET_MM - height : 0;
    drive(constrain(HOLD + KP * err, -255, 255));
  } else {
    drive(200);
  }
  delay(20);
}
`;

export const CABLE_SKETCH = `// Cable climber: two motorised wheels squeeze a vertical cable and drive the robot up it.
// L298N channel A (ENA D6, IN1 D8, IN2 D7) drives both wheel motors. The limit switch on top
// (D2, LOW when pressed) touches the stop at the top of the cable.
const int ENA = 6, IN1 = 8, IN2 = 7;
const int LIMIT = 2;
// Duty that holds the robot still on the cable: the motors' torque just balances its weight.
const int HOLD = 60;

void drive(int speed) {
  digitalWrite(IN1, speed >= 0 ? HIGH : LOW);
  digitalWrite(IN2, speed >= 0 ? LOW : HIGH);
  analogWrite(ENA, abs(speed));
}

void setup() {
  Serial.begin(115200);
  pinMode(ENA, OUTPUT);
  pinMode(IN1, OUTPUT);
  pinMode(IN2, OUTPUT);
  pinMode(LIMIT, INPUT_PULLUP);
  Serial.println("climbing");
}

void loop() {
  if (digitalRead(LIMIT) == LOW) {
    // At the top: hold, so the robot neither climbs into the stop nor slides back down.
    drive(HOLD);
    Serial.println("top");
    while (true) delay(1000);
  }
  drive(255);
}
`;

export const SPHERE_SKETCH = `// Sphere robot: a pendulum hangs from the shell's axle. Turning the motor swings the pendulum
// forward; its weight then sits ahead of the contact point, and the shell rolls forward under
// it. L298N channel A (ENA D6, IN1 D8, IN2 D7) drives the motor.
// Plan: roll forward for ROLL_MS, brake by swinging the pendulum back for BRAKE_MS, then stop.
const int ENA = 6, IN1 = 8, IN2 = 7;
const unsigned long ROLL_MS = 1300, BRAKE_MS = 1000;
const int SPEED = 128;  // half power

void drive(int speed) {
  digitalWrite(IN1, speed >= 0 ? HIGH : LOW);
  digitalWrite(IN2, speed >= 0 ? LOW : HIGH);
  analogWrite(ENA, abs(speed));
}

void setup() {
  Serial.begin(115200);
  pinMode(ENA, OUTPUT);
  pinMode(IN1, OUTPUT);
  pinMode(IN2, OUTPUT);

  Serial.println("roll");
  drive(SPEED);
  delay(ROLL_MS);

  Serial.println("brake");
  drive(-SPEED);
  delay(BRAKE_MS);

  // The motor's winding now brakes the pendulum to the shell, so the rocking dies away.
  drive(0);
  Serial.println("stopped");
}

void loop() {}
`;

export const SNAKE_SKETCH = `// Snake robot: 7 SG90 servos on a PCA9685 (channels 0-6, head first) bend 8 segments.
// Serpentine gait: each joint follows the same sine wave, a little later than the joint in
// front, so a wave of bends travels from head to tail. The skids slide easily along the body
// and grip sideways, so the wave pushes the snake forward.
${PCA_DRIVER}
const int JOINTS = 7;
const float AMPLITUDE = 30;   // degrees each joint swings either side
const float FREQ = 0.8;       // waves per second
const float LAG = 0.9;        // phase between neighbouring joints, radians
const unsigned long RUN_MS = 12000;

void setup() {
  Serial.begin(115200);
  pcaBegin();
  for (int i = 0; i < JOINTS; i++) servoAngle(i, 90);
  delay(300);
  Serial.println("slither");
}

void loop() {
  unsigned long t = millis();
  if (t > RUN_MS) {
    for (int i = 0; i < JOINTS; i++) servoAngle(i, 90);
    Serial.println("done");
    while (true) delay(1000);
  }
  float s = t / 1000.0;
  for (int i = 0; i < JOINTS; i++)
    servoAngle(i, 90 + AMPLITUDE * sin(2 * PI * FREQ * s - i * LAG));
  delay(20);
}
`;

export const EXO_SKETCH = `// Exoskeleton arm assist: an EMG sensor on the biceps (A0) tells when the wearer is trying to
// lift. The DS3218 servo on the elbow (D9) then lifts the forearm with them, so their muscle
// and the servo share the 2 kg load; when the muscle relaxes, the servo lowers the arm.
#include <Servo.h>

const int EMG_PIN = A0, SERVO_PIN = 9;
// Servo angles: 135 with the forearm hanging down, 225 with it level (a 270-degree servo).
const int DOWN = 135, UP = 225;
const int THRESHOLD = 300;   // envelope counts: above this, the muscle is working
const float ALPHA = 0.1;     // smoothing of the envelope (low-pass filter)

Servo elbow;
float level = 0;
int angle = DOWN;

void setup() {
  Serial.begin(115200);
  // The DS3218 takes 500-2500 us for its 270 degrees.
  elbow.attach(SERVO_PIN, 500, 2500);
  elbow.write(map(angle, 0, 270, 0, 180));
}

void loop() {
  level = ALPHA * analogRead(EMG_PIN) + (1 - ALPHA) * level;
  bool lifting = level > THRESHOLD;
  // Follow the wearer: move one degree per 10 ms toward up or down.
  if (lifting && angle < UP) angle++;
  if (!lifting && angle > DOWN) angle--;
  elbow.write(map(angle, 0, 270, 0, 180));

  static unsigned long last = 0;
  if (millis() - last >= 250) {
    last = millis();
    Serial.print("emg ");
    Serial.print((int)level);
    Serial.print(lifting ? " assist " : " rest ");
    Serial.println(angle);
  }
  delay(10);
}
`;

export const HAND_SKETCH = `// EMG prosthetic hand: when the forearm muscle's EMG signal (A0) rises, the five finger
// servos (D3, D5, D6, D9, D10) close. The FSR on the index fingertip (A1) feels the grip: the
// fingers stop closing as soon as it is firm, so the hand holds a ball without crushing it.
#include <Servo.h>

const int EMG_PIN = A0, FSR_PIN = A1;
const int PINS[5] = {3, 5, 6, 9, 10};
const int OPEN = 90, CLOSED = 180;
const int EMG_ON = 400;      // envelope counts: the wearer wants to grip
const int GRIP = 600;        // FSR counts: a gentle grip, about 0.9 N with the 10 k divider

Servo finger[5];
float emg = 0;
int angle = OPEN;

void setAll(int a) {
  for (int i = 0; i < 5; i++) finger[i].write(a);
}

void setup() {
  Serial.begin(115200);
  for (int i = 0; i < 5; i++) finger[i].attach(PINS[i]);
  setAll(angle);
}

void loop() {
  emg = 0.1 * analogRead(EMG_PIN) + 0.9 * emg;
  int force = analogRead(FSR_PIN);
  if (emg > EMG_ON) {
    // Close one degree at a time until the fingertip feels a firm grip.
    if (force < GRIP && angle < CLOSED) angle++;
  } else if (angle > OPEN) {
    angle--;
  }
  setAll(angle);

  static unsigned long last = 0;
  if (millis() - last >= 250) {
    last = millis();
    Serial.print("emg ");
    Serial.print((int)emg);
    Serial.print(" fsr ");
    Serial.print(force);
    Serial.print(" angle ");
    Serial.println(angle);
    if (force >= GRIP) Serial.println("gripped");
  }
  delay(15);
}
`;
