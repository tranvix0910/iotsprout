import type { Project } from "@iotsprout/circuit";
import {
  ballOnPlate,
  ballbot,
  balanceBot,
  bicycle,
  cartPendulum,
  kiwiDrive,
  mecanumCar,
  robotSpec,
  tank,
} from "@iotsprout/robot";
import type { WorldSpecInput } from "@iotsprout/world/spec";
import type { RobotExample, RobotProject } from "./samples";

/*
 * Starter projects for the special-wheel and balancing robots (T15.15, T15.18), opened from
 * their /robotics pages: W5 mecanum car, W6 kiwi drive, W7 tank, W9 self-balancing robot,
 * W10 ballbot, W15 self-balancing bicycle, R11 cart-pole and R12 ball on plate.
 * Each has the circuit, the RobotSpec from @iotsprout/robot, a sandbox and a sketch that runs
 * as is. The sketches are also lesson solutions (content/courses/special-wheels and
 * balance-control); samples.compile.test.ts and e2e/robot-wheels.spec.ts run them.
 */

export const MECANUM_SKETCH = `// Mecanum car: four wheels with 45-degree rollers can drive in any direction without turning.
// Two L298N drivers: drv1 runs the front wheels (A left, B right), drv2 the rear wheels.
// The demo drives forward, strafes left, drives back, strafes right: a square without turning.

// One wheel: the driver's enable pin (PWM speed) and its two direction pins.
struct Wheel { int en, in1, in2; };
Wheel FL = {9, 8, 7}, FR = {3, 5, 4}, RL = {10, 12, 13}, RR = {11, A0, A1};

void wheel(Wheel w, int speed) {
  digitalWrite(w.in1, speed >= 0 ? HIGH : LOW);
  digitalWrite(w.in2, speed >= 0 ? LOW : HIGH);
  analogWrite(w.en, constrain(abs(speed), 0, 255));
}

// Mecanum inverse kinematics: vx forward, vy to the left, w turning left (counter-clockwise),
// each -255..255. Every wheel adds the three motions with its own signs.
void drive(int vx, int vy, int w) {
  wheel(FL, vx - vy - w);
  wheel(FR, vx + vy + w);
  wheel(RL, vx + vy - w);
  wheel(RR, vx - vy + w);
}

void setup() {
  Serial.begin(115200);
  Wheel all[] = {FL, FR, RL, RR};
  for (Wheel w : all) {
    pinMode(w.en, OUTPUT);
    pinMode(w.in1, OUTPUT);
    pinMode(w.in2, OUTPUT);
  }
}

void loop() {
  Serial.println("forward");
  drive(150, 0, 0);
  delay(1500);
  Serial.println("strafe left");
  drive(0, 150, 0);
  delay(1500);
  Serial.println("back");
  drive(-150, 0, 0);
  delay(1500);
  Serial.println("strafe right");
  drive(0, -150, 0);
  delay(1500);
}
`;

export const KIWI_SKETCH = `// Kiwi drive: three omni wheels 120 degrees apart. Wheel 1 is at the front, wheels 2 and 3
// behind at the left and right. Each wheel can only push along its rolling direction, but the
// three directions together cover every motion: forward, sideways and turning, all at once.
// drv1 runs wheels 1 (A) and 2 (B), drv2 wheel 3 (A).

struct Wheel { int en, in1, in2; };
Wheel W1 = {9, 8, 7}, W2 = {3, 5, 4}, W3 = {10, 12, 13};

void wheel(Wheel w, float speed) {
  int s = constrain((int)speed, -255, 255);
  digitalWrite(w.in1, s >= 0 ? HIGH : LOW);
  digitalWrite(w.in2, s >= 0 ? LOW : HIGH);
  analogWrite(w.en, abs(s));
}

// Wheel i at angle a_i (0, 120, 240 degrees, counter-clockwise from the front) rolls along
// (-sin a_i, cos a_i): its speed is -sin(a_i)*vx + cos(a_i)*vy + w, with vy to the left.
void drive(float vx, float vy, float w) {
  const float a[] = {0, 2 * PI / 3, 4 * PI / 3};
  wheel(W1, -sin(a[0]) * vx + cos(a[0]) * vy + w);
  wheel(W2, -sin(a[1]) * vx + cos(a[1]) * vy + w);
  wheel(W3, -sin(a[2]) * vx + cos(a[2]) * vy + w);
}

void setup() {
  Serial.begin(115200);
  Wheel all[] = {W1, W2, W3};
  for (Wheel w : all) {
    pinMode(w.en, OUTPUT);
    pinMode(w.in1, OUTPUT);
    pinMode(w.in2, OUTPUT);
  }
}

void loop() {
  Serial.println("forward");
  drive(170, 0, 0);
  delay(2000);
  Serial.println("spin");
  drive(0, 0, 120);
  delay(1500);
  Serial.println("left");
  drive(0, 170, 0);
  delay(2000);
}
`;

