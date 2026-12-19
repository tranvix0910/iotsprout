/*
 * Sketches of the arm and machine starter projects (T15.17). Each one runs on the Uno and the
 * same device models as the circuit on the canvas: servos on pins through Servo.h, A4988
 * drivers on STEP/DIR pins, the TCS34725 on I2C, an L298N for DC motors.
 */

/** Shared by the plotter, CNC and printer: one A4988 step, and a two-axis Bresenham line. */
const STEPPERS = `// Each A4988 takes one step on a rising edge of STEP, in the direction DIR gives.
// delayMicroseconds() only waits up to 16383 us, so long waits go through delay().
void wait(unsigned long us) {
  if (us > 16000) delay(us / 1000);
  else delayMicroseconds(us);
}

void pulse(int stepPin) {
  digitalWrite(stepPin, HIGH);
  delayMicroseconds(2);
  digitalWrite(stepPin, LOW);
}

// Where each axis is, in steps from home.
long posX = 0, posY = 0;

// Move both axes in a straight line to (x, y) in steps (Bresenham's line algorithm):
// the longer axis steps every time, the shorter one when its error builds up past half.
void lineTo(long x, long y, unsigned long usPerStep) {
  long dx = abs(x - posX), dy = abs(y - posY);
  digitalWrite(X_DIR, x >= posX ? HIGH : LOW);
  digitalWrite(Y_DIR, y >= posY ? HIGH : LOW);
  int sx = x >= posX ? 1 : -1, sy = y >= posY ? 1 : -1;
  long n = max(dx, dy), err = n / 2;
  for (long i = 0; i < n; i++) {
    if (dx >= dy) {
      pulse(X_STEP); posX += sx;
      err -= dy;
      if (err < 0) { pulse(Y_STEP); posY += sy; err += dx; }
    } else {
      pulse(Y_STEP); posY += sy;
      err -= dx;
      if (err < 0) { pulse(X_STEP); posX += sx; err += dy; }
    }
    wait(usPerStep);
  }
}`;

export const PLOTTER_SKETCH = `// XY plotter: draw a 40 mm square, then a five-pointed star, with a pen on two belt axes.
// Each A4988 turns a NEMA 17; a GT2 belt on a 20-tooth pulley moves 40 mm per turn,
// 200 full steps per turn, so 5 steps per millimetre. An SG90 lifts the pen.
#include <Servo.h>

const int X_STEP = 2, X_DIR = 5, Y_STEP = 3, Y_DIR = 6;
const int PEN_PIN = 9, PEN_UP = 60, PEN_DOWN = 120;
const float STEPS_PER_MM = 5.0;
Servo pen;

${STEPPERS}

void penUp() { pen.write(PEN_UP); delay(250); }
void penDown() { pen.write(PEN_DOWN); delay(250); }

// Move the pen to (x, y) in millimetres from home at 2000 us per step (about 100 mm/s).
void moveMm(float x, float y) {
  lineTo(lround(x * STEPS_PER_MM), lround(y * STEPS_PER_MM), 2000);
}

void setup() {
  Serial.begin(115200);
  int outs[] = {X_STEP, X_DIR, Y_STEP, Y_DIR};
  for (int p : outs) pinMode(p, OUTPUT);
  pen.attach(PEN_PIN);
  penUp();

  // A 40 mm square with its corner at (10, 10).
  moveMm(10, 10);
  penDown();
  moveMm(50, 10);
  moveMm(50, 50);
  moveMm(10, 50);
  moveMm(10, 10);
  penUp();
  Serial.println("square done");

  // A star: five points on a 20 mm circle around (110, 30), visited every second point.
  for (int i = 0; i <= 5; i++) {
    float a = (i * 2 % 5) * 2 * PI / 5 - PI / 2;
    moveMm(110 + 20 * cos(a), 30 + 20 * sin(a));
    if (i == 0) penDown();
  }
  penUp();
  moveMm(0, 0);
  Serial.println("star done");
}

void loop() {}
`;

