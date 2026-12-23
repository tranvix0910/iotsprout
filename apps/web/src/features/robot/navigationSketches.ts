/*
 * Sketches of the navigation starter projects (A4–A7, W8). Each uses only the Arduino core and
 * Wire, so it compiles on the Uno with the libraries in services/compiler/libraries.txt.
 *
 * Shared wiring: L298N ENA 9, IN1 8, IN2 7, IN3 5, IN4 4, ENB 3 (left wheels on A, right on B).
 */

/** The motor and sonar helpers every 2WD sketch here starts with. */
export const DRIVE = `const int ENA = 9, IN1 = 8, IN2 = 7, IN3 = 5, IN4 = 4, ENB = 3;

// Speeds -255..255 for each side; a negative speed turns that side backward.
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

void driverPins() {
  int outs[] = {ENA, IN1, IN2, IN3, IN4, ENB};
  for (int p : outs) pinMode(p, OUTPUT);
}`;

const SONAR = `// HC-SR04 distance in cm, or 500 when no echo comes back within maxUs (25 ms is 4.3 m).
long sonarCm(int trig, int echo, long maxUs = 25000) {
  digitalWrite(trig, LOW);
  delayMicroseconds(2);
  digitalWrite(trig, HIGH);
  delayMicroseconds(10);
  digitalWrite(trig, LOW);
  long us = pulseIn(echo, HIGH, maxUs);
  return us == 0 ? 500 : us / 58;
}`;

/** Quadrature encoders on D2/D6 (left) and D10/D13 (right), counted by pin-change polling. */
export const ENCODERS = `// Wheel encoders: channel A of the left wheel on D2 (an interrupt pin), B on D6; the right
// wheel's A on D10, B on D13. Each counts 2 edges per slot on A: 20 slots give 40 counts a turn.
const int ENC_LA = 2, ENC_LB = 6, ENC_RA = 10, ENC_RB = 13;
volatile long ticksL = 0, ticksR = 0;

void countLeft() {
  // A changed: A equal to B means the wheel turns backward.
  ticksL += digitalRead(ENC_LA) == digitalRead(ENC_LB) ? -1 : 1;
}

// The right encoder's A is on D10, which has no external interrupt on the Uno: the pin-change
// interrupt of port B (PCINT2) watches it instead.
ISR(PCINT0_vect) {
  static byte last = 0;
  byte a = digitalRead(ENC_RA);
  if (a != last) {
    last = a;
    ticksR += a == digitalRead(ENC_RB) ? -1 : 1;
  }
}

void encoderPins() {
  int ins[] = {ENC_LA, ENC_LB, ENC_RA, ENC_RB};
  for (int p : ins) pinMode(p, INPUT);
  attachInterrupt(digitalPinToInterrupt(ENC_LA), countLeft, CHANGE);
  PCICR |= 1 << PCIE0;     // pin-change interrupts on port B (D8-D13)
  PCMSK0 |= 1 << PCINT2;   // D10
}

void readTicks(long &l, long &r) {
  noInterrupts();
  l = ticksL;
  r = ticksR;
  interrupts();
}`;

/*
 * A4: the Micromouse. Flood fill on the cells it has seen, one cell at a time: sense the walls
 * of the current cell with the three sonars, refill distances to the goal, then turn to the open
 * neighbour with the lowest distance and drive one cell (18 cm) on the encoders, steering to
 * stay centred between the side walls.
 */
