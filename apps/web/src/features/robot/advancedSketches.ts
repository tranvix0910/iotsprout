/*
 * Sketches of the advanced robots (T15.27–T15.29): platooning (A13), the drone swarm (D13),
 * lidar mapping (A8) and the camera car (A9, A12). Several-robot sketches run unchanged on
 * every robot of the sandbox; each reads its robot number from EEPROM byte 0 (0 is the first
 * robot), which the simulator writes before the run, as you would once on real boards.
 */
import { DRIVE } from "./navigationSketches";

/** A13 platoon options, so lesson variants can break one thing at a time. */
export interface PlatoonOptions {
  /** Gap to hold to the car in front, cm (sonar reading). */
  gapCm?: number;
  /** Duty per cm of gap error. */
  kp?: number;
  /** Use the leader's duty from MQTT as feedforward. */
  feedforward?: boolean;
  /** Which car's topic a follower listens to: "ahead" (id − 1) or "own" (a bug). */
  listen?: "ahead" | "own";
}

export function platoonSketch(o: PlatoonOptions = {}): string {
  const gap = o.gapCm ?? 20;
  const kp = o.kp ?? 4;
  const ff = o.feedforward ?? true;
  const topicId = o.listen === "own" ? "id" : "id - 1";
  return `// Platoon: one sketch on every car. Car 0 leads; car n follows car n - 1.
// The leader publishes the duty it drives at on "platoon/<id>/duty" every 50 ms. A follower
// drives at the duty of the car ahead (feedforward: it knows what the car ahead is doing
// before the gap changes) plus a correction from its own front sonar (feedback: it fixes
// whatever the feedforward got wrong). Each car repeats the duty it drives at for the next.
#include <EEPROM.h>
#include <IoTSproutMQTT.h>
${DRIVE}

const int TRIG = 11, ECHO = 12;
const int GAP_CM = ${gap};      // gap to hold to the car in front, by its sonar
const float KP = ${kp};        // duty per cm of gap error
IoTSproutMQTT mqtt;
int id;                      // this car's place: 0 leads
int aheadDuty = 0;           // the car in front's duty, from MQTT
char myTopic[24], aheadTopic[24];

long sonarCm() {
  digitalWrite(TRIG, LOW);
  delayMicroseconds(2);
  digitalWrite(TRIG, HIGH);
  delayMicroseconds(10);
  digitalWrite(TRIG, LOW);
  long us = pulseIn(ECHO, HIGH, 25000);
  return us == 0 ? 400 : us / 58;
}

void onMessage(const char* topic, const uint8_t* payload, unsigned int length) {
  char buf[8];
  unsigned int n = min(length, sizeof buf - 1);
  memcpy(buf, payload, n);
  buf[n] = 0;
  if (strcmp(topic, aheadTopic) == 0) aheadDuty = atoi(buf);
}

// The leader's plan: speed up, cruise, slow down, stop (duty over time).
int leaderDuty(unsigned long ms) {
  if (ms < 1000) return 0;
  if (ms < 6000) return 170;
  if (ms < 9000) return 110;
  return 0;
}

void setup() {
  Serial.begin(115200);
  driverPins();
  pinMode(TRIG, OUTPUT);
  pinMode(ECHO, INPUT);
  id = EEPROM.read(0);
  if (id == 255) id = 0;  // a fresh EEPROM reads 0xFF: lead
  sprintf(myTopic, "platoon/%d/duty", id);
  sprintf(aheadTopic, "platoon/%d/duty", ${topicId});
  mqtt.begin();
  while (!mqtt.connected()) delay(10);
  mqtt.onMessage(onMessage);
  if (id > 0) mqtt.subscribe(aheadTopic);
  Serial.print("car ");
  Serial.println(id);
}

void loop() {
  mqtt.loop();
  int duty;
  if (id == 0) {
    duty = leaderDuty(millis());
  } else {
    long error = sonarCm() - GAP_CM;  // positive: too far back
    duty = ${ff ? "aheadDuty + " : ""}KP * error;
    // Never drive into the car ahead: a gap under half the target stops at once.
    if (error < -GAP_CM / 2) duty = 0;
    duty = constrain(duty, -120, 220);
  }
  drive(duty, duty);
  static unsigned long sent = 0;
  if (millis() - sent >= 50) {
    sent = millis();
    char buf[8];
    itoa(duty, buf, 10);
    mqtt.publish(myTopic, buf);
  }
  delay(10);
}
`;
}

