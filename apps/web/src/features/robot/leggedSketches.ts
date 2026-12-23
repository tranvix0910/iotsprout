/*
 * Arduino sketches of the legged starter projects (T15.16). They compute the same kinematics
 * and gaits as packages/robot/src/gait.ts, on the board, and drive the servos through a
 * PCA9685 by writing its registers with Wire (the Adafruit library is not in the compiler
 * image), or with Servo.h on board pins for the biped and a plain L298N for the Jansen walker.
 */

/** PCA9685 at 0x40, 50 Hz, one servo pulse per channel: shared by the PCA9685 sketches. */
export const PCA_DRIVER = `#include <Wire.h>

// --- PCA9685 servo driver at I2C address 0x40, written register by register ---
const uint8_t PCA = 0x40;

void pcaWrite(uint8_t reg, uint8_t v) {
  Wire.beginTransmission(PCA);
  Wire.write(reg);
  Wire.write(v);
  Wire.endTransmission();
}

void pcaBegin() {
  Wire.begin();
  pcaWrite(0x00, 0x10);  // MODE1: sleep, so the prescaler can be set
  pcaWrite(0xFE, 121);   // PRE_SCALE: 25 MHz / (4096 * 50 Hz) - 1 = 121
  pcaWrite(0x00, 0x20);  // wake up, auto-increment on
  delay(1);              // the oscillator needs 500 us to start
}

// Servo angle 0-180 degrees to a pulse of 544-2400 us (as Servo.h), on channel ch.
void servoAngle(uint8_t ch, float deg) {
  deg = constrain(deg, 0, 180);
  uint16_t us = 544 + deg * (2400 - 544) / 180.0;
  uint16_t off = (uint32_t)us * 4096 / 20000;  // 4096 counts per 20 ms period
  Wire.beginTransmission(PCA);
  Wire.write(0x06 + 4 * ch);  // LEDn_ON_L; ON = 0, OFF = the pulse length
  Wire.write(0);
  Wire.write(0);
  Wire.write(off & 0xFF);
  Wire.write(off >> 8);
  Wire.endTransmission();
}
`;

/** Planar 2-joint inverse kinematics, as legIk in packages/robot. */
const LEG_IK = `
// --- 2-joint leg inverse kinematics (law of cosines) ---
// Foot at (x forward, y up) from the hip, in metres. Angles in degrees from straight down,
// positive swinging the foot forward; the knee bends backward (knee <= 0).
const float L1 = 0.060;  // femur: hip axis to knee axis
const float L2 = 0.068;  // tibia: knee axis to the bottom of the rubber foot

void legIk(float x, float y, float &hip, float &knee) {
  float d = sqrt(x * x + y * y);
  if (d > L1 + L2 - 0.0005) {  // out of reach: aim at it with the leg straight
    float k = (L1 + L2 - 0.0005) / d;
    x *= k; y *= k; d *= k;
  }
  float c = (d * d - L1 * L1 - L2 * L2) / (2 * L1 * L2);
  float kn = -acos(constrain(c, -1, 1));
  float h = atan2(x, -y) - atan2(L2 * sin(kn), L1 + L2 * cos(kn));
  hip = degrees(h);
  knee = degrees(kn);
}
`;

/** One leg's foot target in a periodic gait, as gaitFoot in packages/robot. */
const GAIT_FOOT = `
// --- Gait: where a foot is at cycle position t (0-1) ---
// On the ground for DUTY of the cycle, moving back at constant speed; then it swings forward
// with the foot raised on a half sine.
void gaitFoot(float t, float phase, float &dx, float &lift) {
  float u = t - phase;
  u -= floor(u);
  if (u < DUTY) {
    dx = STRIDE * (0.5 - u / DUTY);
    lift = 0;
  } else {
    float s = (u - DUTY) / (1 - DUTY);
    dx = STRIDE * (s - 0.5);
    lift = LIFT * sin(PI * s);
  }
}
`;