export const CNC_SKETCH = `// Mini CNC: run a G-code program that engraves the letters "IO" into the workpiece.
// X and Y are belt axes (5 steps per mm); Z is a T8 lead screw (25 steps per mm, positive
// steps lower the spindle). The bit starts 10 mm above the wood.
const int X_STEP = 2, X_DIR = 5, Y_STEP = 3, Y_DIR = 6, Z_STEP = 4, Z_DIR = 7;
const float XY_STEPS_PER_MM = 5.0, Z_STEPS_PER_MM = 25.0;

// The program. G0 moves fast with the bit up, G1 cuts at the feed rate F (mm/min).
// Z is the depth below the starting height: Z10 touches the wood, Z11 cuts 1 mm deep.
const char PROGRAM[] PROGMEM =
  "G21 G90\\n"
  "G0 Z8\\n"
  "G0 X10 Y10\\n"     // the I: a line from (10, 10) to (10, 40)
  "G1 Z11 F300\\n"
  "G1 Y40 F600\\n"
  "G0 Z8\\n"
  "G0 X25 Y10\\n"     // the O: a 30 x 20 mm rectangle
  "G1 Z11 F300\\n"
  "G1 X45 F600\\n"
  "G1 Y40\\n"
  "G1 X25\\n"
  "G1 Y10\\n"
  "G0 Z0\\n"
  "G0 X0 Y0\\n"
  "M2\\n";

${STEPPERS}

long posZ = 0;
float x = 0, y = 0, zmm = 0, feed = 300;

void zTo(long z, unsigned long usPerStep) {
  digitalWrite(Z_DIR, z >= posZ ? HIGH : LOW);
  while (posZ != z) {
    pulse(Z_STEP);
    posZ += z > posZ ? 1 : -1;
    wait(usPerStep);
  }
}

// The number after letter c on the line, or keep if the line has no such word.
float word(const char *line, char c, float keep) {
  const char *p = strchr(line, c);
  return p ? atof(p + 1) : keep;
}

void run(const char *line) {
  int g = (int)word(line, 'G', -1);
  if (strchr(line, 'M') && (int)word(line, 'M', 0) == 2) return;
  if (g != 0 && g != 1) return;  // G21, G90: millimetres and absolute moves, our only modes
  feed = word(line, 'F', feed);
  float nx = word(line, 'X', x), ny = word(line, 'Y', y), nz = word(line, 'Z', zmm);
  // Rapid moves at 2000 mm/min; cuts at the feed rate. us per step = 60e6 / (mm/min * steps/mm).
  float rate = g == 0 ? 2000 : feed;
  if (nz != zmm) zTo(lround(nz * Z_STEPS_PER_MM), 60e6 / (rate * Z_STEPS_PER_MM));
  if (nx != x || ny != y)
    lineTo(lround(nx * XY_STEPS_PER_MM), lround(ny * XY_STEPS_PER_MM), 60e6 / (rate * XY_STEPS_PER_MM));
  Serial.print("at X");
  Serial.print(posX / XY_STEPS_PER_MM);
  Serial.print(" Y");
  Serial.println(posY / XY_STEPS_PER_MM);
  x = nx; y = ny; zmm = nz;
}

void setup() {
  Serial.begin(115200);
  int outs[] = {X_STEP, X_DIR, Y_STEP, Y_DIR, Z_STEP, Z_DIR};
  for (int p : outs) pinMode(p, OUTPUT);
  char line[48];
  int n = 0;
  for (int i = 0;; i++) {
    char c = pgm_read_byte(PROGRAM + i);
    if (c == 0) break;
    if (c == '\\n') {
      line[n] = 0;
      Serial.println(line);
      run(line);
      n = 0;
    } else if (n < 47) line[n++] = c;
  }
  Serial.println("done");
}

void loop() {}
`;