/** A8 options, so lesson variants can break one thing at a time. */
export interface LidarOptions {
  /** Plan with A* on the map (default); false drives straight at the goal. */
  plan?: boolean;
  /** Grow obstacles by the robot's radius before planning (default true). */
  inflate?: boolean;
  /** The heuristic's weight: 1 is A*, 0 is Dijkstra (same path, slower). */
  heuristic?: number;
  /** Heading correction from the scan (simple SLAM); false trusts the encoders alone. */
  slam?: boolean;
}

/** The map: 10 cm cells over a 4.4 × 3.4 m area centred on the room. */
export const LIDAR_GRID = { cell: 0.1, cols: 44, rows: 34, ox: -2.2, oz: -1.7 } as const;

export function lidarSketch(o: LidarOptions = {}): string {
  const g = LIDAR_GRID;
  const plan = o.plan ?? true;
  return `// Lidar mapping and path planning (A8) on the Mega: an RPLIDAR A1 on Serial1 (TX to D19,
// RX from D18), wheel encoders on D2/D6 and D3/D7, the L298N as in every 2WD car.
//   1. Scan: decode the lidar's 5-byte samples (angle, distance).
//   2. Map: each beam marks the cells it passes through as free and the cell it hits as
//      occupied, in an occupancy grid of log-odds (one signed byte per cell).
//   3. Plan: A* finds the shortest path over free cells from the robot to the goal.
//   4. Drive: follow the path's waypoints with odometry, and correct the heading by matching
//      each new scan against the walls already on the map (a simple SLAM).
const int ENA = 9, IN1 = 8, IN2 = 13, IN3 = 5, IN4 = 4, ENB = 10;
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

// ---------- Encoders: 20 slots, 40 counts a turn on a 65 mm wheel ----------
const int ENC_LA = 2, ENC_LB = 6, ENC_RA = 3, ENC_RB = 7;
volatile long ticksL = 0, ticksR = 0;
void countLeft() { ticksL += digitalRead(ENC_LA) == digitalRead(ENC_LB) ? -1 : 1; }
void countRight() { ticksR += digitalRead(ENC_RA) == digitalRead(ENC_RB) ? -1 : 1; }
const float M_PER_TICK = 3.14159 * 0.065 / 40;
const float TRACK = 0.15;  // wheel track, m: the wheels sit 75 mm either side of the centre

// ---------- Pose (x east, z south, m; theta counter-clockwise from +x, rad) ----------
float px = ${LIDAR_START[0]}, pz = ${LIDAR_START[1]}, theta = 0;
long lastL = 0, lastR = 0;
void odometry() {
  noInterrupts();
  long l = ticksL, r = ticksR;
  interrupts();
  float dl = (l - lastL) * M_PER_TICK, dr = (r - lastR) * M_PER_TICK;
  lastL = l;
  lastR = r;
  float d = (dl + dr) / 2, dth = (dr - dl) / TRACK;
  // Counter-clockwise seen from above turns +x toward -z.
  px += d * cos(theta + dth / 2);
  pz -= d * sin(theta + dth / 2);
  theta += dth;
}

// ---------- The occupancy grid ----------
const int COLS = ${g.cols}, ROWS = ${g.rows};
const float CELL = ${g.cell}, OX = ${g.ox}, OZ = ${g.oz};
int8_t grid[ROWS][COLS];   // log-odds: > 0 occupied, < 0 free, 0 unknown
const int8_t HIT = 12, MISS = -3, LIMIT = 100;
inline int col(float x) { return (int)floor((x - OX) / CELL); }
inline int row(float z) { return (int)floor((z - OZ) / CELL); }
inline bool inside(int c, int r) { return c >= 0 && c < COLS && r >= 0 && r < ROWS; }
void bump(int c, int r, int8_t by) {
  if (!inside(c, r)) return;
  int v = grid[r][c] + by;
  grid[r][c] = constrain(v, -LIMIT, LIMIT);
}

// One beam from the robot: free cells along it (Bresenham's line), occupied at the end.
void beam(float bearing, float range) {
  bool hit = range > 0.15 && range < 3.5;
  float len = hit ? range : 3.5;
  // RPLIDAR angles run clockwise seen from above, so a bearing turns the heading clockwise.
  float a = theta - bearing;
  int c0 = col(px), r0 = row(pz);
  int c1 = col(px + len * cos(a)), r1 = row(pz - len * sin(a));
  int dc = abs(c1 - c0), dr = -abs(r1 - r0), sc = c0 < c1 ? 1 : -1, sr = r0 < r1 ? 1 : -1;
  int err = dc + dr;
  while (!(c0 == c1 && r0 == r1)) {
    bump(c0, r0, MISS);
    int e2 = 2 * err;
    if (e2 >= dr) { err += dr; c0 += sc; }
    if (e2 <= dc) { err += dc; r0 += sr; }
  }
  if (hit) bump(c1, r1, HIT);
}

// ---------- RPLIDAR A1: start a scan, decode 5-byte samples ----------
byte sample[5];
int got = 0;
bool started = false;
// One revolution's beams, every 3 degrees: kept for scan matching before they go on the map.
uint16_t ranges[120];  // mm
int turns = 0;

void lidarStart() {
  Serial1.begin(115200);
  delay(10);
  Serial1.write(0xA5);
  Serial1.write(0x20);  // SCAN
}

// Returns true at the end of each full revolution.
bool lidarRead() {
  bool done = false;
  while (Serial1.available()) {
    byte b = Serial1.read();
    if (!started) {
      // The 7-byte response descriptor: A5 5A 05 00 00 40 81.
      static byte d[7];
      static int n = 0;
      d[n < 7 ? n : 6] = b;
      n++;
      if (n == 7 && d[0] == 0xA5 && d[1] == 0x5A) started = true;
      continue;
    }
    sample[got++] = b;
    if (got < 5) continue;
    got = 0;
    bool s = sample[0] & 1, ns = (sample[0] >> 1) & 1;
    if (s == ns || !(sample[1] & 1)) {
      // Out of step (a byte was lost): slide the window one byte and try again.
      for (int i = 0; i < 4; i++) sample[i] = sample[i + 1];
      got = 4;
      continue;
    }
    float angle = ((sample[1] >> 1) | (sample[2] << 7)) / 64.0;
    float dist = (sample[3] | (sample[4] << 8)) / 4000.0;  // m
    if (s) done = true;  // the start flag: a new revolution begins
    int k = ((int)(angle / 3)) % 120;
    ranges[k] = dist * 1000;
  }
  return done;
}

// ---------- Simple SLAM: correct the pose by matching the scan to the map ----------
// Odometry drifts (wheels slip when the car spins on the spot), and a pose error smears every
// wall it maps. So before a scan goes on the map, try small shifts of the pose and keep the
// one whose beam endpoints land on the most occupied cells: first the heading, then x and z.
// This is scan-to-map matching, the core of SLAM, done by brute force on a small search.
int matchScore(float th, float x, float z) {
  int score = 0;
  // Beam k is at bearing 3k degrees clockwise, so its world angle is th - 3k degrees. Turn a
  // unit vector by -6 degrees per beam (every other beam) instead of calling cos and sin.
  float c = cos(th), s = sin(th);
  const float C6 = 0.994522, S6 = -0.104528;
  for (int k = 0; k < 120; k += 2) {
    float r = ranges[k] / 1000.0;
    if (r > 0.15 && r < 3.5) {
      int cc = col(x + r * c), rr = row(z - r * s);
      if (inside(cc, rr) && grid[rr][cc] > 20) score++;
    }
    float c2 = c * C6 - s * S6;
    s = c * S6 + s * C6;
    c = c2;
  }
  return score;
}

// Searches a small window round the odometry pose, heading first (its error moves far walls
// the most), then position. A shift must beat the unshifted pose by a clear margin, so equal
// scores (a long corridor fits anywhere along it) leave the odometry alone.
void correctPose() {
  int base = matchScore(theta, px, pz);
  int best = base;
  float bt = theta;
  for (int i = -4; i <= 4; i++) {
    if (!i) continue;
    int sc = matchScore(theta + i * 0.02, px, pz);
    if (sc > best || (sc == best && abs(i) < abs(round((bt - theta) / 0.02)))) {
      best = sc;
      bt = theta + i * 0.02;
    }
  }
  if (best >= base + 3 && best * 4 >= base * 5) theta = bt;
  base = matchScore(theta, px, pz);
  best = base;
  float bx = px, bz = pz;
  for (int i = -2; i <= 2; i++)
    for (int j = -2; j <= 2; j++) {
      if (!i && !j) continue;
      int sc = matchScore(theta, px + i * 0.03, pz + j * 0.03);
      if (sc > best) {
        best = sc;
        bx = px + i * 0.03;
        bz = pz + j * 0.03;
      }
    }
  if (best >= base + 3 && best * 4 >= base * 5) {
    px = bx;
    pz = bz;
  }
}

void mapScan() {
  for (int k = 0; k < 120; k++) beam(radians(k * 3), ranges[k] / 1000.0);
}

// ---------- A* on the grid ----------
const float GOAL_X = ${LIDAR_GOAL[0]}, GOAL_Z = ${LIDAR_GOAL[1]};
// Each cell is "blocked" when it, or a cell within the robot's radius, is occupied: plan for
// the robot's centre so its body clears the walls.
bool blocked(int c, int r) {
  if (!inside(c, r)) return true;
  const int R = ${o.inflate === false ? 0 : 2};
  for (int dr = -R; dr <= R; dr++)
    for (int dc = -R; dc <= R; dc++)
      if (inside(c + dc, r + dr) && grid[r + dr][c + dc] > 20) return true;
  return false;
}

uint16_t cost[ROWS][COLS];   // g: cost from the start, in tenths of a cell
// One byte per cell: bit 7 set when the cell is closed (done), bits 0-3 the direction we came
// from (0-7), 15 for none. Packing both keeps the planner inside the Mega's 8 KB of RAM.
uint8_t node[ROWS][COLS];
const uint8_t NONE = 15, CLOSED = 0x80;
inline int8_t fromOf(int c, int r) { uint8_t k = node[r][c] & 15; return k == NONE ? -1 : k; }
const int8_t DC[8] = {1, 1, 0, -1, -1, -1, 0, 1}, DR[8] = {0, 1, 1, 1, 0, -1, -1, -1};
const uint8_t STEP[8] = {10, 14, 10, 14, 10, 14, 10, 14};  // straight 1, diagonal 1.4
const int MAX_OPEN = 220;
uint16_t openList[MAX_OPEN];
int nOpen = 0;
int8_t pathC[64], pathR[64];
int pathLen = 0, pathAt = 0;

uint16_t h(int c, int r, int gc, int gr) {
  // Octile distance: the exact cost on an empty 8-connected grid, so A* stays optimal.
  int dx = abs(c - gc), dy = abs(r - gr);
  return ${o.heuristic ?? 1} * (10 * max(dx, dy) + 4 * min(dx, dy));
}

bool astar() {
  int sc = col(px), sr = row(pz), gc = col(GOAL_X), gr = row(GOAL_Z);
  for (int r = 0; r < ROWS; r++)
    for (int c = 0; c < COLS; c++) {
      cost[r][c] = 65535;
      node[r][c] = NONE;
    }
  cost[sr][sc] = 0;
  // The open list: cells reached but not yet expanded, as row * COLS + col. Picking the lowest
  // f = g + h is a scan of the list (a heap would be faster, but this is short and clear).
  nOpen = 0;
  openList[nOpen++] = sr * COLS + sc;
  while (true) {
    if (nOpen == 0) return false;  // no way through
    int bi = 0;
    uint32_t bf = 0xFFFFFFFF;
    for (int i = 0; i < nOpen; i++) {
      int c = openList[i] % COLS, r = openList[i] / COLS;
      uint32_t f = (uint32_t)cost[r][c] + h(c, r, gc, gr);
      if (f < bf) { bf = f; bi = i; }
    }
    int bc = openList[bi] % COLS, br = openList[bi] / COLS;
    openList[bi] = openList[--nOpen];
    if (node[br][bc] & CLOSED) continue;
    if (bc == gc && br == gr) break;
    node[br][bc] |= CLOSED;
    for (int k = 0; k < 8; k++) {
      int nc = bc + DC[k], nr = br + DR[k];
      if (blocked(nc, nr) && !(nc == gc && nr == gr)) continue;
      // No corner cutting: a diagonal step needs both side cells free.
      if (k % 2 && (blocked(bc + DC[k], br) || blocked(bc, br + DR[k]))) continue;
      uint16_t g = cost[br][bc] + STEP[k];
      if (g < cost[nr][nc]) {
        cost[nr][nc] = g;
        node[nr][nc] = (node[nr][nc] & CLOSED) | k;
        if (nOpen < MAX_OPEN) openList[nOpen++] = nr * COLS + nc;
      }
    }
  }
  // Walk back from the goal, keeping the cells where the direction changes (the waypoints),
  // then reverse them so the path runs from the robot to the goal.
  pathLen = 0;
  int c = gc, r = gr, last = -2;
  while (fromOf(c, r) >= 0 && pathLen < 64) {
    int k = fromOf(c, r);
    if (k != last) {
      pathC[pathLen] = c;
      pathR[pathLen] = r;
      pathLen++;
      last = k;
    }
    c -= DC[k];
    r -= DR[k];
  }
  for (int i = 0; i < pathLen / 2; i++) {
    int j = pathLen - 1 - i, tc = pathC[i], tr = pathR[i];
    pathC[i] = pathC[j];
    pathR[i] = pathR[j];
    pathC[j] = tc;
    pathR[j] = tr;
  }
  pathAt = 0;
  return pathLen > 0;
}

// ---------- Main loop ----------
unsigned long lastPlan = 0;
bool arrived = false;
bool spinning = false;  // turning on the spot this loop

void setup() {
  Serial.begin(115200);
  int outs[] = {ENA, IN1, IN2, IN3, IN4, ENB};
  for (int p : outs) pinMode(p, OUTPUT);
  int ins[] = {ENC_LA, ENC_LB, ENC_RA, ENC_RB};
  for (int p : ins) pinMode(p, INPUT);
  attachInterrupt(digitalPinToInterrupt(ENC_LA), countLeft, CHANGE);
  attachInterrupt(digitalPinToInterrupt(ENC_RA), countRight, CHANGE);
  lidarStart();
  Serial.println("mapping");
}

void loop() {
  odometry();
  if (lidarRead()) {
    turns++;
    // A scan taken while spinning on the spot is smeared (the head turns 5.5 times a second,
    // the car up to twice): leave it off the map.
    if (!spinning) {
      ${o.slam === false ? "" : "if (turns > 10) correctPose();\n      "}mapScan();
    }
    // Replan on the fresh map every second. Stop first: the motors would keep their last
    // command while the Mega plans.
    if (turns > 3 && millis() - lastPlan > 1000 && !arrived) {
      drive(0, 0);
      lastPlan = millis();
      ${
        plan
          ? `bool ok = astar();
      // Waypoints the robot is already at are behind it: skip them.
      while (ok && pathAt < pathLen - 1 &&
             sqrt(sq(OX + (pathC[pathAt] + 0.5) * CELL - px) + sq(OZ + (pathR[pathAt] + 0.5) * CELL - pz)) < 0.2)
        pathAt++;
      Serial.print("path ");
      Serial.println(ok ? pathLen : -1);`
          : `pathC[0] = col(GOAL_X);
      pathR[0] = row(GOAL_Z);
      pathLen = 1;
      pathAt = 0;`
      }
    }
  }
  static unsigned long dbg = 0;
  if (millis() - dbg > 1000) {
    dbg = millis();
    Serial.print("pose ");
    Serial.print(px, 2);
    Serial.print(" ");
    Serial.print(pz, 2);
    Serial.print(" ");
    Serial.print(degrees(theta), 0);
    Serial.print(" wp ");
    Serial.print(pathAt);
    Serial.print(" ");
    Serial.print(OX + (pathC[pathAt] + 0.5) * CELL, 2);
    Serial.print(" ");
    Serial.println(OZ + (pathR[pathAt] + 0.5) * CELL, 2);
  }
  if (turns <= 3 || pathLen == 0 || arrived) {
    spinning = false;
    drive(0, 0);  // look around before moving: the first revolutions build the map
    return;
  }
  // Follow the waypoints: turn toward the next one, drive when roughly facing it.
  float tx = OX + (pathC[pathAt] + 0.5) * CELL, tz = OZ + (pathR[pathAt] + 0.5) * CELL;
  float dx = tx - px, dz = tz - pz;
  float dist = sqrt(dx * dx + dz * dz);
  if (dist < 0.08) {
    if (pathAt < pathLen - 1) pathAt++;
    else if (sqrt(sq(GOAL_X - px) + sq(GOAL_Z - pz)) < 0.12) {
      arrived = true;
      drive(0, 0);
      Serial.println("goal");
    }
    return;
  }
  while (theta > PI) theta -= 2 * PI;
  while (theta < -PI) theta += 2 * PI;
  float err = atan2(-dz, dx) - theta;
  while (err > PI) err -= 2 * PI;
  while (err < -PI) err += 2 * PI;
  // Far off the heading: turn on the spot, gently. Roughly facing it: drive and steer.
  spinning = abs(err) > 0.4;
  if (spinning) {
    int t = err > 0 ? 100 : -100;
    drive(-t, t);
  } else {
    int turn = err * 200;
    drive(140 - turn, 140 + turn);
  }
}
`;
}