/** MPU6050 gyro z (yaw rate, degrees/s) over I2C at 0x68, for the robot dog's heading hold. */
const MPU_GYRO = `
// --- MPU6050 at 0x68 on the same I2C bus: yaw rate from the gyro ---
const uint8_t MPU = 0x68;

void mpuBegin() {
  Wire.beginTransmission(MPU);
  Wire.write(0x6B);  // PWR_MGMT_1: clear SLEEP
  Wire.write(0);
  Wire.endTransmission();
}

// Rotation about the chip's z axis (up through the board) in degrees/s; +-250 dps range.
float yawRate() {
  Wire.beginTransmission(MPU);
  Wire.write(0x47);  // GYRO_ZOUT_H
  Wire.endTransmission(false);
  Wire.requestFrom(MPU, (uint8_t)2);
  uint8_t hi = Wire.read();  // two statements: C++ does not fix the order of a | b's reads
  uint8_t lo = Wire.read();
  int16_t raw = (hi << 8) | lo;
  return raw / 131.0;  // 131 counts per degree/s at +-250 dps
}

// Adds the turn since the last call to heading. Called after every leg update, about every
// 4 ms: walking shakes the body, and sampling the shaking gyro only once per loop would miss
// most of the real turn (aliasing).
float heading = 0;  // radians turned since the start, positive to the left
unsigned long lastGyro;

void updateHeading() {
  unsigned long now = micros();
  heading += radians(yawRate()) * (now - lastGyro) / 1e6;
  lastGyro = now;
}
`;

/** gaitFoot with the stride as an argument, so each leg can have its own. */
const GAIT_FOOT_STRIDE = GAIT_FOOT.replace(
  "float &dx, float &lift) {",
  "float stride, float &dx, float &lift) {",
).replaceAll("STRIDE *", "stride *");

const quadSketch = (title: string, gait: "crawl" | "trot", dog: boolean) => {
  const crawl = gait === "crawl";
  const n = dog ? 3 : 2;
  const channels = dog
    ? "abduction (channel 3i), hip (3i + 1) and knee (3i + 2)"
    : "hip (channel 2i) and knee (2i + 1)";
  const gyroNote = dog
    ? "\n// The MPU6050's gyro keeps the heading: integrating the yaw rate gives how far the dog has\n// turned, and a longer stride on one side turns it back."
    : "";
  const headingVars = dog
    ? "const float K_HEADING = 2.0;  // stride change per radian of heading error\n"
    : "";
  const abd = dog ? "  servoAngle(3 * i, 90);  // abduction: legs straight under the hips\n" : "";
  const stride = dog
    ? "    // Turned left (heading > 0): longer strides on the left legs (0 and 2) turn it right.\n    bool left = i % 2 == 0;\n    float stride = STRIDE * constrain(1 + (left ? K_HEADING : -K_HEADING) * heading, 0.3, 1.7);\n"
    : "    float stride = STRIDE;\n";
  return `// ${title}
// Each leg: ${channels} servos on the PCA9685,
// legs in the order left front, right front, left hind, right hind. Servo angle 90 is the leg
// straight down; the sketch stands up, then walks forward with the ${gait} gait.${gyroNote}
${PCA_DRIVER}${LEG_IK}${dog ? MPU_GYRO : ""}
const float STANCE = 0.100;  // hip height: feet 100 mm below the hips, knees bent
const float PERIOD = ${crawl ? "1.0" : "0.5"};    // seconds per gait cycle
const float DUTY = ${crawl ? "0.75" : "0.5"};     // ${crawl ? "crawl: three feet always on the ground" : "trot: diagonal pairs share the ground"}
const float STRIDE = ${crawl ? "0.070" : "0.060"};  // metres a foot travels per cycle
const float LIFT = 0.025;    // foot lift during the swing
// When each leg starts its stance: ${crawl ? "LF, RF, LH, RH = 0, 1/2, 3/4, 1/4 (one leg at a time)" : "LF and RH together, then RF and LH"}.
const float PHASE[4] = {${crawl ? "0, 0.5, 0.75, 0.25" : "0, 0.5, 0.5, 0"}};
${headingVars}${GAIT_FOOT_STRIDE}
void setLeg(int i, float dx, float lift) {
  float hip, knee;
  legIk(dx, -STANCE + lift, hip, knee);
${abd}  servoAngle(${n} * i + ${n - 2}, 90 + hip);
  servoAngle(${n} * i + ${n - 1}, 90 + knee);
}

unsigned long start;

void setup() {
  Serial.begin(115200);
  pcaBegin();
${dog ? "  Wire.setClock(400000);  // fast I2C: 12 servos and the gyro share the bus\n  mpuBegin();\n" : ""}  for (int i = 0; i < 4; i++) setLeg(i, 0, 0);  // stand
  delay(1000);
  start = millis();
${dog ? "  lastGyro = micros();\n" : ""}  Serial.println("walking");
}

void loop() {
  float t = (millis() - start) / 1000.0 / PERIOD;
  for (int i = 0; i < 4; i++) {
${stride}    float dx, lift;
    gaitFoot(t, PHASE[i], stride, dx, lift);
    setLeg(i, dx, lift);
${dog ? "    updateHeading();\n" : ""}  }
  delay(10);  // 100 updates a second is plenty for a servo (50 Hz pulses)
}
`;
};