export const MICROMOUSE_SKETCH = `// Micromouse: explore the maze with flood fill and reach the goal square in the middle.
${DRIVE}

${SONAR}

${ENCODERS}

const int TRIG_F = 11, ECHO_F = 12, TRIG_L = A0, ECHO_L = A1, TRIG_R = A2, ECHO_R = A3;

// The maze: N x N cells of 18 cm. The goal is the 2 x 2 cells in the middle.
const byte N = 16;
const float CELL_CM = 18.0;
// Wheel: 43 mm diameter, 40 encoder counts per turn: 13.51 cm per turn, 0.338 cm per count.
const float CM_PER_TICK = 3.14159 * 4.3 / 40;
const long CELL_TICKS = (long)(CELL_CM / CM_PER_TICK + 0.5);

// walls[x][y]: bit 0 north, bit 1 east, bit 2 south, bit 3 west. Cell x grows to the east (the
// mouse's start direction) and y to the south (its right): turning right goes north, east,
// south, west, so heading + 1 is always the mouse's right.
byte walls[N][N];
byte dist[N][N];
const char DX[4] = {0, 1, 0, -1};
const char DY[4] = {-1, 0, 1, 0};
byte x = 0, y = 0;
byte heading = 1;  // 0 north, 1 east, 2 south, 3 west: the mouse starts facing east (+x)

bool inside(int a, int b) { return a >= 0 && b >= 0 && a < N && b < N; }

void setWall(byte cx, byte cy, byte d) {
  walls[cx][cy] |= 1 << d;
  int nx = cx + DX[d], ny = cy + DY[d];
  if (inside(nx, ny)) walls[nx][ny] |= 1 << ((d + 2) % 4);
}

bool isGoal(byte a, byte b) {
  return (a == N / 2 - 1 || a == N / 2) && (b == N / 2 - 1 || b == N / 2);
}

// Flood fill: every cell gets its number of moves to the goal through the walls seen so far.
// A queue of cells (x * N + y) in a ring buffer: N * N fits a byte index for N = 16.
byte queue[N * N];
void flood() {
  memset(dist, 255, sizeof dist);
  byte head = 0, tail = 0;
  for (byte a = 0; a < N; a++)
    for (byte b = 0; b < N; b++)
      if (isGoal(a, b)) {
        dist[a][b] = 0;
        queue[tail++] = a * N + b;
      }
  int count = tail;
  while (count > 0) {
    byte c = queue[head++];
    count--;
    byte a = c / N, b = c % N;
    for (byte d = 0; d < 4; d++) {
      if (walls[a][b] & (1 << d)) continue;
      int na = a + DX[d], nb = b + DY[d];
      if (!inside(na, nb) || dist[na][nb] != 255) continue;
      dist[na][nb] = dist[a][b] + 1;
      queue[tail++] = na * N + nb;
      count++;
    }
  }
}

// Echoes from farther than 50 cm are not needed: waiting at most 3 ms keeps the loop fast.
const long NEAR_US = 3000;
long front() { return sonarCm(TRIG_F, ECHO_F, NEAR_US); }
long leftSide() { return sonarCm(TRIG_L, ECHO_L, NEAR_US); }
long rightSide() { return sonarCm(TRIG_R, ECHO_R, NEAR_US); }

// A wall is there when its sonar sees one closer than about half a cell. Centred in a cell the
// walls are 4 cm from the sonars; the next cell's far wall is 22 cm away.
void senseWalls() {
  long f = front();
  long l = leftSide();
  long r = rightSide();
  if (f < 12) setWall(x, y, heading);
  if (l < 10) setWall(x, y, (heading + 3) % 4);
  if (r < 10) setWall(x, y, (heading + 1) % 4);
}

// MPU6050 gyro on I2C (0x68): yaw rate about its Z axis (up), degrees per second. The mouse
// adds it up into its heading, so turns are measured, not guessed from the wheels: tyres
// scrub sideways in a spin, and the encoders then count more than the mouse turned.
#include <Wire.h>
const byte MPU = 0x68;
float yaw = 0;          // degrees, counter-clockwise positive (from the gyro)
float gyroBias = 0;     // degrees per second the gyro reads at rest
unsigned long lastYawUs = 0;

void imuBegin() {
  Wire.begin();
  Wire.beginTransmission(MPU);
  Wire.write(0x6B);
  Wire.write(0);  // wake up
  Wire.endTransmission();
  // A spinning mouse turns faster than the default +-250 deg/s: use +-1000 (32.8 counts each).
  Wire.beginTransmission(MPU);
  Wire.write(0x1B);  // GYRO_CONFIG
  Wire.write(0x10);
  Wire.endTransmission();
}

float gyroZ() {
  Wire.beginTransmission(MPU);
  Wire.write(0x47);  // GYRO_ZOUT_H
  Wire.endTransmission(false);
  Wire.requestFrom(MPU, (byte)2);
  int raw = Wire.read() << 8 | Wire.read();
  return raw / 32.8;
}

void calibrateGyro() {
  float sum = 0;
  for (int i = 0; i < 100; i++) {
    sum += gyroZ();
    delay(2);
  }
  gyroBias = sum / 100;
  lastYawUs = micros();
}

void updateYaw() {
  unsigned long now = micros();
  yaw += (gyroZ() - gyroBias) * (now - lastYawUs) / 1e6;
  lastYawUs = now;
}

// How far the mouse has driven forward in all, in encoder counts (the average of both wheels),
// and how far it should have. Each cell adds CELL_TICKS to the target, so a few counts lost
// braking in one cell are made up in the next instead of adding up.
long travelled() {
  long l, r;
  readTicks(l, r);
  return (l + r) / 2;
}
long spun = 0;     // counts the wheels moved in spins, which are not forward travel
long target = 0;

// The heading the mouse should have: 90 degrees per quarter turn, counter-clockwise positive.
float targetYaw = 0;

void brake() {
  // The L298N shorts each motor with both inputs low and the enable high.
  digitalWrite(IN1, LOW);
  digitalWrite(IN2, LOW);
  digitalWrite(IN3, LOW);
  digitalWrite(IN4, LOW);
  analogWrite(ENA, 255);
  analogWrite(ENB, 255);
  unsigned long t = millis();
  while (millis() - t < 120) updateYaw();
  drive(0, 0);
}

// Spins in place by a number of quarter turns (positive: right, clockwise from above), until
// the gyro says the mouse faces the new direction.
void turn(int quarters) {
  long before = travelled();
  targetYaw -= 90 * quarters;
  while (true) {
    updateYaw();
    float e = targetYaw - yaw;  // positive: still has to turn left
    if (abs(e) < 2) break;
    int speed = constrain(abs(e) * 3, 45, 90);
    if (e > 0) drive(-speed, speed);
    else drive(speed, -speed);
  }
  brake();
  spun += travelled() - before;  // a spin moves the wheels opposite ways: not forward travel
  heading = (heading + 4 + quarters) % 4;
}

// Drives one cell forward, holding the gyro heading. With a wall right beside it, the mouse
// also steers to keep 4 cm from it, which corrects drift the gyro cannot see. A wall ahead
// stops it 4 cm short, centred in the cell, whatever the encoders say.
void forwardOneCell() {
  target += CELL_TICKS;
  while (true) {
    long togo = target - (travelled() - spun);
    long f = front();
    if (f >= 2 && f <= 4) break;
    // The counts say the cell is done. With a wall ahead (under 12 cm), creep on until it is
    // 4 cm away, so the mouse stops centred even when the wheels slipped a little; a stop a few
    // cm short would put it off-centre after the next turn and its wheel would rub a side wall.
    if (togo <= 0 && (f >= 12 || togo < -15)) break;
    updateYaw();
    // Heading error: positive means the mouse points right of where it should, so turn left.
    float steer = (targetYaw - yaw) * 4;
    // A wall right beside the mouse reads 2-7 cm. Longer readings are a wall's end seen at an
    // angle through the sonar's cone, or a gap: steering on them would swerve the mouse.
    long a = leftSide(), b = rightSide();
    bool wallL = a >= 2 && a <= 7, wallR = b >= 2 && b <= 7;
    if (wallL && wallR) steer += (a - b) * 3;
    else if (wallL) steer += (a - 4) * 3;
    else if (wallR) steer += (4 - b) * 3;
    steer = constrain(steer, -30, 30);
    int speed = togo < 10 ? 70 : 110;  // slow down for the end of the cell (and while creeping)
    drive(speed - steer, speed + steer);
  }
  brake();
  // Against a wall the cell's end is known exactly: start counting the next cell from here.
  long f = front();
  if (f <= 6) target = travelled() - spun;
  x += DX[heading];
  y += DY[heading];
}

void setup() {
  Serial.begin(115200);
  driverPins();
  // 31 kHz PWM on ENA (D9, timer 1) and ENB (D3, timer 2) instead of 490 Hz: the small N20
  // motors run smoother and quieter, and the tyres grip better without the torque ripple.
  TCCR1B = (TCCR1B & 0xF8) | 1;
  TCCR2B = (TCCR2B & 0xF8) | 1;
  encoderPins();
  imuBegin();
  int trigs[] = {TRIG_F, TRIG_L, TRIG_R};
  for (int p : trigs) pinMode(p, OUTPUT);
  pinMode(ECHO_F, INPUT);
  pinMode(ECHO_L, INPUT);
  pinMode(ECHO_R, INPUT);
  // The outer walls are known before the mouse moves.
  for (byte i = 0; i < N; i++) {
    setWall(i, 0, 0);
    setWall(i, N - 1, 2);
    setWall(0, i, 3);
    setWall(N - 1, i, 1);
  }
  delay(100);
  calibrateGyro();  // the mouse stands still for this, as after the start button
  Serial.println("exploring");
}

void loop() {
  if (isGoal(x, y)) {
    drive(0, 0);
    Serial.println("goal");
    while (true) {}
  }
  senseWalls();
  flood();
  // The open neighbour closest to the goal; ties keep the current heading (fewer turns).
  byte best = 255, bestDir = heading;
  for (byte k = 0; k < 4; k++) {
    byte d = (heading + k) % 4;
    if (walls[x][y] & (1 << d)) continue;
    byte v = dist[x + DX[d]][y + DY[d]];
    if (v < best) {
      best = v;
      bestDir = d;
    }
  }
  int q = (bestDir - heading + 4) % 4;
  if (q == 3) q = -1;  // a quarter turn left, not three right
  if (q != 0) turn(q);
  forwardOneCell();
  Serial.print("cell ");
  Serial.print(x);
  Serial.print(' ');
  Serial.println(y);
}
`;