const LIDAR_START = [-1.5, 1.0];
const LIDAR_GOAL = [1.5, -1.0];

/** A9 options, so lesson variants can break one thing at a time. */
export interface LaneOptions {
  /** Duty per pixel of lane-centre error. */
  kp?: number;
  /** Steer toward the lane centre (default) or away from it (a sign mistake). */
  sign?: 1 | -1;
  /** Remember each row's half lane width, so one line is enough in a curve (default true). */
  memory?: boolean;
  /** A12 teacher: also publish each steering command on "drive/turn" for recording. */
  teach?: boolean;
  /**
   * A12: obey steering commands on "drive/cmd" (a model or a hand on the page) once the first
   * arrives, echoing each on "drive/turn"; stop if they stop.
   */
  follow?: boolean;
}

/**
 * A9: lane keeping from the camera on an Uno. The simulator's camera publishes each 32 × 24
 * picture on "camera/cam1" in chunks of three rows; the sketch looks at the rows near the
 * bottom (the floor just ahead), finds the two white lane lines in each and steers toward the
 * middle between them.
 */
export function laneSketch(o: LaneOptions = {}): string {
  const kp = o.kp ?? 7;
  const sign = o.sign ?? 1;
  const memory = o.memory ?? true;
  const teach = o.teach ?? false;
  const follow = o.follow ?? false;
  return `// Lane keeping with a camera (A9). The camera on the mast sees the floor ahead as a 32 × 24
// greyscale picture, 10 a second. An Uno cannot take a picture itself (2 KB of RAM, no camera
// bus), so the simulator sends each picture over MQTT on "camera/cam1": 8 messages of 3 rows,
// each one byte for the first row's number, one for the frame number, then 3 × 32 pixels.
// The sketch keeps no picture: it reads the rows it needs as they arrive.
#include <IoTSproutMQTT.h>
${DRIVE}

const int COLS = 32;
const int FIRST = 15, LAST = 22;  // the rows that look at the floor 15–30 cm ahead
const int WHITE = 128;            // brighter than this is a lane line (asphalt is about 60)
const int BASE = 120;             // cruise duty
const float KP = ${kp};          // duty per pixel of error

IoTSproutMQTT mqtt;
float centre[24];   // lane centre column in each row, -1 if not seen this frame
float halfW[24];    // half the lane width in pixels, per row, learned on the straights
int seenFrame = -1;${
    follow
      ? `
bool following = false;      // a "drive/cmd" arrived: obey it instead of the lane keeper
unsigned long lastCmd = 0;
const unsigned long LOST_MS = 500;  // no command for this long: stop`
      : ""
  }