export const TANK_SKETCH = `// Tank: two rubber tracks, each driven by a gear motor through an L298N (left A, right B).
// It turns by running its tracks at different speeds (skid steering): the tracks must slide
// sideways over the ground to turn, so turning on the spot takes more power than driving.

const int ENA = 9, IN1 = 8, IN2 = 7, IN3 = 5, IN4 = 4, ENB = 3;

void drive(int left, int right) {
  digitalWrite(IN1, left >= 0 ? HIGH : LOW);
  digitalWrite(IN2, left >= 0 ? LOW : HIGH);
  digitalWrite(IN3, right >= 0 ? HIGH : LOW);
  digitalWrite(IN4, right >= 0 ? LOW : HIGH);
  analogWrite(ENA, constrain(abs(left), 0, 255));
  analogWrite(ENB, constrain(abs(right), 0, 255));
}

void setup() {
  Serial.begin(115200);
  int outs[] = {ENA, IN1, IN2, IN3, IN4, ENB};
  for (int p : outs) pinMode(p, OUTPUT);
}

void loop() {
  Serial.println("turn on the spot");
  drive(-200, 200);
  delay(3000);  // about one full turn
  Serial.println("forward up the ramp");
  drive(220, 220);
  delay(3500);
  Serial.println("stop");
  drive(0, 0);
  while (true) {}  // done: stay parked on top
}
`;

export const BALANCE_SKETCH = `// Self-balancing robot: read the tilt from the MPU6050, fuse accelerometer and gyro with a
// complementary filter, and drive both wheels with a PD loop on the angle plus a slow loop on
// the wheel speed and position from the encoders so it stays on its spot.
#include <Wire.h>

const byte MPU = 0x68;
// TB6612FNG: PWMA/PWMB set the speed, AIN1/AIN2 and BIN1/BIN2 the direction, STBY HIGH runs.
const int PWMA = 5, AIN1 = 7, AIN2 = 8, PWMB = 6, BIN1 = 9, BIN2 = 10, STBY = 4;
// Encoders: channel A of each wheel on an interrupt pin, channel B tells the direction.
const int ENC_L_A = 2, ENC_L_B = 11, ENC_R_A = 3, ENC_R_B = 12;

// Gains. Angle in degrees, rate in degrees per second, wheel speed and position in encoder
// counts. The output is a PWM value, -255..255.
float KP = 100, KD = 1.0, KV = 0.6, KX = 0.15;
const float ALPHA = 0.98;  // complementary filter: trust the gyro 98%, the accelerometer 2%
const unsigned long DT_US = 5000;  // a 200 Hz control loop

volatile long countL = 0, countR = 0;
float angle = 0, gyroBias = 0;
long lastCount = 0;
float speedCounts = 0;
unsigned long last = 0;

void edgeL() { countL += digitalRead(ENC_L_B) ? -1 : 1; }
void edgeR() { countR += digitalRead(ENC_R_B) ? -1 : 1; }

int16_t read16() { return Wire.read() << 8 | Wire.read(); }

// Pitch from the accelerometer (degrees, nose up positive) and pitch rate from the gyro.
void readImu(float &accAngle, float &rate) {
  Wire.beginTransmission(MPU);
  Wire.write(0x3B);
  Wire.endTransmission(false);
  Wire.requestFrom(MPU, (byte)14);
  int16_t ax = read16(), ay = read16(), az = read16();
  read16();  // temperature
  read16();  // gyro x
  int16_t gy = read16();
  read16();  // gyro z
  accAngle = atan2((float)ax, sqrt((float)ay * ay + (float)az * az)) * 180 / PI;
  rate = -gy / 131.0;  // nose up is negative about the chip's Y axis
}

void motor(int pwm, int in1, int in2, int speed) {
  digitalWrite(in1, speed >= 0 ? HIGH : LOW);
  digitalWrite(in2, speed >= 0 ? LOW : HIGH);
  analogWrite(pwm, min(abs(speed), 255));
}

void setup() {
  Serial.begin(115200);
  int outs[] = {PWMA, AIN1, AIN2, PWMB, BIN1, BIN2, STBY};
  for (int p : outs) pinMode(p, OUTPUT);
  digitalWrite(STBY, HIGH);
  pinMode(ENC_L_B, INPUT);
  pinMode(ENC_R_B, INPUT);
  attachInterrupt(digitalPinToInterrupt(ENC_L_A), edgeL, RISING);
  attachInterrupt(digitalPinToInterrupt(ENC_R_A), edgeR, RISING);
  Wire.begin();
  Wire.setClock(400000);
  Wire.beginTransmission(MPU);
  Wire.write(0x6B);
  Wire.write(0);  // wake up
  Wire.endTransmission();
  // Start from the accelerometer's angle and measure the gyro's bias while standing still.
  float a, r, sum = 0;
  for (int i = 0; i < 100; i++) {
    readImu(a, r);
    sum += r;
    delay(2);
  }
  gyroBias = sum / 100;
  readImu(a, r);
  angle = a;
  last = micros();
}

void loop() {
  if (micros() - last < DT_US) return;
  last += DT_US;
  float dt = DT_US / 1e6;

  float accAngle, rate;
  readImu(accAngle, rate);
  rate -= gyroBias;
  angle = ALPHA * (angle + rate * dt) + (1 - ALPHA) * accAngle;

  noInterrupts();
  long count = (countL + countR) / 2;
  interrupts();
  // Wheel speed in counts per second, smoothed.
  speedCounts = 0.9 * speedCounts + 0.1 * (count - lastCount) / dt;
  lastCount = count;

  // Leaning forward (angle < 0) must drive the wheels forward to get back under the body.
  float out = -(KP * angle + KD * rate) + KV * speedCounts + KX * count;
  int pwm = constrain((int)out, -255, 255);
  if (abs(angle) > 45) pwm = 0;  // fallen over: stop the wheels
  motor(PWMA, AIN1, AIN2, pwm);
  motor(PWMB, BIN1, BIN2, pwm);

  static int n = 0;
  if (++n % 40 == 0) {  // 5 times a second
    Serial.print("angle ");
    Serial.print(angle, 2);
    Serial.print(" pwm ");
    Serial.println(pwm);
  }
}
`;