export const PRINTER_SKETCH = `// 3D printer: print a hollow 20 mm square tube, 5 layers of 0.2 mm.
// X and Y belts (5 steps per mm), a Z lead screw (25 steps per mm, positive steps raise the
// nozzle) and the extruder stepper: filament flows while it turns forward.
const int X_STEP = 2, X_DIR = 5, Y_STEP = 3, Y_DIR = 6, Z_STEP = 4, Z_DIR = 7;
const int E_STEP = 12, E_DIR = 13;
const float STEPS_PER_MM = 5.0;
const int LAYERS = 5, LAYER_Z_STEPS = 5;  // 0.2 mm = 5 steps of 0.04 mm
// One extruder step per 4 XY steps (0.8 mm of line) lays a bead about 0.45 mm wide.
const int XY_STEPS_PER_E = 4;

${STEPPERS}

long count = 0;

// Like lineTo, but feeds the extruder as the head moves.
void printTo(float xmm, float ymm) {
  long x = lround(xmm * STEPS_PER_MM), y = lround(ymm * STEPS_PER_MM);
  long dx = abs(x - posX), dy = abs(y - posY);
  digitalWrite(X_DIR, x >= posX ? HIGH : LOW);
  digitalWrite(Y_DIR, y >= posY ? HIGH : LOW);
  digitalWrite(E_DIR, HIGH);
  int sx = x >= posX ? 1 : -1, sy = y >= posY ? 1 : -1;
  long n = max(dx, dy), err = n / 2;
  for (long i = 0; i < n; i++) {
    if (dx >= dy) {
      pulse(X_STEP); posX += sx; err -= dy;
      if (err < 0) { pulse(Y_STEP); posY += sy; err += dx; }
    } else {
      pulse(Y_STEP); posY += sy; err -= dx;
      if (err < 0) { pulse(X_STEP); posX += sx; err += dy; }
    }
    if (++count % XY_STEPS_PER_E == 0) pulse(E_STEP);
    delayMicroseconds(4000);  // 50 mm/s
  }
}

void layerUp() {
  digitalWrite(Z_DIR, HIGH);
  for (int i = 0; i < LAYER_Z_STEPS; i++) { pulse(Z_STEP); delay(2); }
}

void setup() {
  Serial.begin(115200);
  int outs[] = {X_STEP, X_DIR, Y_STEP, Y_DIR, Z_STEP, Z_DIR, E_STEP, E_DIR};
  for (int p : outs) pinMode(p, OUTPUT);
  // The square's corner at (40, 40): the middle of the 100 mm bed.
  lineTo(40 * STEPS_PER_MM, 40 * STEPS_PER_MM, 1000);
  for (int layer = 1; layer <= LAYERS; layer++) {
    printTo(60, 40);
    printTo(60, 60);
    printTo(40, 60);
    printTo(40, 40);
    Serial.print("layer ");
    Serial.println(layer);
    layerUp();
  }
  Serial.println("done");
}

void loop() {}
`;

/** Shared by the arm sketches: servo pins and the R3 inverse kinematics. */
export const ARM_SKETCH = `// 5-servo arm: pick the red cube and drop it in the box, using inverse kinematics.
// Servos: base D3, shoulder D5, elbow D6, wrist D9, gripper D10 (Servo.h, 90 = rest pose).
// Lengths in mm: shoulder 70 above the floor, upper arm 120, forearm 120, the wrist link 30
// and the gripper 40 from the wrist to the middle of the jaws.
#include <Servo.h>

const float SHOULDER_Y = 70, UPPER = 120, FORE = 120, WRIST = 30, REACH = 40;
const int OPEN = 90, CLOSED = 130;
Servo base, shoulder, elbow, wrist, grip;

// Where the jaws are now (mm, robot frame: x forward, y up, z to the right).
float cx = FORE, cy = SHOULDER_Y + UPPER - WRIST - REACH, cz = 0;

// Inverse kinematics: servo angles that put the jaws at (x, y, z), gripper pointing down.
bool solve(float x, float y, float z, float out[4]) {
  float yaw = atan2(-z, x);                  // turn the base toward the point
  float r = sqrt(x * x + z * z);             // distance out from the base axis
  float h = y + WRIST + REACH - SHOULDER_Y;  // wrist joint height above the shoulder
  float c2 = (r * r + h * h - UPPER * UPPER - FORE * FORE) / (2 * UPPER * FORE);
  if (c2 < -1 || c2 > 1) return false;       // out of reach
  float t2 = -acos(c2);                      // elbow up
  float t1 = atan2(h, r) - atan2(FORE * sin(t2), UPPER + FORE * cos(t2));
  out[0] = 90 + degrees(yaw);
  out[1] = degrees(t1);
  out[2] = 180 + degrees(t2);
  out[3] = 90 - degrees(t1 + t2);            // keep the gripper vertical
  return true;
}

// Move the jaws in a straight line to (x, y, z), 5 mm at a time.
void moveTo(float x, float y, float z) {
  float d = sqrt(sq(x - cx) + sq(y - cy) + sq(z - cz));
  int n = max(1, (int)ceil(d / 5));
  for (int i = 1; i <= n; i++) {
    float a[4];
    float k = (float)i / n;
    if (!solve(cx + (x - cx) * k, cy + (y - cy) * k, cz + (z - cz) * k, a)) {
      Serial.println("out of reach");
      return;
    }
    base.write(a[0]);
    shoulder.write(a[1]);
    elbow.write(a[2]);
    wrist.write(a[3]);
    delay(40);
  }
  cx = x; cy = y; cz = z;
  delay(300);
}

void gripTo(int angle) {
  grip.write(angle);
  delay(500);
}

void setup() {
  Serial.begin(115200);
  base.attach(3);
  shoulder.attach(5);
  elbow.attach(6);
  wrist.attach(9);
  grip.attach(10);
  gripTo(OPEN);

  // The cube (25 mm) sits at x 150, z 60; the box is at x 150, z -80.
  moveTo(150, 60, 60);      // above the cube
  moveTo(150, 14.5, 60);    // jaws around its middle
  gripTo(CLOSED);
  Serial.println("gripped");
  moveTo(150, 70, 60);      // lift
  moveTo(150, 70, -80);     // carry
  moveTo(150, 30, -80);     // lower into the box
  gripTo(OPEN);
  Serial.println("placed");
  moveTo(150, 70, -80);
}

void loop() {}
`;