// One row: the line left of the middle is the bright pixels' right edge there, the right line
// the bright pixels' left edge right of the middle. Both found: the centre is halfway, and
// the half width is remembered. One found: the centre is that line ± the remembered half width.
void row(int r, const uint8_t* px) {
  int left = -1, right = -1;
  for (int c = 0; c < COLS / 2; c++) if (px[c] > WHITE) left = c;
  for (int c = COLS - 1; c >= COLS / 2; c--) if (px[c] > WHITE) right = c;
  centre[r] = -1;
  if (left >= 0 && right >= 0) {
    centre[r] = (left + right) / 2.0;
    halfW[r] = (right - left) / 2.0;
  }${
    memory
      ? ` else if (left >= 0 && halfW[r] > 0) {
    centre[r] = left + halfW[r];
  } else if (right >= 0 && halfW[r] > 0) {
    centre[r] = right - halfW[r];
  }`
      : ""
  }
}

// After the last row of the band: steer by the mean error over the rows that saw the lane.
void steer() {
  float sum = 0;
  int n = 0;
  for (int r = FIRST; r <= LAST; r++)
    if (centre[r] >= 0) {
      sum += centre[r] - (COLS - 1) / 2.0;
      n++;
    }
  if (n == 0) return;  // lost the lane: keep the last command${
    follow ? "\n  if (following) return;  // a model or a hand is steering now" : ""
  }
  float error = sum / n;  // pixels; negative: the lane's centre is to the left
  int turn = ${sign === 1 ? "" : "-"}KP * error;
  drive(BASE + turn, BASE - turn);${
    teach
      ? `
  // A12: share the steering, so a program outside the car can learn it from the pictures.
  char buf[8];
  itoa(turn, buf, 10);
  mqtt.publish("drive/turn", buf);`
      : ""
  }
  static int frames = 0;
  if (++frames % 10 == 0) {
    Serial.print("error ");
    Serial.println(error, 1);
  }
}