export const CARTPOLE_SKETCH = `// Inverted pendulum on a cart: keep a free rod standing upright by driving the cart under it.
// The pivot encoder gives the rod's angle directly, so this needs no filter: a PD loop on the
// angle, plus a slow loop on the cart's position and speed (from a wheel encoder) that keeps
// the cart near the middle of the track.
// TB6612FNG channel A drives all four wheels: PWMA 5, AIN1 7, AIN2 8, STBY 4.
const int PWMA = 5, AIN1 = 7, AIN2 = 8, STBY = 4;
// Pivot encoder: 2000 lines on A (pin 2) and B (pin 11), counted on both edges of A: 4000
// counts per turn, 0.09 degrees each. Wheel encoder: A on pin 3, B on pin 12, 360 pulses per
// wheel turn, counted on rising edges.
const int ENC_P_A = 2, ENC_P_B = 11, ENC_C_A = 3, ENC_C_B = 12;
const float P_COUNTS = 4000, C_PPR = 360, WHEEL_R = 0.0215;  // wheel radius, m

// Gains: angle in degrees, rate in degrees per second, position in cm, speed in cm/s.
float KP = 60, KD = 6, KX = 1, KV = 2;
const unsigned long DT_US = 5000;  // 200 Hz

volatile long pivotCount = 0, cartCount = 0;
float lastAngle = 0, rate = 0, lastX = 0, speed = 0;
unsigned long last = 0;

// B lags A by a quarter period turning forward: right after any A edge, A and B differ.
void edgeP() { pivotCount += digitalRead(ENC_P_A) != digitalRead(ENC_P_B) ? 1 : -1; }
// On a rising A edge B is still LOW when turning forward.
void edgeC() { cartCount += digitalRead(ENC_C_B) ? -1 : 1; }

void motor(int speed) {
  digitalWrite(AIN1, speed >= 0 ? HIGH : LOW);
  digitalWrite(AIN2, speed >= 0 ? LOW : HIGH);
  analogWrite(PWMA, min(abs(speed), 255));
}

void setup() {
  Serial.begin(115200);
  pinMode(PWMA, OUTPUT);
  pinMode(AIN1, OUTPUT);
  pinMode(AIN2, OUTPUT);
  pinMode(STBY, OUTPUT);
  digitalWrite(STBY, HIGH);
  pinMode(ENC_P_B, INPUT);
  pinMode(ENC_C_B, INPUT);
  pinMode(ENC_P_A, INPUT);
  attachInterrupt(digitalPinToInterrupt(ENC_P_A), edgeP, CHANGE);
  attachInterrupt(digitalPinToInterrupt(ENC_C_A), edgeC, RISING);
  last = micros();
}

void loop() {
  if (micros() - last < DT_US) return;
  last += DT_US;
  float dt = DT_US / 1e6;

  noInterrupts();
  long p = pivotCount, c = cartCount;
  interrupts();
  // The rod starts upright, so the count is the angle from vertical (positive: tipping forward).
  float angle = p * 360.0 / P_COUNTS;
  float x = c * 2 * PI * WHEEL_R / C_PPR * 100;  // cart position, cm
  rate = 0.7 * rate + 0.3 * (angle - lastAngle) / dt;
  speed = 0.7 * speed + 0.3 * (x - lastX) / dt;
  lastAngle = angle;
  lastX = x;

  // The rod tips forward (angle > 0): drive forward to get under it. The cart has drifted
  // forward (x > 0): drive forward a little more, which tips the rod back; the angle loop then
  // drives the cart back to catch it. To go back, the cart must first lean the rod back.
  float out = KP * angle + KD * rate + KX * x + KV * speed;
  int pwm = constrain((int)out, -255, 255);
  if (abs(angle) > 30) pwm = 0;  // fallen: stop
  motor(pwm);

  static int n = 0;
  if (++n % 40 == 0) {
    Serial.print("angle ");
    Serial.print(angle, 2);
    Serial.print(" x ");
    Serial.println(x, 1);
  }
}
`;

