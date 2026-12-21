/*
 * Arduino sketches of the car-like robots' starter projects (T15.14, T15.19). Each is the
 * reference solution of a lesson in content/courses/car-like-steering, so the lessons and the
 * /robotics starters run the same code.
 *
 * Common wiring (the W3 car): the steering servo's signal on D10 (Servo.h), the L298N's
 * channel A for the rear motor (ENA on D6, IN1 on D8, IN2 on D7). ENA is not on D9: Servo.h
 * takes Timer1, which stops analogWrite on D9 and D10.
 */

/** Shared helpers: the servo steering angle and the motor, as every car sketch uses them. */
const CAR_IO = `#include <Servo.h>

const int STEER = 10;                  // steering servo signal
// L298N channel A: the rear motor. ENA must not be D9 or D10: Servo.h uses Timer1, and
// analogWrite on those pins stops working once a servo is attached.
const int ENA = 6, IN1 = 8, IN2 = 7;
const int CENTRE = 90;                 // servo angle that points the wheels straight ahead
const int MAX_STEER = 30;              // the knuckles stop at +-30 degrees

Servo steering;

// Steering angle in degrees: positive turns left, negative right.
void steer(float deg) {
  deg = constrain(deg, -MAX_STEER, MAX_STEER);
  steering.write(CENTRE + (int)round(deg));
}

// Motor drive from -255 (full reverse) to 255 (full forward).
void drive(int speed) {
  speed = constrain(speed, -255, 255);
  digitalWrite(IN1, speed >= 0 ? HIGH : LOW);
  digitalWrite(IN2, speed >= 0 ? LOW : HIGH);
  analogWrite(ENA, abs(speed));
}

void setupCar() {
  pinMode(ENA, OUTPUT);
  pinMode(IN1, OUTPUT);
  pinMode(IN2, OUTPUT);
  steering.attach(STEER);
  steer(0);
  drive(0);
}
`;

/** W3 starter: a figure eight, timed (open loop). */
export const FIGURE_EIGHT_SKETCH = `// Ackermann car: drive a figure eight. The servo steers the front wheels, the motor drives
// the rear wheels through the differential. Full left for one loop, full right for the other.
${CAR_IO}
// One loop at 25 degrees: R = L / tan(25 deg) = 0.18 / 0.466 = 0.39 m, so 2 pi R = 2.4 m. The
// car drives it at about 0.3 m/s (speed 140, the tyres creep a little in the turn): 8.2 s,
// timed by trying it in the sandbox.
const unsigned long LOOP_MS = 8200;

void setup() {
  setupCar();
}

void loop() {
  steer(25);
  drive(140);
  delay(LOOP_MS);
  steer(-25);
  delay(LOOP_MS);
}
`;

/** The QTR-8RC reading and the lane line's offset, shared by the lane sketches. */
const LANE_IO = `// QTR-8RC sensors 1..8 (left to right) and their pins.
const int QTR[8] = {2, 3, 4, 5, A0, A1, A2, A3};
const float PITCH_MM = 9.525;   // sensor spacing
const unsigned int TIMEOUT_US = 2500;

const float KP = 1.6;           // degrees of steering per mm of offset
const float KD = 12.0;          // degrees per (mm per loop)
const int SPEED = 150;

float lastOffset = 0;

// Times each channel's discharge: short over white, long over dark.
void readQtr(unsigned int us[8]) {
  for (int i = 0; i < 8; i++) {
    pinMode(QTR[i], OUTPUT);
    digitalWrite(QTR[i], HIGH);
  }
  delayMicroseconds(10);
  for (int i = 0; i < 8; i++) pinMode(QTR[i], INPUT);
  unsigned long start = micros();
  for (int i = 0; i < 8; i++) us[i] = TIMEOUT_US;
  int left = 8;
  while (left > 0 && micros() - start < TIMEOUT_US) {
    unsigned int t = micros() - start;
    for (int i = 0; i < 8; i++)
      if (us[i] == TIMEOUT_US && digitalRead(QTR[i]) == LOW) {
        us[i] = t;
        left--;
      }
  }
}

// Offset of the white line from the car's centre in mm (positive: line to the right), or
// NAN when no sensor sees it.
float lineOffset() {
  unsigned int us[8];
  readQtr(us);
  float sum = 0, weight = 0;
  for (int i = 0; i < 8; i++) {
    // White reflects: a short time means line. Weight 0 for asphalt (>= 1500 us), 1 for white.
    float w = us[i] < 1500 ? 1.0 - us[i] / 1500.0 : 0;
    sum += w * (i - 3.5) * PITCH_MM;
    weight += w;
  }
  return weight > 0.2 ? sum / weight : NAN;
}

// One step of the PD steering loop: the line to the right (positive) needs a right turn
// (a negative angle).
void keepLane() {
  float offset = lineOffset();
  if (isnan(offset)) offset = lastOffset;  // lost: keep the last correction
  float angle = -(KP * offset + KD * (offset - lastOffset));
  lastOffset = offset;
  steer(angle);
}
`;