${
  follow
    ? `// A12: a steering command from outside the car. The first one hands the wheel over.
void command(const uint8_t* payload, unsigned int length) {
  char buf[8];
  unsigned int n = min(length, sizeof buf - 1);
  memcpy(buf, payload, n);
  buf[n] = 0;
  int turn = constrain(atoi(buf), -120, 120);
  drive(BASE + turn, BASE - turn);
  if (!following) Serial.println("following drive/cmd");
  following = true;
  lastCmd = millis();
  itoa(turn, buf, 10);
  mqtt.publish("drive/turn", buf);  // what the car steers, for recording
}

`
    : ""
}void onMessage(const char* topic, const uint8_t* payload, unsigned int length) {${
    follow ? `\n  if (strcmp(topic, "drive/cmd") == 0) return command(payload, length);` : ""
  }
  if (length < 2 + COLS) return;
  int first = payload[0];
  int rows = (length - 2) / COLS;
  for (int i = 0; i < rows; i++) {
    int r = first + i;
    if (r >= FIRST && r <= LAST) row(r, payload + 2 + i * COLS);
    if (r == LAST) steer();
  }
}

void setup() {
  Serial.begin(115200);
  driverPins();
  mqtt.begin();
  while (!mqtt.connected()) delay(10);
  mqtt.onMessage(onMessage);
  mqtt.subscribe("camera/cam1");${follow ? '\n  mqtt.subscribe("drive/cmd");' : ""}
  Serial.println("lane keeping");
  drive(BASE, BASE);  // straight ahead until the first picture
}