export const PLANAR_ARM_SKETCH = `// 2-DOF arm: touch three points with the tip, using inverse kinematics.
// Shoulder servo on D3, elbow on D5 (90 = rest: upper arm up, forearm forward).
// Upper arm 120 mm, forearm 100 mm; points are (x forward, y up) from the shoulder, in mm.
#include <Servo.h>

const float L1 = 120, L2 = 100;
Servo shoulder, elbow;

// The law of cosines gives the elbow angle; the shoulder points at the target, corrected
// for the bend. t1 is from horizontal, t2 relative to the upper arm (negative = elbow up).
bool reach(float x, float y) {
  float c2 = (x * x + y * y - L1 * L1 - L2 * L2) / (2 * L1 * L2);
  if (c2 < -1 || c2 > 1) return false;
  float t2 = -acos(c2);
  float t1 = atan2(y, x) - atan2(L2 * sin(t2), L1 + L2 * cos(t2));
  // At rest t1 = 90 and t2 = -90; each servo turns its joint by (angle - 90).
  shoulder.write(degrees(t1));
  elbow.write(180 + degrees(t2));
  return true;
}

void setup() {
  Serial.begin(115200);
  shoulder.attach(3);
  elbow.attach(5);
  float points[3][2] = {{150, 60}, {80, 150}, {180, -20}};
  for (int i = 0; i < 3; i++) {
    if (reach(points[i][0], points[i][1])) {
      Serial.print("point ");
      Serial.println(i + 1);
    } else Serial.println("out of reach");
    delay(1500);
  }
}

void loop() {}
`;

export const PAN_TILT_SKETCH = `// Pan-tilt laser: draw a square with the laser dot on the wall 1 m away.
// Pan servo on D3 (positive turns left), tilt on D5 (positive aims up).
// The laser sits 100 mm above the floor; the square's centre is 200 mm up the wall.
#include <Servo.h>

Servo pan, tilt;
const float WALL = 1000;   // mm from the pan axis to the wall
const float HEIGHT = 100;  // mm from the floor to the laser

// Aim at the point on the wall "left" mm left of straight ahead and "up" mm above the floor.
// Pan: the angle in the floor plane. Tilt: the angle up from the floor plane, over the
// horizontal distance to that point on the wall.
void aim(float left, float up) {
  pan.write(90 + degrees(atan2(left, WALL)));
  tilt.write(90 + degrees(atan2(up - HEIGHT, sqrt(WALL * WALL + left * left))));
}

void setup() {
  Serial.begin(115200);
  pan.attach(3);
  tilt.attach(5);
  // A 200 mm square: each side in 20 small steps so the dot moves in a straight line.
  float corners[5][2] = {{-100, 100}, {100, 100}, {100, 300}, {-100, 300}, {-100, 100}};
  aim(corners[0][0], corners[0][1]);
  delay(600);
  for (int c = 0; c < 4; c++) {
    for (int i = 1; i <= 20; i++) {
      float k = i / 20.0;
      aim(corners[c][0] + (corners[c + 1][0] - corners[c][0]) * k,
          corners[c][1] + (corners[c + 1][1] - corners[c][1]) * k);
      delay(40);
    }
    Serial.print("side ");
    Serial.println(c + 1);
  }
}

void loop() {}
`;