export const BICYCLE_SKETCH = `// Self-balancing bicycle: a bike stays up by steering into its fall, as a rider does. Leaning
// right, steer right: the wheels run back under the frame and lift it up again. The MPU6050
// gives the lean, a PD loop on the lean turns the steering servo, and a slow loop on the
// heading leans the bike a little to steer it back onto its course.
#include <Wire.h>
#include <Servo.h>

const byte MPU = 0x68;
// TB6612FNG channel A drives the rear wheel: PWMA 5, AIN1 7, AIN2 8, STBY 4.
const int PWMA = 5, AIN1 = 7, AIN2 = 8, STBY = 4;
const int STEER_PIN = 9;  // the MG90S steering servo
const int SPEED = 150;    // rear wheel PWM: about 0.9 m/s

// Gains: steering degrees per degree of lean, per degree per second of lean rate, and degrees
// of wanted lean per degree of heading error.
float KP = 6, KD = 0.4, KH = 0.3;
// Complementary filter. While the bike turns, the accelerometer also feels the turn's
// centripetal acceleration and reads a false lean, so trust the gyro more than on a robot
// that stands still: 99.5%, a time constant of 1 s.
const float ALPHA = 0.995;
const unsigned long DT_US = 5000;  // 200 Hz

Servo steer;
float roll = 0, heading = 0, biasX = 0, biasZ = 0;
unsigned long last = 0;

int16_t read16() { return Wire.read() << 8 | Wire.read(); }

// Lean from the accelerometer (degrees, right side down positive), lean rate and turn rate
// (degrees per second, turning left positive) from the gyro.
void readImu(float &accRoll, float &rollRate, float &yawRate) {
  Wire.beginTransmission(MPU);
  Wire.write(0x3B);
  Wire.endTransmission(false);
  Wire.requestFrom(MPU, (byte)14);
  int16_t ax = read16(), ay = read16(), az = read16();
  read16();  // temperature
  int16_t gx = read16();
  read16();  // gyro y
  int16_t gz = read16();
  (void)ax;
  accRoll = atan2((float)ay, (float)az) * 180 / PI;
  rollRate = gx / 131.0;
  yawRate = gz / 131.0;
}

void setSteer(float deg) {
  deg = constrain(deg, -30, 30);  // the fork's end stops
  // Servo.h: 544 us is 0 degrees, 2400 us is 180; 90 degrees (1472 us) is straight ahead.
  steer.writeMicroseconds(1472 + deg * (2400 - 544) / 180.0);
}

void setup() {
  Serial.begin(115200);
  pinMode(PWMA, OUTPUT);
  pinMode(AIN1, OUTPUT);
  pinMode(AIN2, OUTPUT);
  pinMode(STBY, OUTPUT);
  digitalWrite(STBY, HIGH);
  steer.attach(STEER_PIN);
  setSteer(0);
  Wire.begin();
  Wire.setClock(400000);
  Wire.beginTransmission(MPU);
  Wire.write(0x6B);
  Wire.write(0);  // wake up
  Wire.endTransmission();
  // Measure the gyro's bias while the bike stands still, then ride off.
  float a, r, y, sx = 0, sz = 0;
  for (int i = 0; i < 50; i++) {
    readImu(a, r, y);
    sx += r;
    sz += y;
    delay(1);
  }
  biasX = sx / 50;
  biasZ = sz / 50;
  readImu(a, r, y);
  roll = a;
  digitalWrite(AIN1, HIGH);
  digitalWrite(AIN2, LOW);
  analogWrite(PWMA, SPEED);
  last = micros();
}

void loop() {
  if (micros() - last < DT_US) return;
  last += DT_US;
  float dt = DT_US / 1e6;

  float accRoll, rollRate, yawRate;
  readImu(accRoll, rollRate, yawRate);
  rollRate -= biasX;
  yawRate -= biasZ;
  roll = ALPHA * (roll + rollRate * dt) + (1 - ALPHA) * accRoll;
  heading += yawRate * dt;  // degrees turned left since the start

  // Turned left of the course: lean right a little, and the lean loop steers right.
  float wantRoll = KH * heading;
  setSteer(-(KP * (roll - wantRoll) + KD * rollRate));

  static int n = 0;
  if (++n % 40 == 0) {
    Serial.print("roll ");
    Serial.print(roll, 2);
    Serial.print(" heading ");
    Serial.println(heading, 1);
  }
}
`;