/*
 * A5: odometry. Integrate the pose from the encoder counts (dead reckoning) and drive to a
 * target coordinate: turn toward it, drive, stop within 2 cm.
 */
export const ODOMETRY_SKETCH = `// Odometry: work out where the car is from its wheel encoders and drive to (100 cm, 50 cm left).
${DRIVE}

${ENCODERS}

// 65 mm wheels, 40 counts a turn: 0.5105 cm per count.
const float CM_PER_TICK = 3.14159 * 6.5 / 40;
// The wheels are 15 cm apart centre to centre, but the wide tyres scrub in a turn and the car
// turns as if they were about 17 cm apart. Calibrated: spin on the spot, compare the counts
// with the angle turned (the odometry lesson shows how).
const float TRACK_CM = 17.0;
// The target: 100 cm ahead and 50 cm to the left of where the car starts.
const float TARGET_X = 100, TARGET_Y = 50;

// The pose: x forward and y to the left of the start, in cm; theta counter-clockwise, radians.
float px = 0, py = 0, theta = 0;
long lastL = 0, lastR = 0;

// One odometry update: each wheel's distance since the last update moves and turns the car.
void updatePose() {
  long l, r;
  readTicks(l, r);
  float dl = (l - lastL) * CM_PER_TICK;
  float dr = (r - lastR) * CM_PER_TICK;
  lastL = l;
  lastR = r;
  float d = (dl + dr) / 2;
  float dTheta = (dr - dl) / TRACK_CM;
  // Move along the average heading of this short step.
  px += d * cos(theta + dTheta / 2);
  py += d * sin(theta + dTheta / 2);
  theta += dTheta;
}

void setup() {
  Serial.begin(115200);
  driverPins();
  encoderPins();
}

void loop() {
  updatePose();
  float dx = TARGET_X - px, dy = TARGET_Y - py;
  float distance = sqrt(dx * dx + dy * dy);
  // Heading error to the target, wrapped to -pi..pi.
  float error = atan2(dy, dx) - theta;
  while (error > PI) error -= 2 * PI;
  while (error < -PI) error += 2 * PI;
  if (distance < 2) {
    drive(0, 0);
    Serial.println("arrived");
    while (true) {}
  }
  int turn = constrain(error * 300, -120, 120);
  // Drive forward only once roughly facing the target, and slow down close to it.
  int speed = abs(error) > 0.3 ? 0 : constrain(distance * 6, 70, 170);
  drive(speed - turn, speed + turn);
  static unsigned long printed = 0;
  if (millis() - printed > 250) {
    printed = millis();
    Serial.print("x ");
    Serial.print(px, 1);
    Serial.print(" y ");
    Serial.print(py, 1);
    Serial.print(" theta ");
    Serial.println(theta * 180 / PI, 1);
  }
  delay(5);
}
`;