export const SCARA_SKETCH = `// SCARA arm: move a part from the left tray to the right tray.
// Shoulder servo D3 and elbow D5 turn about vertical axes: 90 = arm straight out along x,
// higher angles turn counter-clockwise seen from above. The A4988 on D2 (STEP) and D4 (DIR)
// lowers the gripper on a T8 screw, 25 steps per mm; the gripper servo is on D6 and the
// wrist servo, which turns the gripper about the vertical, on D9.
// Links 120 mm and 100 mm; the jaws are 80 mm above the floor at the top of the screw.
#include <Servo.h>

const float L1 = 120, L2 = 100, JAW_TOP = 80;
const int Z_STEP = 2, Z_DIR = 4;
const int OPEN = 90, CLOSED = 130;
Servo shoulder, elbow, grip, twist;
long z = 0;

// Top view: x forward, y to the left (counter-clockwise is positive). Two-link IK with the
// elbow bent to the right (t2 < 0): t1 is the upper arm from +x, t2 the forearm from it.
void reach(float x, float y) {
  float c2 = (x * x + y * y - L1 * L1 - L2 * L2) / (2 * L1 * L2);
  float t2 = -acos(constrain(c2, -1, 1));
  float t1 = atan2(y, x) - atan2(L2 * sin(t2), L1 + L2 * cos(t2));
  shoulder.write(90 + degrees(t1));
  elbow.write(90 + degrees(t2));
  // The gripper turns with both links; the wrist undoes that so the jaws always close
  // the same way whatever the arm angles: across the world's x axis.
  twist.write(90 - degrees(t1 + t2));
  delay(1000);
}

// Put the middle of the jaws at height h mm above the floor.
void jawsAt(float h) {
  long target = lround((JAW_TOP - h) * 25);
  digitalWrite(Z_DIR, target > z ? HIGH : LOW);
  while (z != target) {
    digitalWrite(Z_STEP, HIGH);
    delayMicroseconds(2);
    digitalWrite(Z_STEP, LOW);
    z += target > z ? 1 : -1;
    delay(1);
  }
  delay(200);
}

void setup() {
  Serial.begin(115200);
  pinMode(Z_STEP, OUTPUT);
  pinMode(Z_DIR, OUTPUT);
  shoulder.attach(3);
  elbow.attach(5);
  grip.write(OPEN);
  grip.attach(6);
  twist.attach(9);
  // The trays are 20 mm high; the 20 mm part's middle is 30 mm above the floor.
  reach(160, 80);   // over the left tray (y 80 mm to the left)
  jawsAt(30);
  grip.write(CLOSED);
  delay(500);
  jawsAt(60);       // lift clear of the tray
  reach(160, -80);  // over the right tray
  jawsAt(32);
  grip.write(OPEN);
  delay(500);
  jawsAt(80);
  Serial.println("moved");
}

void loop() {}
`;

export const DELTA_SKETCH = `// Delta robot: move the effector around a 30 mm circle.
// Three MG996R arms on D3, D5, D6, 120 degrees apart (90 = arm level, higher = arm down).
// Base radius 70, effector radius 30, upper arm 80, lower rod 180, all in mm; the hinges are
// 340 mm above the floor.
#include <Servo.h>

const float BASE = 70, EFF = 30, UPPER = 80, LOWER = 180, HEIGHT = 340;
Servo arm[3];

// Inverse kinematics of one arm at angle phi around the vertical axis: the arm angle (down
// from level) that puts its elbow LOWER mm from the effector's joint.
float armAngle(float phi, float x, float y, float z) {
  float u = x * cos(phi) - z * sin(phi) + EFF - BASE;  // outward from the hinge
  float w = x * sin(phi) + z * cos(phi);               // along the hinge
  float h = HEIGHT - y;                                // down from the hinge
  float A = 2 * UPPER * u, B = 2 * UPPER * h;
  float C = UPPER * UPPER + u * u + h * h + w * w - LOWER * LOWER;
  float R = sqrt(A * A + B * B);
  return atan2(B, A) - acos(constrain(C / R, -1, 1));  // the elbow-out branch
}

void moveTo(float x, float y, float z) {
  for (int i = 0; i < 3; i++)
    arm[i].write(90 + degrees(armAngle(i * 2 * PI / 3, x, y, z)));
}

void setup() {
  Serial.begin(115200);
  arm[0].attach(3);
  arm[1].attach(5);
  arm[2].attach(6);
  moveTo(30, 170, 0);
  delay(1000);
  for (int a = 0; a <= 360; a += 10) {
    float r = radians(a);
    moveTo(30 * cos(r), 170, -30 * sin(r));
    delay(60);
  }
  Serial.println("circle done");
}

void loop() {}
`;