export const BALLBOT_SKETCH = `// Ballbot: a robot balancing on one ball. Three omni wheels press on the top of the ball, 120
// degrees apart, and roll it in any direction under the body, like the kiwi drive rolls the
// floor. Each wheel pushes only along its rim, so two lean loops (forward and sideways) are
// mixed into the three wheel speeds.
#include <Wire.h>

const byte MPU = 0x68;
// Two L298Ns: drv1 runs wheels 1 (A) and 2 (B), drv2 wheel 3 (A). Wheel 1 is at the front.
struct Wheel { int en, in1, in2; };
Wheel W1 = {9, 8, 7}, W2 = {3, 5, 4}, W3 = {10, 12, 13};

// Gains in PWM per degree of lean, per degree per second, and the "lean back" loop (KV) on
// how hard the wheels have been driving, which keeps the ball from running away.
float KP = 36, KD = 2.7, KV = 2;
const float ALPHA = 0.98;  // complementary filter
const unsigned long DT_US = 5000;  // 200 Hz

float pitch = 0, roll = 0;   // lean forward and lean right, degrees
float biasX = 0, biasY = 0;  // gyro biases, degrees per second
float driveX = 0, driveZ = 0;  // the forward and sideways drive, smoothed
unsigned long last = 0;

int16_t read16() { return Wire.read() << 8 | Wire.read(); }

// Lean angles from the accelerometer and their rates from the gyro, degrees and degrees/s.
void readImu(float &accPitch, float &accRoll, float &pitchRate, float &rollRate) {
  Wire.beginTransmission(MPU);
  Wire.write(0x3B);
  Wire.endTransmission(false);
  Wire.requestFrom(MPU, (byte)14);
  int16_t ax = read16(), ay = read16(), az = read16();
  read16();  // temperature
  int16_t gx = read16(), gy = read16();
  read16();  // gyro z
  // Leaning forward tips the chip's X axis down: gravity shows up as a negative ax.
  accPitch = atan2(-(float)ax, (float)az) * 180 / PI;
  accRoll = atan2((float)ay, (float)az) * 180 / PI;
  pitchRate = gy / 131.0;
  rollRate = gx / 131.0;
}

void wheel(Wheel w, float speed) {
  int s = constrain((int)speed, -255, 255);
  digitalWrite(w.in1, s >= 0 ? HIGH : LOW);
  digitalWrite(w.in2, s >= 0 ? LOW : HIGH);
  analogWrite(w.en, abs(s));
}

void setup() {
  Serial.begin(115200);
  Wheel all[] = {W1, W2, W3};
  for (Wheel w : all) {
    pinMode(w.en, OUTPUT);
    pinMode(w.in1, OUTPUT);
    pinMode(w.in2, OUTPUT);
  }
  Wire.begin();
  Wire.setClock(400000);
  Wire.beginTransmission(MPU);
  Wire.write(0x6B);
  Wire.write(0);  // wake up
  Wire.endTransmission();
  float a, b, rx, ry, sx = 0, sy = 0;
  for (int i = 0; i < 50; i++) {
    readImu(a, b, ry, rx);
    sx += rx;
    sy += ry;
    delay(1);
  }
  biasX = sx / 50;
  biasY = sy / 50;
  readImu(pitch, roll, ry, rx);
  last = micros();
}

void loop() {
  if (micros() - last < DT_US) return;
  last += DT_US;
  float dt = DT_US / 1e6;

  float accPitch, accRoll, pitchRate, rollRate;
  readImu(accPitch, accRoll, pitchRate, rollRate);
  pitchRate -= biasY;
  rollRate -= biasX;
  pitch = ALPHA * (pitch + pitchRate * dt) + (1 - ALPHA) * accPitch;
  roll = ALPHA * (roll + rollRate * dt) + (1 - ALPHA) * accRoll;

  // Leaning forward: roll the ball forward (drive the top of the ball backward) to get it back
  // under the body. dx and dz are the ball's wanted roll forward and to the right.
  float dx = -(KP * pitch + KD * pitchRate) + KV * driveX;
  float dz = -(KP * roll + KD * rollRate) + KV * driveZ;
  driveX += 0.02 * (dx - driveX);
  driveZ += 0.02 * (dz - driveZ);

  // Each wheel turns the ball about its own axle: the share of (dx, dz) along that axle.
  wheel(W1, -0.707 * dz);
  wheel(W2, 0.354 * dz - 0.612 * dx);
  wheel(W3, 0.354 * dz + 0.612 * dx);

  static int n = 0;
  if (++n % 40 == 0) {
    Serial.print("pitch ");
    Serial.print(pitch, 2);
    Serial.print(" roll ");
    Serial.println(roll, 2);
  }
}
`;

export const PLATE_SKETCH = `// Ball on plate: two servos tilt a plate to roll a steel ball to the centre and hold it there.
// A 4-wire resistive touch panel on the plate says where the ball is: drive one sheet HIGH at
// one edge and LOW at the other, and the other sheet reads the voltage where the ball presses.
#include <Servo.h>

// Touch panel: X+ on A0, Y+ on A1 (they are read), X- on 8, Y- on 9 (only driven).
const int XP = A0, YP = A1, XM = 8, YM = 9;
const float SIZE_MM = 200;  // the panel is 200 x 200 mm

// Gains: servo degrees per mm off the centre, per mm/s of ball speed.
float KP = 0.3, KD = 0.06;
const unsigned long DT_US = 20000;  // 50 Hz: twice the servo's own update rate is enough

Servo servoX, servoY;
float lastX = 0, lastY = 0, vx = 0, vy = 0;
bool first = true;
unsigned long last = 0;

// One axis of the touch panel, mm from the centre, or -999 if nothing presses on it.
float readAxis(int high, int low, int sense, int other) {
  pinMode(other, INPUT);
  pinMode(sense, INPUT);
  pinMode(high, OUTPUT);
  pinMode(low, OUTPUT);
  digitalWrite(high, HIGH);
  digitalWrite(low, LOW);
  delayMicroseconds(20);  // let the sheet settle
  int raw = analogRead(sense);
  if (raw < 5) return -999;  // nothing touches: the sense sheet floats at 0 V
  return (raw / 1023.0 - 0.5) * SIZE_MM;
}

// Tilt in degrees from level; a bigger X tilt lifts the plate's +X edge.
void tilt(Servo &s, float deg) {
  deg = constrain(deg, -20, 20);
  s.writeMicroseconds(1472 + deg * (2400 - 544) / 180.0);
}

void setup() {
  Serial.begin(115200);
  servoX.attach(10);
  servoY.attach(11);
  tilt(servoX, 0);
  tilt(servoY, 0);
  last = micros();
}

void loop() {
  if (micros() - last < DT_US) return;
  last += DT_US;
  float dt = DT_US / 1e6;

  float x = readAxis(XP, XM, YP, YM);  // the X sheet carries the gradient, Y senses
  float y = readAxis(YP, YM, XP, XM);
  if (x == -999 || y == -999) {  // no ball: hold the plate level
    tilt(servoX, 0);
    tilt(servoY, 0);
    first = true;
    return;
  }
  if (first) {  // no speed yet: start from where the ball is
    lastX = x;
    lastY = y;
    first = false;
  }
  vx = 0.6 * vx + 0.4 * (x - lastX) / dt;
  vy = 0.6 * vy + 0.4 * (y - lastY) / dt;
  lastX = x;
  lastY = y;

  // The ball is right of the centre and rolling right: lift the right edge so it rolls back.
  tilt(servoX, KP * x + KD * vx);
  tilt(servoY, KP * y + KD * vy);

  static int n = 0;
  if (++n % 10 == 0) {
    Serial.print("x ");
    Serial.print(x, 1);
    Serial.print(" y ");
    Serial.println(y, 1);
  }
}
`;