void loop() {
  mqtt.loop();  // often: a picture is 8 messages every 100 ms${
    follow
      ? `
  // A model or a hand that stops talking must not leave the car driving blind.
  if (following && millis() - lastCmd > LOST_MS) drive(0, 0);`
      : ""
  }
}
`;
}

/** A13 intersection options, so lesson variants can break one thing at a time. */
export interface IntersectionOptions {
  /** Car 1 waits at its stop line for car 0's "clear" (default); false drives straight through. */
  giveWay?: boolean;
}

/**
 * A13: two cars meet at a crossroads, one sketch on both. Car 0 has priority: it tells the
 * other car over MQTT when it enters the box and when it has left it. Car 1 drives to its stop
 * line, waits for "clear" and then crosses. No car can see the other round the corner, so the
 * message is what keeps them apart.
 */
export function intersectionSketch(o: IntersectionOptions = {}): string {
  const giveWay = o.giveWay ?? true;
  return `// Crossroads (A13): two cars, one sketch. Car 0 comes from the west and has priority; car 1
// comes from the south and gives way. They cannot see each other round the corner, so car 0
// tells car 1 over MQTT: "busy" when it is about to enter the yellow box, "clear" when it has
// left it. Car 1 stops at its line until it hears "clear".
// Both cars drive at a known speed, so distance is speed × time (no encoders on these cars).
#include <EEPROM.h>
#include <IoTSproutMQTT.h>
${DRIVE}