export const QUADRUPED_SKETCH = quadSketch(
  "8-servo quadruped: crawl gait with inverse kinematics on a PCA9685.",
  "crawl",
  false,
);

export const ROBOT_DOG_SKETCH = quadSketch(
  "12-servo robot dog: trot gait with inverse kinematics on a PCA9685.",
  "trot",
  true,
);

export const HEXAPOD_SKETCH = `// 12-servo hexapod: the alternating tripod gait on a PCA9685.
// Each leg i has a coxa servo (channel 2i) swinging it forward and back and a femur servo
// (2i + 1) lifting it. Legs in the order left front, left middle, left hind, right front,
// right middle, right hind. Tripod A (LF, RM, LH) and tripod B (RF, LM, RH) take turns:
// three feet are always down, so the robot never tips.
${PCA_DRIVER}
const float PERIOD = 0.8;  // seconds per cycle
const float DUTY = 0.5;
const float STRIDE = 1;    // the gait works in fractions: dx -0.5..0.5, lift 0..1
const float LIFT = 1;
const float SWING = 40;    // coxa degrees for the whole stride (+-20)
const float RAISE = 25;    // femur degrees at the top of the swing
const bool TRIPOD_A[6] = {true, false, true, false, true, false};
${GAIT_FOOT}
unsigned long start;

void setup() {
  Serial.begin(115200);
  pcaBegin();
  for (int ch = 0; ch < 12; ch++) servoAngle(ch, 90);  // stand
  delay(1000);
  start = millis();
  Serial.println("walking");
}

void loop() {
  float t = (millis() - start) / 1000.0 / PERIOD;
  for (int i = 0; i < 6; i++) {
    float dx, lift;
    gaitFoot(t, TRIPOD_A[i] ? 0 : 0.5, dx, lift);
    servoAngle(2 * i, 90 + SWING * dx);
    servoAngle(2 * i + 1, 90 + RAISE * lift);
  }
  delay(10);
}
`;

export const OTTO_SKETCH = `// Otto biped: walk forward with a gait table.
// Four SG90s on board pins: left hip D2, right hip D3, left ankle D4, right ankle D5.
// Angle 90 everywhere is standing straight. The ankles rock the robot from foot to foot while
// the hips swing both legs, a quarter cycle ahead, so each foot moves forward while it is off
// the ground.
#include <Servo.h>

Servo hipL, hipR, ankleL, ankleR;

// One step cycle in 8 rows: left hip, right hip, left ankle, right ankle (degrees).
const int STEPS = 8;
const int WALK[STEPS][4] = {
  {115, 115, 90, 90},
  {108, 108, 104, 104},
  {90, 90, 110, 110},
  {72, 72, 104, 104},
  {65, 65, 90, 90},
  {72, 72, 76, 76},
  {90, 90, 70, 70},
  {108, 108, 76, 76},
};
const unsigned long CYCLE_MS = 1000;  // one full step cycle

void pose(float a, float b, float c, float d) {
  hipL.write(a);
  hipR.write(b);
  ankleL.write(c);
  ankleR.write(d);
}

void setup() {
  Serial.begin(115200);
  hipL.attach(2);
  hipR.attach(3);
  ankleL.attach(4);
  ankleR.attach(5);
  pose(90, 90, 90, 90);  // stand straight
  delay(1000);
  Serial.println("walking");
}

void loop() {
  // Where we are in the cycle, as a row number with a fraction: move smoothly between rows.
  float u = (millis() % CYCLE_MS) * (float)STEPS / CYCLE_MS;
  int i = (int)u;
  float f = u - i;
  const int *a = WALK[i];
  const int *b = WALK[(i + 1) % STEPS];
  pose(a[0] + f * (b[0] - a[0]), a[1] + f * (b[1] - a[1]),
       a[2] + f * (b[2] - a[2]), a[3] + f * (b[3] - a[3]));
  delay(10);
}
`;

export const JANSEN_SKETCH = `// Theo Jansen walker: one gear motor turns the crank, eight linkage legs walk.
// L298N channel A: ENA on D9 sets the speed (PWM), IN1 (D8) and IN2 (D7) the direction.
// The legs need no code at all: the linkage turns the crank's circle into a walking step.
const int ENA = 9, IN1 = 8, IN2 = 7;

void setup() {
  Serial.begin(115200);
  pinMode(ENA, OUTPUT);
  pinMode(IN1, OUTPUT);
  pinMode(IN2, OUTPUT);
  digitalWrite(IN1, HIGH);  // forward
  digitalWrite(IN2, LOW);
  delay(500);
  analogWrite(ENA, 255);    // full speed: the eight legs need the torque
  Serial.println("walking");
}

void loop() {}
`;