/*
 * A6: follow a moving target. Two sonars turned 15° out: hold 40 cm with a proportional speed
 * and steer toward the nearer echo.
 */
export const FOLLOWER_SKETCH = `// Follower: keep 40 cm behind the walker and turn toward it as it curves.
${DRIVE}

${SONAR}

const int TRIG_L = 11, ECHO_L = 12, TRIG_R = A0, ECHO_R = A1;
const int KEEP_CM = 40;

void setup() {
  Serial.begin(115200);
  driverPins();
  pinMode(TRIG_L, OUTPUT);
  pinMode(TRIG_R, OUTPUT);
  pinMode(ECHO_L, INPUT);
  pinMode(ECHO_R, INPUT);
}

void loop() {
  long l = sonarCm(TRIG_L, ECHO_L);
  delay(10);  // let the first ping's echo die before the second sonar fires
  long r = sonarCm(TRIG_R, ECHO_R);
  long nearest = min(l, r);
  int speed = 0, turn = 0;
  if (nearest < 150) {
    // Distance: drive faster the farther the target is beyond 40 cm, back up if it is closer.
    speed = constrain((nearest - KEEP_CM) * 8, -120, 200);
    // Direction: the sonar with the nearer echo is the side the target is on.
    turn = constrain((r - l) * 6, -90, 90);
  }
  drive(speed - turn, speed + turn);
  Serial.print(l);
  Serial.print(' ');
  Serial.println(r);
  delay(10);
}
`;