export const CONVEYOR_SKETCH = `// Sorting conveyor: red blocks are pushed off into the bin, blue blocks ride to the end.
// L298N channel A runs the belt motor (ENA D6, IN1 D8, IN2 D7); the TCS34725 looks down at
// the belt on I2C; the pusher servo on D5 parks at 90 and pushes at 180.
// At half speed the belt runs at about 0.22 m/s: the sensor sees a block's front edge, and
// its middle reaches the pusher 150 mm further on after about 0.6 s.
// ENA is on D6, not D9: Servo.h uses Timer1, which stops analogWrite on D9 and D10.
#include <Wire.h>
#include <Adafruit_TCS34725.h>
#include <Servo.h>

const int ENA = 6, IN1 = 8, IN2 = 7;
const int BELT_SPEED = 128;           // half of 12 V: about 0.22 m/s
const unsigned long TRAVEL_MS = 560;  // front edge at the sensor to middle at the pusher
// 2.4 ms integration so the sensor reads every few ms; 60x gain makes up for the short time.
Adafruit_TCS34725 tcs(TCS34725_INTEGRATIONTIME_2_4MS, TCS34725_GAIN_60X);
Servo pusher;
unsigned long redSeenAt = 0;
bool waiting = false, onBlock = false;

void setup() {
  Serial.begin(115200);
  pinMode(ENA, OUTPUT);
  pinMode(IN1, OUTPUT);
  pinMode(IN2, OUTPUT);
  pusher.write(90);  // park position, set before attach so the first pulse is already right
  pusher.attach(5);
  if (!tcs.begin()) Serial.println("no sensor");
  delay(500);  // let the pusher settle before the belt starts
  digitalWrite(IN1, HIGH);
  digitalWrite(IN2, LOW);
  analogWrite(ENA, BELT_SPEED);
}

void loop() {
  uint16_t r, g, b, c;
  tcs.getRawData(&r, &g, &b, &c);
  // The sensor's LED lights what is under it: a block 5 mm away reflects far more light than
  // the dark belt 30 mm away (light falls with the square of the distance).
  bool block = c > 50;
  if (block && !onBlock) {
    if (r > 2 * b && r > 2 * g) {
      Serial.println("red");
      redSeenAt = millis();
      waiting = true;
    } else Serial.println("blue");
  }
  onBlock = block;
  if (waiting && millis() - redSeenAt >= TRAVEL_MS) {
    pusher.write(180);  // sweep the red block off the belt
    delay(400);
    pusher.write(90);
    waiting = false;
  }
}
`;

export const TURRET_SKETCH = `// Ball turret: spin up the flywheels, aim and fire at the target 2 m away.
// Pan servo D3, tilt servo D5 (90 = level, higher aims up), feed servo D6;
// the flywheels run from the L298N's channel A (ENA D11, IN1 D8, IN2 D7; not D9, whose
// PWM Servo.h takes over).
// The flywheels at 35% leave a ball at about 4 m/s; at 10 degrees up from 0.13 m it lands
// about 2 m away once air drag is counted (in a vacuum it would go 2.3 m).
#include <Servo.h>

const int ENA = 11, IN1 = 8, IN2 = 7;
Servo pan, tilt, feed;

void fire() {
  feed.write(150);  // push one ball between the wheels
  delay(300);
  feed.write(30);
  delay(500);
}

void setup() {
  Serial.begin(115200);
  pinMode(ENA, OUTPUT);
  pinMode(IN1, OUTPUT);
  pinMode(IN2, OUTPUT);
  pan.attach(3);
  tilt.attach(5);
  feed.attach(6);
  feed.write(30);
  pan.write(90);
  tilt.write(90 + 10);
  digitalWrite(IN1, HIGH);
  digitalWrite(IN2, LOW);
  analogWrite(ENA, 90);   // flywheels at 35%
  delay(1500);            // spin up: about 4 time constants of 0.4 s
  for (int i = 0; i < 3; i++) {
    fire();
    Serial.print("fired ");
    Serial.println(i + 1);
  }
  analogWrite(ENA, 0);
}

void loop() {}
`;