export const HUMANOID_SKETCH = `// 10-servo humanoid: stand on one foot, then step, by moving the centre of mass.
// PCA9685 channels: left leg 0-4, right leg 5-9, each leg in the order hip roll, hip pitch,
// knee, ankle pitch, ankle roll. 90 everywhere is standing straight.
// Signs: positive hip pitch swings the foot forward, a knee bends with a negative angle, a
// positive hip roll swings the foot to the robot's left. With both feet down, both hips at +a
// and both ankles at -a lean the legs and slide the body to the right, over the right foot.
${PCA_DRIVER}
// --- One leg: hip roll, knee bend and swing, with the foot kept flat on the floor ---
// roll: sideways lean (degrees); bend: how far the knee folds (lifts the foot);
// swing: hip pitch forward. The ankle undoes the hip and knee so the sole stays level.
void setLeg(int first, float roll, float bend, float swing) {
  float hip = bend + swing;
  float knee = -2 * bend;
  servoAngle(first + 0, 90 + roll);
  servoAngle(first + 1, 90 + hip);
  servoAngle(first + 2, 90 + knee);
  servoAngle(first + 3, 90 - (hip + knee));
  servoAngle(first + 4, 90 - roll);
}

const int LEFT = 0, RIGHT = 5;
const float SHIFT = 14;   // sideways lean that puts the centre of mass over one foot
const float CROUCH = 10;  // knees always a little bent: a straight knee cannot absorb a bump
const float LIFT = 28;    // knee bend of the leg in the air: about 2 cm of foot clearance
const float STEP = 10;    // hip swing: each step moves the foot 2 x 10 degrees
const unsigned long MOVE_MS = 600;

// Current pose of both legs: roll, bend, swing for left then right.
float now[6] = {0, 0, 0, 0, 0, 0};

// Move both legs to a new pose in small steps over MOVE_MS, then hold for holdMs.
// Slow moves matter: a fast lean throws the body past the foot.
void moveTo(float lr, float lb, float ls, float rr, float rb, float rs, int holdMs) {
  float to[6] = {lr, lb, ls, rr, rb, rs};
  float from[6];
  for (int i = 0; i < 6; i++) from[i] = now[i];
  for (int k = 1; k <= 30; k++) {
    float f = k / 30.0;
    for (int i = 0; i < 6; i++) now[i] = from[i] + f * (to[i] - from[i]);
    setLeg(LEFT, now[0], now[1], now[2]);
    setLeg(RIGHT, now[3], now[4], now[5]);
    delay(MOVE_MS / 30);
  }
  delay(holdMs);
}

void setup() {
  Serial.begin(115200);
  pcaBegin();
  moveTo(0, 0, 0, 0, 0, 0, 400);                    // stand straight
  moveTo(0, CROUCH, 0, 0, CROUCH, 0, 400);          // bend the knees a little
  // Stand on the right foot: lean right, then fold the left knee.
  moveTo(SHIFT, CROUCH, 0, SHIFT, CROUCH, 0, 400);
  moveTo(SHIFT, LIFT, 0, SHIFT, CROUCH, 0, 1000);
  Serial.println("on one foot");
  moveTo(SHIFT, CROUCH, 0, SHIFT, CROUCH, 0, 400);  // put it down again
  Serial.println("walking");
}

void loop() {
  // Right foot carries the robot: lift the left, swing it forward, put it down.
  moveTo(SHIFT, CROUCH, -STEP, SHIFT, CROUCH, STEP, 600);
  moveTo(SHIFT, LIFT, -STEP, SHIFT, CROUCH, STEP, 200);
  moveTo(SHIFT, LIFT, STEP, SHIFT, CROUCH, -STEP, 200);
  moveTo(SHIFT, CROUCH, STEP, SHIFT, CROUCH, -STEP, 400);
  // Lean onto the left foot, and the same with the right leg.
  moveTo(-SHIFT, CROUCH, STEP, -SHIFT, CROUCH, -STEP, 600);
  moveTo(-SHIFT, CROUCH, STEP, -SHIFT, LIFT, -STEP, 200);
  moveTo(-SHIFT, CROUCH, -STEP, -SHIFT, LIFT, STEP, 200);
  moveTo(-SHIFT, CROUCH, -STEP, -SHIFT, CROUCH, STEP, 400);
  Serial.println("step");
}
`;