/**
 * Lane keeping on the street's white centre line with a QTR-8RC under the nose (D2–D5 and
 * A0–A3 for sensors 1–8), a proportional-derivative steering loop and constant speed.
 */
export const LANE_KEEPING_SKETCH = `// Lane keeping: a QTR-8RC under the bumper finds the white lane line, and a PD loop turns
// the line's offset into a steering angle.
${CAR_IO}
${LANE_IO}
void setup() {
  setupCar();
}

void loop() {
  keepLane();
  drive(SPEED);
  delay(10);
}
`;

/**
 * Traffic lights (A10): the lane keeper plus a TCS34725 looking right at the lights. It
 * stops when it sees a red or yellow lamp and waits until that lamp turns green.
 */
export const TRAFFIC_LIGHT_SKETCH = `// Traffic lights: keep the lane with the QTR-8RC, stop when the TCS34725 colour sensor,
// looking right at the roadside, sees a red or yellow lamp, and go again on green.
#include <Wire.h>
#include <Adafruit_TCS34725.h>
${CAR_IO}
${LANE_IO}
// 24 ms per reading at 60x gain: the lamp is 2-3 cm away and the module's LED is weak there.
Adafruit_TCS34725 tcs(TCS34725_INTEGRATIONTIME_24MS, TCS34725_GAIN_60X);

// What the sensor sees: a red or yellow lamp (much more red than blue), a green lamp (much
// more green than red), or nothing (no light back: no lamp within its 5 cm range).
const int NOTHING = 0, STOP_LIGHT = 1, GO_LIGHT = 2;

int look() {
  uint16_t r, g, b, c;
  tcs.getRawData(&r, &g, &b, &c);
  if (c < 50) return NOTHING;
  if (r > 2 * b) return STOP_LIGHT;
  if (g > 2 * r) return GO_LIGHT;
  return NOTHING;
}

// True from a red light until that light turns green.
bool waiting = false;

void setup() {
  Serial.begin(115200);
  setupCar();
  tcs.begin();
}

void loop() {
  keepLane();
  int seen = look();
  if (seen == STOP_LIGHT && !waiting) {
    // Brake: a pulse in reverse stops the car within about a centimetre, so the sensor stays
    // beside the 4 cm lamp and can see it turn green. (With drive(0) alone the car rolls on
    // several centimetres.)
    drive(-255);
    delay(160);
    waiting = true;
  }
  if (seen == GO_LIGHT) waiting = false;
  drive(waiting ? 0 : SPEED);
  Serial.println(waiting ? "stop" : "go");
}
`;

/**
 * Parallel parking (A11): drive past the parked cars with a side HC-SR04 measuring the gap,
 * then reverse into it with the classic two-arc manoeuvre, stopping on the rear sonar.
 */