/** NMEA reading and the QMC5883L, shared by the GPS rover and the rocker-bogie. */
export const NAV = `// GPS on Serial (TX to pin 0, 9600 baud): latitude and longitude from each $GPRMC sentence.
float lat = 0, lon = 0;
bool fix = false;
char line[100];
byte len = 0;

void field(const char *s, int n, char *out, int size) {
  while (n > 0 && *s) {
    if (*s++ == ',') n--;
  }
  int i = 0;
  while (*s && *s != ',' && *s != '*' && i < size - 1) out[i++] = *s++;
  out[i] = 0;
}

float toDegrees(const char *value, const char *hemisphere) {
  float v = atof(value);
  int d = int(v / 100);
  float deg = d + (v - d * 100) / 60;
  return (hemisphere[0] == 'S' || hemisphere[0] == 'W') ? -deg : deg;
}

void handleSentence(const char *s) {
  if (strncmp(s, "$GPRMC", 6) != 0) return;
  char status[2], a[14], ns[2], b[14], ew[2];
  field(s, 2, status, sizeof status);
  field(s, 3, a, sizeof a);
  field(s, 4, ns, sizeof ns);
  field(s, 5, b, sizeof b);
  field(s, 6, ew, sizeof ew);
  fix = status[0] == 'A';
  if (!fix) return;
  lat = toDegrees(a, ns);
  lon = toDegrees(b, ew);
}

void readGps() {
  while (Serial.available()) {
    char c = Serial.read();
    if (c == '\\n') {
      line[len] = 0;
      handleSentence(line);
      len = 0;
    } else if (c != '\\r' && len < sizeof line - 1) {
      line[len++] = c;
    }
  }
}

// QMC5883L compass on I2C (0x0D): heading in degrees clockwise from magnetic north.
#include <Wire.h>
const byte QMC = 0x0D;

void compassBegin() {
  Wire.begin();
  Wire.beginTransmission(QMC);
  Wire.write(0x0B);
  Wire.write(0x01);  // SET/RESET period
  Wire.endTransmission();
  Wire.beginTransmission(QMC);
  Wire.write(0x09);
  Wire.write(0x1D);  // continuous, 200 Hz, 8 G, OSR 512
  Wire.endTransmission();
}

float compassHeading() {
  Wire.beginTransmission(QMC);
  Wire.write(0x00);
  Wire.endTransmission();
  Wire.requestFrom(QMC, (byte)6);
  int mx = Wire.read() | (Wire.read() << 8);
  int my = Wire.read() | (Wire.read() << 8);
  Wire.read();
  Wire.read();
  float h = atan2(my, mx) * 180.0 / PI;
  return h < 0 ? h + 360 : h;
}

// Bearing (degrees clockwise from north) and distance (m) from here to a point, on a flat-Earth
// approximation: fine over the few hundred metres a robot drives.
const float EARTH_M = 6371000.0;
float bearingTo(float tlat, float tlon, float &metres) {
  float north = (tlat - lat) * PI / 180 * EARTH_M;
  float east = (tlon - lon) * PI / 180 * EARTH_M * cos(lat * PI / 180);
  metres = sqrt(north * north + east * east);
  float b = atan2(east, north) * 180 / PI;
  return b < 0 ? b + 360 : b;
}

// The shortest turn from one heading to another, -180..180 degrees (positive: turn right).
float turnTo(float from, float to) {
  float e = to - from;
  while (e > 180) e -= 360;
  while (e < -180) e += 360;
  return e;
}`;