type Part = Project["parts"][0];
const part = (id: string, type: string, x: number, y: number, props: Part["props"] = {}): Part => ({
  id,
  type,
  x,
  y,
  rotation: 0,
  props,
});
const wires = (...specs: string[]): Project["wires"] =>
  specs.map((spec, i) => {
    const [from = "", to = "", color = "green"] = spec.split(" ");
    const ref = (s: string) => {
      const [p = "", pin = ""] = s.split(/:(.*)/s);
      return { part: p, pin };
    };
    return { id: `w${i + 1}`, from: ref(from), to: ref(to), color, points: [] };
  });

/** An L298N with both enable jumpers off and its six logic pins on the given board pins. */
function l298n(id: string, [ena, in1, in2, in3, in4, enb]: string[], gnd: string) {
  return wires(
    `${id}:ENA uno:${ena}`,
    `${id}:IN1 uno:${in1} blue`,
    `${id}:IN2 uno:${in2} orange`,
    `${id}:IN3 uno:${in3} yellow`,
    `${id}:IN4 uno:${in4} white`,
    `${id}:ENB uno:${enb} purple`,
    `${id}:12V uno:VIN red`,
    `${id}:GND uno:${gnd} black`,
  );
}
const noJumpers = { enaJumper: false, enbJumper: false };
/** Renumbers wire ids after joining several lists. */
const join = (...lists: Project["wires"][]) =>
  lists.flat().map((w, i) => ({ ...w, id: `w${i + 1}` }));

/** A flat 4 × 4 m floor with a square marked out, for the holonomic robots. */
export function openFloor(): WorldSpecInput {
  return {
    version: 1,
    name: "Open floor",
    floor: {
      kind: "flat",
      size: [4, 4],
      lines: [
        {
          points: [
            [0, 0],
            [0.4, 0],
            [0.4, -0.4],
            [0, -0.4],
          ],
          closed: true,
          width: 0.019,
        },
      ],
    },
    goals: [{ id: "start", center: [0, 0], radius: 0.08 }],
    spawn: { position: [0, 0], heading: 0 },
  };
}

/** A floor with a 15° ramp ahead of the spawn point, for the tank. */
export function rampYard(): WorldSpecInput {
  return {
    version: 1,
    name: "Ramp yard",
    floor: { kind: "flat", size: [4, 3] },
    ramps: [{ position: [0.8, 0], length: 0.75, width: 0.5, height: 0.2 }],
    obstacles: [
      { shape: "box", size: [0.5, 0.2, 0.5], position: [1.425, 0.1, 0], color: "#a8a29e" },
    ],
    // The zone starts at the top of the slope: the tank parks with its front on the platform.
    goals: [{ id: "top", center: [1.3, 0], halfSize: [0.25, 0.25] }],
    spawn: { position: [0, 0], heading: 0 },
  };
}

/** A flat floor with a 30 cm spot to stay on, for the balancing robot. */
export function balanceFloor(): WorldSpecInput {
  return {
    version: 1,
    name: "Balance floor",
    floor: { kind: "flat", size: [4, 4] },
    goals: [{ id: "spot", center: [0, 0], radius: 0.3 }],
    spawn: { position: [0, 0], heading: 0 },
  };
}

export function mecanumProject(): RobotProject {
  return {
    version: 1,
    board: "arduino-uno",
    parts: [
      part("uno", "arduino-uno", 0, 220),
      part("drv1", "l298n", 230, 0, noJumpers),
      part("drv2", "l298n", 480, 0, noJumpers),
    ],
    wires: join(
      l298n("drv1", ["9", "8", "7", "5", "4", "3"], "GND.1"),
      l298n("drv2", ["10", "12", "13", "A0", "A1", "11"], "GND.2"),
    ),
    code: MECANUM_SKETCH,
    robot: robotSpec.parse(mecanumCar()),
    world: openFloor(),
  };
}

export function kiwiProject(): RobotProject {
  return {
    version: 1,
    board: "arduino-uno",
    parts: [
      part("uno", "arduino-uno", 0, 220),
      part("drv1", "l298n", 230, 0, noJumpers),
      part("drv2", "l298n", 480, 0, { enaJumper: false, enbJumper: true }),
    ],
    wires: join(
      l298n("drv1", ["9", "8", "7", "5", "4", "3"], "GND.1"),
      wires(
        "drv2:ENA uno:10",
        "drv2:IN1 uno:12 blue",
        "drv2:IN2 uno:13 orange",
        "drv2:12V uno:VIN red",
        "drv2:GND uno:GND.2 black",
      ),
    ),
    code: KIWI_SKETCH,
    robot: robotSpec.parse(kiwiDrive()),
    world: openFloor(),
  };
}