export const CHESS_SKETCH = `// Chess robot: play the move e2-e4 with the 5-servo arm on a fixed board, no camera.
// Only the four middle files (c-f) and the first four ranks are in reach, so the board is a
// 4 x 4 corner of squares of 25 mm: c1's centre is at x 100 mm, z -37.5 mm; files run toward
// +z and ranks toward +x (away from the arm). The program knows where
// every piece starts: "scripted recognition", the board state lives in the sketch.
// Servos: base D3, shoulder D5, elbow D6, wrist D9, gripper D10 (Servo.h, 90 = rest pose).
// Lengths in mm: shoulder 70 above the floor, upper arm 120, forearm 120, the wrist link 30
// and the gripper 40 from the wrist to the middle of the jaws.
#include <Servo.h>

const float SHOULDER_Y = 70, UPPER = 120, FORE = 120, WRIST = 30, REACH = 40;
const int OPEN = 90, CLOSED = 130;
Servo base, shoulder, elbow, wrist, grip;

// Where the jaws are now (mm, robot frame: x forward, y up, z to the right).
float cx = FORE, cy = SHOULDER_Y + UPPER - WRIST - REACH, cz = 0;

// Inverse kinematics: servo angles that put the jaws at (x, y, z), gripper pointing down.
bool solve(float x, float y, float z, float out[4]) {
  float yaw = atan2(-z, x);                  // turn the base toward the point
  float r = sqrt(x * x + z * z);             // distance out from the base axis
  float h = y + WRIST + REACH - SHOULDER_Y;  // wrist joint height above the shoulder
  float c2 = (r * r + h * h - UPPER * UPPER - FORE * FORE) / (2 * UPPER * FORE);
  if (c2 < -1 || c2 > 1) return false;       // out of reach
  float t2 = -acos(c2);                      // elbow up
  float t1 = atan2(h, r) - atan2(FORE * sin(t2), UPPER + FORE * cos(t2));
  out[0] = 90 + degrees(yaw);
  out[1] = degrees(t1);
  out[2] = 180 + degrees(t2);
  out[3] = 90 - degrees(t1 + t2);            // keep the gripper vertical
  return true;
}

// Move the jaws in a straight line to (x, y, z), 5 mm at a time.
void moveTo(float x, float y, float z) {
  float d = sqrt(sq(x - cx) + sq(y - cy) + sq(z - cz));
  int n = max(1, (int)ceil(d / 5));
  for (int i = 1; i <= n; i++) {
    float a[4];
    float k = (float)i / n;
    if (!solve(cx + (x - cx) * k, cy + (y - cy) * k, cz + (z - cz) * k, a)) {
      Serial.println("out of reach");
      return;
    }
    base.write(a[0]);
    shoulder.write(a[1]);
    elbow.write(a[2]);
    wrist.write(a[3]);
    delay(40);
  }
  cx = x; cy = y; cz = z;
  delay(300);
}

void gripTo(int angle) {
  grip.write(angle);
  delay(500);
}

// Centre of a square like "e2" in the arm's frame, mm.
float fileZ(char file) { return -37.5 + (file - 'c') * 25; }
float rankX(char rank) { return 100 + (rank - '1') * 25; }

// Pick the piece on one square and put it on another: approach from above, grip, lift
// over the other pieces, carry, lower, release.
void playMove(const char *from, const char *to) {
  float fx = rankX(from[1]), fz = fileZ(from[0]);
  float tx = rankX(to[1]), tz = fileZ(to[0]);
  // Jaws' height: the middle of a 29 mm pawn, and clear of the other pieces.
  const float GRAB = 14.5, OVER = 75;
  moveTo(fx, OVER, fz);
  moveTo(fx, GRAB, fz);
  gripTo(CLOSED);
  moveTo(fx, OVER, fz);
  moveTo(tx, OVER, tz);
  moveTo(tx, GRAB + 1, tz);
  gripTo(OPEN);
  moveTo(tx, OVER, tz);
}

void setup() {
  Serial.begin(115200);
  base.attach(3);
  shoulder.attach(5);
  elbow.attach(6);
  wrist.attach(9);
  grip.attach(10);
  gripTo(OPEN);
  playMove("e2", "e4");
  Serial.println("e2-e4");
}

void loop() {}
`;