const int DUTY = 150;
const float SPEED = 0.38;      // m/s at DUTY on this car (measured: 1 m in 2.6 s)
const float TO_LINE = 0.70;    // m from the start to the stop line, 50 cm before the middle
const float PAST_BOX = 1.75;   // m from the start until the whole car is past the box
const float TO_GOAL = 2.45;    // m from the start to the goal past the crossing
IoTSproutMQTT mqtt;
int id;
bool clear = false;            // car 1: car 0 has left the box
enum State { DRIVE_IN, WAIT, CROSS, DONE } state = DRIVE_IN;
unsigned long moved = 0;       // ms spent driving so far
unsigned long last = 0;

void onMessage(const char* topic, const uint8_t* payload, unsigned int length) {
  if (strcmp(topic, "cross/0") == 0) clear = length == 5 && memcmp(payload, "clear", 5) == 0;
}

// Distance driven, from the time spent driving at DUTY.
float travelled() { return SPEED * moved / 1000.0; }

void setup() {
  Serial.begin(115200);
  driverPins();
  id = EEPROM.read(0);
  if (id == 255) id = 0;
  mqtt.begin();
  while (!mqtt.connected()) delay(10);
  mqtt.onMessage(onMessage);
  if (id == 1) mqtt.subscribe("cross/0");
  else mqtt.publish("cross/0", "busy");
  Serial.print("car ");
  Serial.println(id);
  last = millis();
}