export function tankProject(): RobotProject {
  return {
    version: 1,
    board: "arduino-uno",
    parts: [part("uno", "arduino-uno", 0, 220), part("l298n1", "l298n", 230, 0, noJumpers)],
    wires: l298n("l298n1", ["9", "8", "7", "5", "4", "3"], "GND.2"),
    code: TANK_SKETCH,
    robot: robotSpec.parse(tank()),
    world: rampYard(),
  };
}

export function balanceProject(): RobotProject {
  return {
    version: 1,
    board: "arduino-uno",
    parts: [
      part("uno", "arduino-uno", 0, 220),
      part("tb1", "tb6612", 260, 0),
      part("imu1", "mpu6050", 460, 20),
      // Hall encoders on the JGA25 motors: 360 counts per wheel turn on each channel.
      part("encL", "wheel-encoder", 460, 130, { ppr: 360 }),
      part("encR", "wheel-encoder", 460, 220, { ppr: 360 }),
    ],
    wires: wires(
      "tb1:PWMA uno:5",
      "tb1:AIN1 uno:7 blue",
      "tb1:AIN2 uno:8 orange",
      "tb1:PWMB uno:6",
      "tb1:BIN1 uno:9 yellow",
      "tb1:BIN2 uno:10 white",
      "tb1:STBY uno:4 purple",
      "tb1:VM uno:VIN red",
      "tb1:VCC uno:5V red",
      "tb1:GND.1 uno:GND.1 black",
      "imu1:VCC uno:5V red",
      "imu1:GND uno:GND.2 black",
      "imu1:SDA uno:A4 blue",
      "imu1:SCL uno:A5 yellow",
      "encL:VCC uno:5V red",
      "encL:GND uno:GND.2 black",
      "encL:A uno:2",
      "encL:B uno:11 white",
      "encR:VCC uno:5V red",
      "encR:GND uno:GND.2 black",
      "encR:A uno:3",
      "encR:B uno:12 white",
    ),
    code: BALANCE_SKETCH,
    robot: robotSpec.parse(balanceBot()),
    world: balanceFloor(),
  };
}

/** A 3 m track between two walls, for the cart-pole: the walls stand in for the rail's ends. */
export function cartTrack(): WorldSpecInput {
  const wall = (x: number) => ({
    from: [x, -0.3] as [number, number],
    to: [x, 0.3] as [number, number],
    height: 0.1,
  });
  return {
    version: 1,
    name: "Cart track",
    floor: {
      kind: "flat",
      size: [4, 1.5],
      lines: [
        {
          points: [
            [-1.4, 0],
            [1.4, 0],
          ],
          width: 0.019,
        },
      ],
    },
    walls: [wall(-1.5), wall(1.5)],
    goals: [{ id: "middle", center: [0, 0], halfSize: [0.3, 0.3] }],
    spawn: { position: [0, 0], heading: 0 },
  };
}

export function cartPoleProject(): RobotProject {
  return {
    version: 1,
    board: "arduino-uno",
    parts: [
      part("uno", "arduino-uno", 0, 220),
      part("tb1", "tb6612", 260, 0),
      // The pivot encoder: a 2000-line optical encoder on the rod's shaft.
      part("encP", "wheel-encoder", 460, 40, { ppr: 2000 }),
      // A Hall encoder on one wheel motor: 360 counts per wheel turn.
      part("encC", "wheel-encoder", 460, 140, { ppr: 360 }),
    ],
    wires: wires(
      "tb1:PWMA uno:5",
      "tb1:AIN1 uno:7 blue",
      "tb1:AIN2 uno:8 orange",
      "tb1:STBY uno:4 purple",
      "tb1:VM uno:VIN red",
      "tb1:VCC uno:5V red",
      "tb1:GND.1 uno:GND.1 black",
      "encP:VCC uno:5V red",
      "encP:GND uno:GND.2 black",
      "encP:A uno:2",
      "encP:B uno:11 white",
      "encC:VCC uno:5V red",
      "encC:GND uno:GND.2 black",
      "encC:A uno:3",
      "encC:B uno:12 white",
    ),
    code: CARTPOLE_SKETCH,
    robot: robotSpec.parse(cartPendulum()),
    world: cartTrack(),
  };
}

/** A long, flat 20 × 8 m floor for the bicycle, with the finish line 5 m from the start. */
export function bikeTrack(): WorldSpecInput {
  return {
    version: 1,
    name: "Bike track",
    floor: {
      kind: "flat",
      size: [20, 8],
      lines: [
        {
          points: [
            [-3, 0],
            [8, 0],
          ],
          width: 0.019,
        },
      ],
    },
    goals: [{ id: "finish", center: [2, 0], halfSize: [0.3, 1.5] }],
    spawn: { position: [-3, 0], heading: 0 },
  };
}

/** A flat 8 × 8 m floor with a 1 m circle to stay in, for the ballbot. */
export function ballbotFloor(): WorldSpecInput {
  return {
    version: 1,
    name: "Ballbot floor",
    floor: { kind: "flat", size: [8, 8] },
    goals: [{ id: "spot", center: [0, 0], radius: 1 }],
    spawn: { position: [0, 0], heading: 0 },
  };
}