export const PARKING_SKETCH = `// Parallel parking: drive past the parked cars with the right-hand sonar, time the gap
// between them, pull up beside the front car, then reverse into the space in two arcs: full
// right lock swings the tail in, full left lock straightens the car. The rear sonar stops it
// before it touches the car behind.
${CAR_IO}
const int SIDE_TRIG = 11, SIDE_ECHO = 12;   // HC-SR04 looking right
const int REAR_TRIG = 4, REAR_ECHO = 5;     // HC-SR04 looking back

const int SPEED = 110;               // about 0.27 m/s
const float CM_PER_MS = 0.027;
const float GAP_NEEDED_CM = 55;      // the space must be at least this long
const int CAR_SIDE_CM = 20;          // closer than this: a parked car beside us

// Manoeuvre timings for this car (found by trying in the sandbox, see the lesson).
const unsigned long PULL_UP_MS = 550;   // from the gap's end to beside the front car
const unsigned long ARC1_MS = 1000;     // reverse on full right lock
const unsigned long ARC2_MS = 1150;     // reverse on full left lock

long cm(int trig, int echo) {
  digitalWrite(trig, LOW);
  delayMicroseconds(2);
  digitalWrite(trig, HIGH);
  delayMicroseconds(10);
  digitalWrite(trig, LOW);
  long us = pulseIn(echo, HIGH, 25000);
  return us == 0 ? 400 : us / 58;
}

const int SEARCH = 0, IN_GAP = 1, PULL_UP = 2, ARC1 = 3, ARC2 = 4, DONE = 5;
int state = SEARCH;
unsigned long gapStart = 0, t0 = 0;

void setup() {
  Serial.begin(115200);
  pinMode(SIDE_TRIG, OUTPUT);
  pinMode(SIDE_ECHO, INPUT);
  pinMode(REAR_TRIG, OUTPUT);
  pinMode(REAR_ECHO, INPUT);
  setupCar();
}

void loop() {
  unsigned long now = millis();
  if (state == SEARCH || state == IN_GAP) {
    steer(0);
    drive(SPEED);
    long side = cm(SIDE_TRIG, SIDE_ECHO);
    if (state == SEARCH && side > CAR_SIDE_CM) {
      state = IN_GAP;  // the side opened up: a gap starts
      gapStart = now;
    } else if (state == IN_GAP && side <= CAR_SIDE_CM) {
      float gapCm = (now - gapStart) * CM_PER_MS;
      Serial.print("gap ");
      Serial.println(gapCm);
      state = gapCm >= GAP_NEEDED_CM ? PULL_UP : SEARCH;
      t0 = now;
    }
  } else if (state == PULL_UP) {
    if (now - t0 >= PULL_UP_MS) {
      drive(-255);  // brake
      delay(80);
      drive(0);
      delay(300);
      state = ARC1;
      t0 = millis();
    }
  } else if (state == ARC1) {
    steer(-MAX_STEER);
    drive(-SPEED);
    if (now - t0 >= ARC1_MS) {
      state = ARC2;
      t0 = now;
    }
  } else if (state == ARC2) {
    steer(MAX_STEER);
    drive(-SPEED);
    if (now - t0 >= ARC2_MS || cm(REAR_TRIG, REAR_ECHO) < 5) {
      drive(255);  // brake
      delay(60);
      drive(0);
      steer(0);
      state = DONE;
      Serial.println("parked");
    }
  }
  delay(20);
}
`;

/** W4 race car: lap the track with the ESC (esc1 on D9) and an MG996R on D10. */
export const RACE_SKETCH = `// Race car: an ESC drives the 540 motor, an MG996R steers. The ESC arms at minimum throttle
// first; then a timed lap of the track (open loop, straights fast, corners slower).
#include <Servo.h>

Servo esc, steering;
const int CENTRE = 90;

void throttle(float t) {  // 0..1
  esc.writeMicroseconds(1000 + (int)(constrain(t, 0, 1) * 1000));
}

void steer(float deg) {   // +left
  steering.write(CENTRE + (int)round(constrain(deg, -25, 25)));
}

void setup() {
  esc.attach(9);
  steering.attach(10);
  throttle(0);
  steer(0);
  delay(1500);  // the ESC arms after 1 s at minimum throttle
}

void loop() {
  steer(0);
  throttle(0.35);
  delay(2500);
  steer(20);       // too fast here and the tyres slide wide: try 0.6
  throttle(0.25);
  delay(2500);
}
`;

/** W11: reverse the trailer straight back by steering against its hitch angle. */
export const TRAILER_SKETCH = `// Car with trailer: reverse in a straight line. Reversing, the trailer swings away from the
// way the car steers, so the car must steer to keep it in line. Without a hitch sensor this
// starter only shows the problem: reverse with the wheels straight and watch the trailer.
${CAR_IO}
void setup() {
  setupCar();
  drive(140);   // forward 2 s to straighten the trailer behind the car
  delay(2000);
  drive(0);
  delay(500);
}

void loop() {
  steer(3);     // a small steering error is enough to jackknife it
  drive(-120);
}
`;