/** The three waypoints of the GPS park sandbox (packages/world PARK_WAYPOINTS), as lat/lon. */
export const PARK_GEO = { lat: 48.8556, lon: 2.2986 };
const R = 6371008.8;
const geo = (x: number, z: number) => ({
  lat: PARK_GEO.lat + (-z / R) * (180 / Math.PI),
  lon: PARK_GEO.lon + (x / (R * Math.cos((PARK_GEO.lat * Math.PI) / 180))) * (180 / Math.PI),
});

/** A7: visit three GPS waypoints, steering by the compass. */
export function gpsSketch(waypoints: [number, number][]): string {
  const pts = waypoints.map(([x, z]) => geo(x, z));
  return `// GPS rover: drive to three waypoints, steering by the compass.
${DRIVE}

${NAV}

const byte WAYPOINTS = ${pts.length};
const float WP_LAT[WAYPOINTS] = {${pts.map((p) => p.lat.toFixed(7)).join(", ")}};
const float WP_LON[WAYPOINTS] = {${pts.map((p) => p.lon.toFixed(7)).join(", ")}};
// A waypoint counts as reached within this many metres (the GPS error is about 2.5 m).
const float ARRIVE_M = 0.6;
byte next = 0;

void setup() {
  Serial.begin(9600);
  driverPins();
  compassBegin();
}

void loop() {
  readGps();
  if (!fix) return;  // wait for the first position
  if (next >= WAYPOINTS) {
    drive(0, 0);
    return;
  }
  float metres;
  float bearing = bearingTo(WP_LAT[next], WP_LON[next], metres);
  if (metres < ARRIVE_M) {
    next++;
    return;
  }
  float error = turnTo(compassHeading(), bearing);
  int turn = constrain(error * 4, -140, 140);
  int speed = abs(error) > 45 ? 0 : 200;
  drive(speed + turn, speed - turn);
  delay(20);
}
`;
}

export const GPS_SKETCH = gpsSketch([
  [3, -4],
  [-2, -6],
  [1, -1],
]);

/*
 * W8: the rocker-bogie crosses the rock field. All six wheels drive; the four corner servos
 * hold the wheels straight, and the compass holds the heading east by steering the corners
 * (front wheels one way, rear wheels the other, so the rover turns about its middle).
 */
export const ROVER_SKETCH = `// Rocker-bogie rover: drive east across the rock field, holding the heading with the compass.
#include <Servo.h>
#include <Wire.h>
${DRIVE}

const byte QMC = 0x0D;
Servo steerFL, steerFR, steerRL, steerRR;

void compassBegin() {
  Wire.begin();
  Wire.beginTransmission(QMC);
  Wire.write(0x0B);
  Wire.write(0x01);
  Wire.endTransmission();
  Wire.beginTransmission(QMC);
  Wire.write(0x09);
  Wire.write(0x1D);
  Wire.endTransmission();
}

float compassHeading() {
  Wire.beginTransmission(QMC);
  Wire.write(0x00);
  Wire.endTransmission();
  Wire.requestFrom(QMC, (byte)6);
  int mx = Wire.read() | (Wire.read() << 8);
  int my = Wire.read() | (Wire.read() << 8);
  Wire.read();
  Wire.read();
  float h = atan2(my, mx) * 180.0 / PI;
  return h < 0 ? h + 360 : h;
}

// Steers the four corners: positive turns right. Front wheels turn with the angle, rear wheels
// against it, so the rover turns about its middle wheels.
void steer(int angle) {
  angle = constrain(angle, -25, 25);
  steerFL.write(90 - angle);
  steerFR.write(90 - angle);
  steerRL.write(90 + angle);
  steerRR.write(90 + angle);
}

const float TARGET = 90;  // east

void setup() {
  driverPins();
  steerFL.attach(10);
  steerFR.attach(11);
  steerRL.attach(12);
  steerRR.attach(13);
  steer(0);
  compassBegin();
  delay(300);
}

// The finish line is 2 m east of the start: at about 0.35 m/s over the rocks the rover gets
// there in 6 s. It has no odometry, so it stops on time (a real rover would use its wheel
// counts or a camera).
const unsigned long MISSION_MS = 7500;

void loop() {
  if (millis() > MISSION_MS) {
    drive(0, 0);
    return;
  }
  float e = compassHeading() - TARGET;
  while (e > 180) e -= 360;
  while (e < -180) e += 360;
  steer(-e * 1.5);
  drive(200, 200);
  delay(20);
}
`;