/** The ball-on-plate table: the steel ball starts 50 mm off the centre of the plate. */
export function ballTable(): WorldSpecInput {
  return {
    version: 1,
    name: "Ball table",
    floor: { kind: "flat", size: [2, 2] },
    movables: [
      {
        id: "ball",
        shape: "sphere",
        radius: 0.0125,
        mass: 0.064,
        position: [0.05, 0.171, 0.04],
        color: "#d0d0d0",
        friction: 0.6,
      },
    ],
    // On the floor plan, the plate's centre: the ball must end within 25 mm of it.
    goals: [{ id: "centre", center: [0, 0], radius: 0.025 }],
    spawn: { position: [0, 0], heading: 0 },
  };
}

export function bicycleProject(): RobotProject {
  return {
    version: 1,
    board: "arduino-uno",
    parts: [
      part("uno", "arduino-uno", 0, 220),
      part("tb1", "tb6612", 260, 0),
      part("servo1", "servo", 460, 0),
      part("imu1", "mpu6050", 460, 160),
    ],
    wires: wires(
      "tb1:PWMA uno:5",
      "tb1:AIN1 uno:7 blue",
      "tb1:AIN2 uno:8 orange",
      "tb1:STBY uno:4 purple",
      "tb1:VM uno:VIN red",
      "tb1:VCC uno:5V red",
      "tb1:GND.1 uno:GND.1 black",
      "servo1:PWM uno:9 orange",
      "servo1:V+ uno:5V red",
      "servo1:GND uno:GND.2 black",
      "imu1:VCC uno:5V red",
      "imu1:GND uno:GND.2 black",
      "imu1:SDA uno:A4 blue",
      "imu1:SCL uno:A5 yellow",
    ),
    code: BICYCLE_SKETCH,
    robot: robotSpec.parse(bicycle()),
    world: bikeTrack(),
  };
}

export function ballbotProject(): RobotProject {
  return {
    version: 1,
    board: "arduino-uno",
    parts: [
      part("uno", "arduino-uno", 0, 220),
      part("drv1", "l298n", 230, 0, noJumpers),
      part("drv2", "l298n", 480, 0, { enaJumper: false, enbJumper: true }),
      part("imu1", "mpu6050", 480, 240),
    ],
    wires: join(
      l298n("drv1", ["9", "8", "7", "5", "4", "3"], "GND.1"),
      wires(
        "drv2:ENA uno:10",
        "drv2:IN1 uno:12 blue",
        "drv2:IN2 uno:13 orange",
        "drv2:12V uno:VIN red",
        "drv2:GND uno:GND.2 black",
        "imu1:VCC uno:5V red",
        "imu1:GND uno:GND.2 black",
        "imu1:SDA uno:A4 blue",
        "imu1:SCL uno:A5 yellow",
      ),
    ),
    code: BALLBOT_SKETCH,
    robot: robotSpec.parse(ballbot()),
    world: ballbotFloor(),
  };
}

export function plateProject(): RobotProject {
  return {
    version: 1,
    board: "arduino-uno",
    parts: [
      part("uno", "arduino-uno", 0, 220),
      part("servoX", "servo", 260, 0),
      part("servoY", "servo", 260, 140),
      part("panel", "touch-panel", 480, 60, { touched: true }),
    ],
    wires: wires(
      "servoX:PWM uno:10 orange",
      "servoX:V+ uno:5V red",
      "servoX:GND uno:GND.1 black",
      "servoY:PWM uno:11 orange",
      "servoY:V+ uno:5V red",
      "servoY:GND uno:GND.1 black",
      "panel:X+ uno:A0 blue",
      "panel:Y+ uno:A1 yellow",
      "panel:X- uno:8 white",
      "panel:Y- uno:9 green",
    ),
    code: PLATE_SKETCH,
    robot: robotSpec.parse(ballOnPlate()),
    world: ballTable(),
  };
}

export const SPECIAL_EXAMPLES: RobotExample[] = [
  {
    id: "robot-mecanum",
    title: "Robot: mecanum car",
    summary: "Four mecanum wheels drive a square without turning: forward, strafe, back, strafe.",
    project: mecanumProject(),
  },
  {
    id: "robot-kiwi",
    title: "Robot: kiwi drive",
    summary: "Three omni wheels 120° apart drive forward, spin and slide sideways.",
    project: kiwiProject(),
  },
  {
    id: "robot-tank",
    title: "Robot: tank",
    summary: "Two rubber tracks: turn on the spot, then climb a 15° ramp.",
    project: tankProject(),
  },
  {
    id: "robot-balance",
    title: "Robot: self-balancing robot",
    summary: "An MPU6050, a complementary filter and a PID loop keep a two-wheeled robot upright.",
    project: balanceProject(),
  },
  {
    id: "robot-cartpole",
    title: "Robot: inverted pendulum on a cart",
    summary:
      "A cart drives under a free rod to keep it upright, with a PD loop on the pivot encoder.",
    project: cartPoleProject(),
  },
  {
    id: "robot-bicycle",
    title: "Robot: self-balancing bicycle",
    summary: "A bike that stays up by steering into its fall, with an MPU6050 and a PD loop.",
    project: bicycleProject(),
  },
  {
    id: "robot-ballbot",
    title: "Robot: ballbot",
    summary: "Three omni wheels roll a ball under the robot to keep it standing on top.",
    project: ballbotProject(),
  },
  {
    id: "robot-ball-plate",
    title: "Robot: ball on plate",
    summary: "Two servos tilt a plate to hold a steel ball in the centre, read by a touch panel.",
    project: plateProject(),
  },
];