void loop() {
  mqtt.loop();
  unsigned long now = millis();
  bool driving = state == DRIVE_IN || state == CROSS;
  if (driving) moved += now - last;
  last = now;
  float d = travelled();
  if (id == 0) {
    // Priority car: straight through, then tell the other car the box is clear.
    static bool told = false;
    if (!told && d > PAST_BOX) {
      mqtt.publish("cross/0", "clear");
      told = true;
      Serial.println("clear");
    }
    if (d > TO_GOAL) state = DONE;
  } else {
    if (state == DRIVE_IN && d > TO_LINE) {
      state = ${giveWay ? "WAIT" : "CROSS"};
      Serial.println("${giveWay ? "waiting" : "no stop"}");
    }
    if (state == WAIT && clear) {
      state = CROSS;
      Serial.println("crossing");
    }
    if (state == CROSS && d > TO_GOAL) state = DONE;
  }
  if (state == DONE) {
    drive(0, 0);
    static bool said = false;
    if (!said) Serial.println("arrived");
    said = true;
  } else {
    drive(driving ? DUTY : 0, driving ? DUTY : 0);
  }
  delay(10);
}
`;
}

/**
 * A12: the car end of behaviour cloning. It drives as the lane keeper (the teacher) and shares
 * its steering on "drive/turn" while the page records it with the camera frames. Once commands
 * arrive on "drive/cmd" (from the model trained in the page, apps/web/src/features/robot/
 * cloning.ts, run from the Behaviour cloning panel) it obeys them and echoes them on "drive/turn".
 */
export const cloneSketch = (): string => laneSketch({ teach: true, follow: true });
