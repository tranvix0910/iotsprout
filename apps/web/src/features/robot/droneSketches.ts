/*
 * Arduino sketches of the drone starters and the drone courses (T15.21). One flight-controller
 * core, written out in full so learners can read every line: an MPU6050 driver (raw registers
 * over Wire), a complementary filter for roll and pitch, PID loops, a mixer and ESC outputs with
 * Servo.h. Each airframe sketch is that core plus its own mixer and mission.
 *
 * Conventions shared with packages/robot drones.ts and the world: the nose is +x, roll is
 * positive with the right side down, pitch positive with the nose up. The MPU6050 lies flat with
 * its X toward the nose and Y to the left (chip frame). Right side down is a turn about +X, so
 * roll rate is gyro X; nose up is a turn about the left axis the wrong way, so pitch rate is −Y.
 *
 * Timing: Servo.h sends each ESC a pulse every 20 ms, so the loops run at 250 Hz on the gyro but
 * the motors only see a new command at 50 Hz, as with any Servo.h flight controller. That is
 * slow for a racing quad and fine for a 450 frame.
 */

/** The MPU6050 driver, the filter and the PID type, shared by every drone sketch. */
export const FC_CORE = `#include <Wire.h>
#include <Servo.h>

// A PID controller's gains and its running integral. Declared first: the Arduino IDE puts the
// prototypes of every function near the top of the sketch, and pidStep() below needs the type.
struct Pid {
  float kp, ki, kd, iMax;
  float i;
};

// ---------- MPU6050 (I2C address 0x68): raw registers, no library ----------
const uint8_t MPU = 0x68;

void mpuWrite(uint8_t reg, uint8_t v) {
  Wire.beginTransmission(MPU);
  Wire.write(reg);
  Wire.write(v);
  Wire.endTransmission();
}

void mpuBegin() {
  mpuWrite(0x6B, 0);     // PWR_MGMT_1: wake up
  mpuWrite(0x1B, 0x08);  // GYRO_CONFIG: +-500 deg/s, 65.5 counts per deg/s
  mpuWrite(0x1C, 0x10);  // ACCEL_CONFIG: +-8 g, 4096 counts per g
}

float ax, ay, az;  // acceleration, g (chip axes)
float gx, gy, gz;  // rotation rate, deg/s (chip axes)

void mpuRead() {
  Wire.beginTransmission(MPU);
  Wire.write(0x3B);  // ACCEL_XOUT_H: 14 bytes of accel, temperature, gyro
  Wire.endTransmission(false);
  Wire.requestFrom(MPU, (uint8_t)14);
  int16_t v[7];
  for (int i = 0; i < 7; i++) {
    uint8_t hi = Wire.read();
    uint8_t lo = Wire.read();
    v[i] = (int16_t)((hi << 8) | lo);
  }
  ax = v[0] / 4096.0;
  ay = v[1] / 4096.0;
  az = v[2] / 4096.0;
  gx = v[4] / 65.5;
  gy = v[5] / 65.5;
  gz = v[6] / 65.5;
}

// Gyro offsets, measured while the drone sits still before arming.
float gx0 = 0, gy0 = 0, gz0 = 0;
float roll = 0, pitch = 0;          // degrees, right side down and nose up positive

void calibrateGyro() {
  // Wait until it is still: a gyro offset measured while the frame settles would be wrong for
  // the whole flight (flight controllers refuse to arm while you move the drone, for this).
  float last = 0;
  for (int quiet = 0; quiet < 50;) {
    mpuRead();
    quiet = fabs(gx - last) < 2 && fabs(gx) < 20 ? quiet + 1 : 0;
    last = gx;
    delay(4);
  }
  for (int i = 0; i < 200; i++) {
    mpuRead();
    gx0 += gx;
    gy0 += gy;
    gz0 += gz;
    delay(2);
  }
  gx0 /= 200;
  gy0 /= 200;
  gz0 /= 200;
  // Start the filter at the accelerometer's angle: sitting still, it is right. (A test rig
  // rests against its stop, a drone may stand on a slope.)
  roll = degrees(atan2(ay, az));
  pitch = degrees(atan2(ax, az));
}

// ---------- Attitude: complementary filter ----------
// The gyro is smooth but drifts; the accelerometer knows where "down" is but is noisy, and
// while the drone accelerates it points the wrong way (a multirotor's accelerometer feels
// mostly the thrust, straight down its own axis, whatever the tilt). So trust the gyro and pull
// only very slowly toward the accelerometer: 0.1% per 4 ms step is a time constant of 4 s, long
// enough to ride through a manoeuvre, short enough to cancel gyro drift.
float rollRate, pitchRate, yawRate; // degrees/s in the same sense

void updateAttitude(float dt) {
  mpuRead();
  rollRate = gx - gx0;      // chip X points to the nose; right side down turns about +X
  pitchRate = -(gy - gy0);  // chip Y points left; nose up turns about -Y
  yawRate = gz - gz0;       // chip Z is up; turning left is positive
  // Tilted right side down, gravity pulls the chip toward its left side (+Y).
  float accRoll = degrees(atan2(ay, az));
  float accPitch = degrees(atan2(ax, az));
  roll = 0.999 * (roll + rollRate * dt) + 0.001 * accRoll;
  pitch = 0.999 * (pitch + pitchRate * dt) + 0.001 * accPitch;
}

// ---------- PID ----------
// Error e, its rate of change de (taken from a sensor, not differenced, so it has no kick).
float pidStep(Pid &p, float e, float de, float dt) {
  p.i = constrain(p.i + e * dt, -p.iMax, p.iMax);
  return p.kp * e + p.ki * p.i + p.kd * de;
}
`;

/** The downward VL53L0X, read without blocking the loop. */
export const TOF = `#include <VL53L0X.h>
VL53L0X tof;
float tofMm = 100;

// A new range is ready every 33 ms. readRangeContinuousMillimeters() would wait for it and
// stall the attitude loop, so look at the "sample ready" bits first and read only then.
bool tofNew() {
  if ((tof.readReg(0x13) & 0x07) == 0) return false;  // RESULT_INTERRUPT_STATUS
  tofMm = tof.readReg16Bit(0x14 + 10);                // RESULT_RANGE_STATUS + 10: range in mm
  tof.writeReg(0x0B, 0x01);                           // SYSTEM_INTERRUPT_CLEAR
  return true;
}
`;

/** ESC outputs: n Servo objects on the given pins, armed at 1000 µs. */
const escs = (pins: number[]) => `
// ---------- ESCs: 1000 us = stop, 2000 us = full throttle ----------
const int ESC_PINS[${pins.length}] = {${pins.join(", ")}};
Servo esc[${pins.length}];

void escBegin() {
  for (int i = 0; i < ${pins.length}; i++) {
    esc[i].attach(ESC_PINS[i], 1000, 2000);
    esc[i].writeMicroseconds(1000);
  }
}

// Throttle 0..1 to each ESC.
void escWrite(int i, float t) {
  esc[i].writeMicroseconds(1000 + (int)(1000 * constrain(t, 0.0, 1.0)));
}
`;

/**
 * D1, the single-axis test rig: two ESCs (D9 left, D10 right), the bar's roll from the MPU6050,
 * a PID on the angle. `gains` lets the lesson variants change the tuning.
 */
export function gimbalSketch(gains = { kp: 0.012, ki: 0.004, kd: 0.002 }, base = 0.32): string {
  return `// Single-axis test rig: hold a bar level on two motors with a PID loop.
// The bar pivots in the middle; the left motor (ESC on D9) lifts the left end, the right motor
// (ESC on D10) the right end. More thrust on the right tips the bar left (roll negative).
${FC_CORE}${escs([9, 10])}
// Base throttle: about what each motor needs to hold its end up. The PID adds and subtracts.
const float BASE = ${base};
Pid level = {${gains.kp}, ${gains.ki}, ${gains.kd}, 20, 0};

unsigned long last;

void setup() {
  Serial.begin(115200);
  Wire.begin();
  Wire.setClock(400000);
  mpuBegin();
  escBegin();
  calibrateGyro();
  delay(1500);  // the ESCs arm after a second at minimum throttle
  Serial.println("armed");
  last = micros();
}

void loop() {
  unsigned long now = micros();
  float dt = (now - last) / 1e6;
  last = now;
  updateAttitude(dt);
  // Roll positive = right end down. u comes out negative then, so the left motor gets less
  // and the right motor more: the right end comes back up.
  float u = pidStep(level, 0 - roll, -rollRate, dt);
  escWrite(0, BASE + u);  // left
  escWrite(1, BASE - u);  // right
  static int n = 0;
  if (++n % 100 == 0) Serial.println(roll);
  delay(4);
}
`;
}

/** The quad X mixer: motor number, roll, pitch and yaw signs (see drones.ts quad450). */
const QUAD_MIX = `
// Quad X, seen from above with the nose up:   4 (CW)   1 (CCW)
//                                             3 (CCW)  2 (CW)
// Roll + (right side down) is corrected by more thrust on the right (1, 2): each row is
// {roll, pitch, yaw} for motors 1..4. Yaw + (nose left) speeds the CW props (2, 4), whose
// drag twists the frame counter-clockwise.
float MIX[4][3] = {
  {-1, +1, -1},  // 1 front right
  {-1, -1, +1},  // 2 rear right
  {+1, -1, -1},  // 3 rear left
  {+1, +1, +1},  // 4 front left
};
bool alive[4] = {true, true, true, true};  // a motor that is cut gets 0
float cmd[4];                              // the last command of each motor
`;

export interface QuadTuning {
  /** Angle loop (degrees of error to deg/s of rate wanted). */
  angleKp: number;
  /** Rate loop (deg/s of error to throttle). */
  rateKp: number;
  rateKd: number;
  /** Altitude loop: throttle per m, per m/s, per m·s. */
  altKp: number;
  altKd: number;
  altKi: number;
  /** Hover throttle guess (the integral finds the rest). */
  hover: number;
}

export const QUAD_TUNING: QuadTuning = {
  angleKp: 3,
  rateKp: 0.0012,
  rateKd: 0,
  altKp: 0.4,
  altKd: 0.3,
  altKi: 0.3,
  hover: 0.42,
};

/**
 * D3/D4/D12 quad sketches. The structure is the cascade every flight controller uses: an angle
 * loop gives a wanted rotation rate, a rate loop gives the motor differences. Height comes from
 * the downward VL53L0X (or a blind throttle ramp in the first lesson), position from GPS.
 */
export function quadSketch(o: {
  title: string;
  tuning?: Partial<QuadTuning>;
  /** "tof": altitude hold on the VL53L0X; "baro": on the BMP280 (the ToF only for landing). */
  altitude?: "tof" | "baro";
  /** Height targets over time: [seconds from takeoff, metres] steps. */
  plan?: [number, number][];
  /** GPS waypoints as metres east and south of the start, flown in order. */
  waypoints?: [number, number][];
  /** Open the parcel hook (servo on D3) when over the last waypoint. */
  drop?: boolean;
  /** Land once settled over the last waypoint. */
  land?: boolean;
  /** Another frame: ESC pins, the mixer block (defines MIX, alive, cmd) and code run before
   * the motors are written (the hexa's failure check). Default: the quad X. */
  frame?: { pins: number[]; mix: string; check?: string };
  /**
   * D13 swarm (T15.27): every drone runs this sketch, its number in EEPROM byte 0. `start` is
   * each drone's take-off place and `offsets` each drone's place in the formation relative to
   * drone 0, both [east, south] m in the field's frame. Drone 0 flies the waypoints (given in
   * the field's frame) and shares its position over MQTT; the others fly to drone 0 + offset.
   */
  swarm?: {
    start: [number, number][];
    offsets: [number, number][];
    shareMs?: number;
    /** Followers match the leader's velocity too (default); without it they lag. */
    feedforward?: boolean;
  };
}): string {
  const t = { ...QUAD_TUNING, ...o.tuning };
  const frame = o.frame ?? { pins: [9, 10, 11, 6], mix: QUAD_MIX };
  const n = frame.pins.length;
  const plan = o.plan ?? [[0, 1]];
  const baro = o.altitude === "baro";
  const gps = !!o.waypoints;
  const sw = o.swarm;
  const pair = (p: [number, number][]) => p.map(([x, z]) => `{${x}, ${z}}`).join(", ");
  return `// ${o.title}
${sw ? "#include <EEPROM.h>\n#include <IoTSproutMQTT.h>\n" : ""}${FC_CORE}${escs(frame.pins)}${frame.mix}
${
  baro
    ? `#include <Adafruit_BMP280.h>
Adafruit_BMP280 bmp;
float baseAlt;  // pressure altitude at takeoff, m
`
    : ""
}${TOF}${
    gps
      ? `
// ---------- GPS (NEO-6M on Serial, 9600 baud): read the $GPGGA sentence ----------
// On an AVR a double is a 4-byte float: about 7 digits, so 4851.50220 (ddmm.mmmmm) would lose
// its last digits, which are metres. Keep whole degrees apart, and the minutes as a long in
// units of 0.00001 minute (about 2 cm).
long lat0 = 0, lon0 = 0, lat = 0, lon = 0;  // 1e-5 minutes
float vx = 0, vzGps = 0;  // ground speed east and south, m/s (from $GPRMC)
bool fix = false, gpsNew = false;
float px = 0, pz = 0, pvx = 0, pvz = 0;  // fused position (m) and velocity (m/s)
char line[90];
int len = 0;

long nmeaMin(const char *s, char hemi) {
  const char *dot = strchr(s, '.');
  if (!dot) return 0;
  long whole = atol(s);  // dddmm
  long frac = 0;
  int digits = 0;
  for (const char *c = dot + 1; *c >= '0' && *c <= '9' && digits < 5; c++, digits++)
    frac = frac * 10 + (*c - '0');
  while (digits++ < 5) frac *= 10;
  long minutes = (whole / 100) * 60 + whole % 100;
  long v = minutes * 100000L + frac;
  return (hemi == 'S' || hemi == 'W') ? -v : v;
}

// Field k of a comma-separated sentence, copied into out.
void field(const char *s, int k, char *out) {
  while (k > 0 && *s) if (*s++ == ',') k--;
  int i = 0;
  while (*s && *s != ',' && *s != '*' && i < 15) out[i++] = *s++;
  out[i] = 0;
}

void readGps() {
  while (Serial.available()) {
    char c = Serial.read();
    if (c == '$') len = 0;
    if (len < 89) line[len++] = c;
    if (c != '\\n') continue;
    line[len] = 0;
    char a[16], h[16], b[16], g[16], q[16];
    if (strncmp(line, "$GPRMC", 6) == 0) {
      field(line, 7, a);  // speed over ground, knots
      field(line, 8, b);  // course over ground, degrees from north
      float v = atof(a) * 0.514444, c = radians(atof(b));
      vx = v * sin(c);
      vzGps = -v * cos(c);
      continue;
    }
    if (strncmp(line, "$GPGGA", 6) != 0) continue;
    field(line, 6, q);
    if (q[0] == '0' || q[0] == 0) continue;
    field(line, 2, a);
    field(line, 3, h);
    field(line, 4, b);
    field(line, 5, g);
    lat = nmeaMin(a, h[0]);
    lon = nmeaMin(b, g[0]);
    if (!fix) {
      lat0 = lat;
      lon0 = lon;
      fix = true;
      px = gpsX();
      pz = gpsZ();
    }
    gpsNew = true;
  }
}

// Metres east (x) and south (z) of the first fix. One minute of latitude is 1852 m (a nautical
// mile); a minute of longitude is that times cos(latitude).
float gpsX() { return (lon - lon0) * 0.01852 * cos(radians(lat0 / 6e6)); }
float gpsZ() { return -(lat - lat0) * 0.01852; }

// POS_KP: m/s of speed wanted per metre to go; POS_KD: degrees of lean per m/s of speed error;
// POS_KI: degrees of lean per m·s of position error, for steady wind.
const float POS_KP = 0.8, POS_KI = 1.0, POS_KD = 6.0;

// GPS says where we are only once a second. Between fixes, the tilt tells us how we are
// accelerating: leaning by an angle a pushes sideways with g·tan(a). Integrate that for
// velocity and position, and correct both at each fix (a complementary filter, like the
// attitude one). Euler on the 4 ms loop is plenty.
void updatePosition(float dt) {
  // The air slows it too, about 0.3 m/s² per m/s for this frame (rotor and body drag).
  float axW = -9.81 * tan(radians(pitch)) - 0.3 * pvx;  // nose down accelerates toward +x
  float azW = 9.81 * tan(radians(roll)) - 0.3 * pvz;    // right side down, toward +z
  pvx += axW * dt;
  pvz += azW * dt;
  px += pvx * dt;
  pz += pvz * dt;
  if (gpsNew) {
    gpsNew = false;
    // How far off the prediction was says how wrong the velocity was (the "innovation"): a
    // position error of e after 1 s means the velocity was about e/1 s off. Correct both.
    float exg = gpsX() - px, ezg = gpsZ() - pz;
    px += 0.7 * exg;
    pz += 0.7 * ezg;
    pvx += 0.4 * exg + 0.3 * (vx - pvx);
    pvz += 0.4 * ezg + 0.3 * (vzGps - pvz);
  }
}
const int NWP = ${o.waypoints!.length};
const float WP[NWP][2] = {${o.waypoints!.map(([x, z]) => `{${x}, ${z}}`).join(", ")}};
int wp = 0;
${
  sw
    ? `
// ---------- Swarm: who am I, where is the leader ----------
// GPS positions above are from this drone's own first fix. Adding its take-off place puts
// every drone in the same frame: the field's, with drone 0 taking off at (0, 0).
const int NDRONES = ${sw.start.length};
const float START[NDRONES][2] = {${pair(sw.start)}};
// Each drone's place in the formation, from drone 0 (east, south), m.
const float OFFSET[NDRONES][2] = {${pair(sw.offsets)}};
IoTSproutMQTT mqtt;
int id = 0;
float leadX = 0, leadZ = 0;    // drone 0's position, from its messages
float leadVx = 0, leadVz = 0;  // and its velocity, m/s
unsigned long leadAt = 0;      // when the last message came
bool leadKnown = false;

void onMessage(const char* topic, const uint8_t* payload, unsigned int length) {
  if (strcmp(topic, "swarm/0/pos") != 0) return;
  char buf[24];
  unsigned int n = min(length, sizeof buf - 1);
  memcpy(buf, payload, n);
  buf[n] = 0;
  char* comma = strchr(buf, ',');
  if (!comma) return;
  float x = atof(buf), z = atof(comma + 1);
  // The leader's velocity from two messages in a row, smoothed: a follower that only chases
  // where the leader was always lags behind; one that also matches its velocity keeps up.
  unsigned long now = millis();
  if (leadKnown && now > leadAt) {
    float dt = (now - leadAt) / 1000.0;
    leadVx = 0.7 * leadVx + 0.3 * (x - leadX) / dt;
    leadVz = 0.7 * leadVz + 0.3 * (z - leadZ) / dt;
  }
  leadX = x;
  leadZ = z;
  leadAt = now;
  leadKnown = true;
}

// Shares this drone's position (field frame) as "x,z" every ${sw.shareMs ?? 100} ms.
void share() {
  static unsigned long sent = 0;
  if (millis() - sent < ${sw.shareMs ?? 100}) return;
  sent = millis();
  char topic[16], msg[24], a[10], b[10];
  sprintf(topic, "swarm/%d/pos", id);
  dtostrf(px + START[id][0], 1, 2, a);
  dtostrf(pz + START[id][1], 1, 2, b);
  sprintf(msg, "%s,%s", a, b);
  mqtt.publish(topic, msg);
}
`
    : ""
}`
      : ""
  }${o.drop ? "\nServo hook;  // the parcel release servo on D3: 0 deg closed, 180 deg open\nbool dropped = false;\nfloat dropAt = 0;\n" : ""}
// ---------- Tuning ----------
const float ANGLE_KP = ${t.angleKp};  // deg/s of rotation wanted per degree of tilt error
Pid rollRateP = {${t.rateKp}, 0, ${t.rateKd}, 0, 0};
Pid pitchRateP = {${t.rateKp}, 0, ${t.rateKd}, 0, 0};
Pid altP = {${t.altKp}, ${t.altKi}, ${t.altKd}, 1, 0};
const float HOVER = ${t.hover};

// Height plan: from each time (s after takeoff), fly at that height (m).
const int NPLAN = ${plan.length};
const float PLAN[NPLAN][2] = {${plan.map(([s, h]) => `{${s}, ${h}}`).join(", ")}};

float height() {
${
  baro
    ? `  // Barometer: the change in pressure altitude since takeoff, plus the height of the sensor.
  return bmp.readAltitude(1013.25) - baseAlt + 0.115;`
    : `  // The downward laser measures from the sensor, 1.5 cm under the frame's centre plate. On a
  // tilted drone it reads the slant distance, so take the vertical part. Returns the height of
  // the centre plate, which is what "1 m" means here (it is 11.5 cm when the drone sits on its
  // skids).
  return tofMm / 1000.0 * cos(radians(roll)) * cos(radians(pitch)) + 0.015;`
}
}

unsigned long last, start;
float sp;              // height set point, m: moves toward the plan at 0.5 m/s
float h, lastH, vz;    // measured height and climb rate
bool landed = false;
bool landNow = false;  // set when something goes wrong: land whatever the plan says

void setup() {
  Serial.begin(${gps ? 9600 : 115200});
${
  sw
    ? `  id = EEPROM.read(0);
  if (id >= NDRONES) id = 0;  // a fresh EEPROM reads 0xFF: lead
  mqtt.begin();
  while (!mqtt.connected()) delay(10);
  mqtt.onMessage(onMessage);
  if (id > 0) mqtt.subscribe("swarm/0/pos");
`
    : ""
}  Wire.begin();
  Wire.setClock(400000);
  mpuBegin();
  tof.setTimeout(50);
  tof.init();
  tof.setMeasurementTimingBudget(20000);
  tof.startContinuous();
${
  baro
    ? `  bmp.begin(0x76);
  // The library starts with a 500 ms standby: one reading every half second, far too slow to
  // fly on. 16x pressure, 2x temperature and no standby gives a reading every 44 ms at full
  // 20-bit resolution (0.16 Pa, about 1.3 cm per count).
  bmp.setSampling(Adafruit_BMP280::MODE_NORMAL, Adafruit_BMP280::SAMPLING_X2,
                  Adafruit_BMP280::SAMPLING_X16, Adafruit_BMP280::FILTER_OFF,
                  Adafruit_BMP280::STANDBY_MS_1);
  // The ground reference: the average of 40 readings (one alone is off by up to 20 cm).
  baseAlt = 0;
  for (int i = 0; i < 40; i++) {
    delay(45);
    baseAlt += bmp.readAltitude(1013.25) / 40;
  }
`
    : ""
}${o.drop ? "  hook.attach(3);\n  hook.write(0);\n" : ""}  escBegin();
  calibrateGyro();
  delay(1500);  // ESCs arm after a second at 1000 us
  Serial.println("armed");
  delay(50);
  ${baro ? "h = lastH = height();" : "tofNew();\n  h = lastH = height();"}
  sp = h;
  start = last = micros();
}

void loop() {
  unsigned long now = micros();
  float dt = (now - last) / 1e6;
  last = now;
  float t = (now - start) / 1e6;
  updateAttitude(dt);
${gps ? "  readGps();\n" : ""}${sw ? "  mqtt.loop();\n" : ""}
${
  baro
    ? `  // Barometer: noisy (±15 cm sample to sample) and slow, so fuse it with the accelerometer,
  // which knows the vertical acceleration every loop: integrate it for climb rate and height,
  // and pull both gently toward each barometer reading (a complementary filter, again).
  // Every accelerometer is a little off (a bias of a few mg), and integrated twice that alone
  // would drift the height by metres, so the filter learns the bias too.
  static float aBias = 0;
  float aUp = (az * cos(radians(roll)) * cos(radians(pitch)) - 1) * 9.81 - aBias;  // m/s²
  vz += aUp * dt;
  h += vz * dt;
  static unsigned long lastSample = 0;
  if (now - lastSample > 44000) {
    lastSample = now;
    float e = height() - h;
    h += 0.1 * e;
    vz += 0.4 * e;
    aBias -= 0.1 * e;
  }
`
    : `  // Height and climb rate, each time the laser has a new sample (climb rate low-passed).
  static unsigned long lastSample = 0;
  if (tofNew()) {
    float hdt = (now - lastSample) / 1e6;
    h = height();
    if (lastSample) vz = 0.6 * vz + 0.4 * (h - lastH) / hdt;
    lastH = h;
    lastSample = now;
  }
`
}
  float target = PLAN[0][1];
  for (int i = 0; i < NPLAN; i++) if (t >= PLAN[i][0]) target = PLAN[i][1];
  if (landNow) target = 0;
  float step = constrain(target - sp, -0.5 * dt, 0.5 * dt);
  sp += step;

  // Asked to land and within 4 cm of resting on the skids: we are down, stop the motors.
  // (The laser decides this even when the barometer flies: near the ground it is exact.)
  ${baro ? "tofNew();\n  float ground = tofMm / 1000.0 + 0.015;\n  if (target == 0 && ground < 0.155) landed = true;" : "if (target == 0 && h < 0.155) landed = true;"}
  if (landed) {
    for (int i = 0; i < ${n}; i++) escWrite(i, 0);
    delay(4);
    return;
  }

  float thr = HOVER + pidStep(altP, sp - h, step / dt - vz, dt);

  // Where to lean: level, or toward the next waypoint.
  float wantRoll = 0, wantPitch = 0;
${
  gps
    ? `  if (fix) {
    updatePosition(dt);
${
  sw
    ? `    share();
    // Drone 0 flies the waypoints; the others fly to their place next to drone 0, and hold
    // their take-off spot until they have heard from it.
    float tx = WP[wp][0], tz = WP[wp][1];
    if (id > 0) {
      tx = leadKnown ? leadX + OFFSET[id][0] : START[id][0];
      tz = leadKnown ? leadZ + OFFSET[id][1] : START[id][1];
    }
    float ex = tx - (px + START[id][0]), ez = tz - (pz + START[id][1]);
    // Followers match the leader's velocity (feedforward) and may fly faster to catch up.
    float ffx = id > 0 ? ${sw.feedforward === false ? "0" : "leadVx"} : 0;
    float ffz = id > 0 ? ${sw.feedforward === false ? "0" : "leadVz"} : 0;
    const float VMAX = id > 0 ? 1.6 : 0.7;`
    : `    float ex = WP[wp][0] - px, ez = WP[wp][1] - pz;`
}
    // Within 40 cm: on to the next one (the last one is held).
    if (sqrt(ex * ex + ez * ez) < 0.4 && wp < NWP - 1) wp++;
${
  o.drop
    ? `    // Over the target (within 30 cm), slow (under 0.4 m/s), for half a second: open the hook.
    // Wind pushes a hovering drone around, so a drop on the first pass at speed would miss.
    static unsigned long steady = 0;
    bool over = wp == NWP - 1 && sqrt(ex * ex + ez * ez) < 0.3 && sqrt(pvx * pvx + pvz * pvz) < 0.4;
    if (!over) steady = now;
    else if (now - steady > 500000 && !dropped) {
      hook.write(180);
      dropped = true;
      dropAt = t;
      Serial.println("parcel dropped");
    }
    if (dropped && t - dropAt > 2) landNow = true;
`
    : ""
}${
        o.land
          ? `    // Settled over the last waypoint for 2 s: land.
    static unsigned long settled = 0;
    if (!(wp == NWP - 1 && sqrt(ex * ex + ez * ez) < 0.3)) settled = now;
    else if (now - settled > 2000000) landNow = true;
`
          : ""
      }    // A PD loop on position: lean toward the target, and against the speed so it does not
    // overshoot. Nose toward +x: to go +x pitch nose down; to go +z (right) roll right.
    // A steady wind needs a steady lean into it: the integral (POS_KI) learns it, slowly, and
    // only near the waypoint so the long legs between gates do not wind it up.
    static float ix = 0, iz = 0;
    if (sqrt(ex * ex + ez * ez) < 1) {
      ix = constrain(ix + ex * dt, -2, 2);
      iz = constrain(iz + ez * dt, -2, 2);
    }
${
  sw
    ? `    // Fly toward the waypoint at no more than VMAX: a speed set point from the distance, then
    // lean to reach that speed (the outer loop of every GPS flight mode).
    float wantVx = ffx + POS_KP * ex, wantVz = ffz + POS_KP * ez;
    float v = sqrt(wantVx * wantVx + wantVz * wantVz);
    if (v > VMAX) {  // keep the direction, cap the speed
      wantVx *= VMAX / v;
      wantVz *= VMAX / v;
    }`
    : `    // Fly toward the waypoint at no more than 1 m/s: a speed set point from the distance, then
    // lean to reach that speed (the outer loop of every GPS flight mode).
    float wantVx = POS_KP * ex, wantVz = POS_KP * ez;
    float v = sqrt(wantVx * wantVx + wantVz * wantVz);
    if (v > 1) {  // keep the direction, cap the speed
      wantVx /= v;
      wantVz /= v;
    }`
}
    wantPitch = -constrain(POS_KD * (wantVx - pvx) + POS_KI * ix, -6, 6);
    wantRoll = constrain(POS_KD * (wantVz - pvz) + POS_KI * iz, -6, 6);
  }
`
    : ""
}
  // Cascade: angle error -> wanted rate -> rate error -> motor difference.
  float r = pidStep(rollRateP, ANGLE_KP * (wantRoll - roll) - rollRate, 0, dt);
  float p = pidStep(pitchRateP, ANGLE_KP * (wantPitch - pitch) - pitchRate, 0, dt);
  float y = -0.004 * yawRate;  // just damp any spin
${frame.check ?? ""}  for (int i = 0; i < ${n}; i++) {
    cmd[i] = thr + MIX[i][0] * r + MIX[i][1] * p + MIX[i][2] * y;
    escWrite(i, alive[i] ? cmd[i] : 0);
  }
  delay(4);
}
`;
}

/**
 * D6, the hexacopter that loses a motor: hover at 1 m on the VL53L0X, watch for the frame
 * rolling or pitching toward one arm while that motor is already at full command (the sign of a
 * dead motor), then drop that motor and its opposite partner from the mixer and land on the
 * remaining four, which form a balanced quad. `detect: false` leaves the mixer as it is.
 */
export function hexaSketch(
  o: { detect?: boolean; landAt?: number; tuning?: Partial<QuadTuning> } = {},
): string {
  return quadSketch({
    tuning: { ...HEXA_TUNING, ...o.tuning },
    title: "Hexacopter: hover at 1 m, survive a motor failure and land",
    plan: [
      [0, 1],
      [o.landAt ?? 16, 0],
    ],
    frame: {
      pins: [3, 5, 6, 9, 10, 11],
      mix: HEXA_MIX,
      check: o.detect === false ? "" : HEXA_DETECT,
    },
  });
}

/** The hexa on 4S: more thrust per throttle step and longer arms than the 450 quad. */
export const HEXA_TUNING: Partial<QuadTuning> = { hover: 0.25, altKp: 0.25, altKd: 0.2 };

const HEXA_MIX = `
// Hexa, motors 1..6 clockwise from the front-right arm (30 deg), seen from above; odd motors
// spin CCW, even CW. Each row is {roll, pitch, yaw}: roll from the arm's sideways position,
// pitch from its forward position (cos and sin of the arm angle), yaw from its spin direction.
float MIX[6][3] = {
  {-0.5, +0.866, -1},  // 1 at 30 deg (front right)
  {-1.0, +0.0, +1},    // 2 at 90 deg (right)
  {-0.5, -0.866, -1},  // 3 at 150 deg (rear right)
  {+0.5, -0.866, +1},  // 4 at 210 deg (rear left)
  {+1.0, +0.0, -1},    // 5 at 270 deg (left)
  {+0.5, +0.866, +1},  // 6 at 330 deg (front left)
};
bool alive[6] = {true, true, true, true, true, true};
float cmd[6];
`;

const HEXA_DETECT = `  // A dead motor: the frame keeps tipping toward one arm although that motor is already asked
  // for more than the others. Score each motor by how much the tilt points at its arm.
  static unsigned long suspect = 0;
  static int dead = -1;
  if (dead < 0 && (abs(roll) > 6 || abs(pitch) > 6)) {
    int worst = 0;
    float best = -1e9;
    for (int i = 0; i < 6; i++) {
      // The tilt toward arm i: rolling right lowers the right arms (roll weight < 0).
      float s = -MIX[i][0] * roll - MIX[i][1] * pitch;
      if (s > best) {
        best = s;
        worst = i;
      }
    }
    if (!suspect) suspect = now;
    if (now - suspect > 100000) {
      dead = worst;
      // Stop it and the motor opposite (3 arms away): the four left are a balanced quad, and a
      // quad that gives up some yaw authority still holds roll and pitch.
      alive[dead] = false;
      alive[(dead + 3) % 6] = false;
      for (int i = 0; i < 6; i++) MIX[i][2] = 0;  // no yaw control on the four: let it turn
      Serial.print("motor ");
      Serial.print(dead + 1);
      Serial.println(" failed, landing on four");
      landNow = true;
    }
  } else suspect = 0;
`;

/** The QMC5883L compass on I2C (0x0D), read as a heading clockwise from magnetic north. */
const COMPASS = `
// ---------- QMC5883L compass (I2C 0x0D) ----------
const uint8_t QMC = 0x0D;

void compassBegin() {
  Wire.beginTransmission(QMC);
  Wire.write(0x0B);
  Wire.write(0x01);  // SET/RESET period, as the datasheet asks
  Wire.endTransmission();
  Wire.beginTransmission(QMC);
  Wire.write(0x09);
  Wire.write(0x1D);  // continuous mode, 200 Hz, 8 gauss, oversampling 512
  Wire.endTransmission();
}

// Degrees clockwise from north: 0 north, 90 east. Level only (a blimp hangs level).
float compassHeading() {
  Wire.beginTransmission(QMC);
  Wire.write(0x00);
  Wire.endTransmission();
  Wire.requestFrom(QMC, (uint8_t)6);
  int16_t mx = Wire.read() | (Wire.read() << 8);
  int16_t my = Wire.read() | (Wire.read() << 8);
  Wire.read();
  Wire.read();
  float h = degrees(atan2(my, mx));
  return h < 0 ? h + 360 : h;
}

// The shortest turn from one heading to another, -180..180 degrees (positive: turn right).
float turnTo(float from, float to) {
  float e = to - from;
  while (e > 180) e -= 360;
  while (e < -180) e += 360;
  return e;
}
`;

export interface BlimpTuning {
  /** Seconds per leg of the lap. */
  leg: number;
  /** Cruise throttle of both motors. */
  cruise: number;
  /** Heading loop: deg/s of turn wanted per degree of heading error. */
  headingKp: number;
  /** Turn-rate loop: throttle difference per deg/s of rate error. */
  rateKp: number;
  /** Sign of the steering: 1 is right (the right motor speeds up to turn left). */
  steer: number;
}

export const BLIMP_TUNING: BlimpTuning = {
  leg: 10,
  cruise: 0.45,
  headingKp: 2,
  rateKp: 0.03,
  steer: 1,
};

/**
 * D2, the blimp: hold 1.5 m on the downward laser by tilting the thrust tube, and fly a square
 * lap on the compass (east, north, west, south, then let it sink), steering by differential
 * thrust.
 */
export function blimpSketch(o: Partial<BlimpTuning> = {}): string {
  const t = { ...BLIMP_TUNING, ...o };
  return `// Indoor blimp: hold 1.5 m and fly a square lap of the hall on the compass.
// Two motors on a tube under the gondola (ESCs on D9 left, D10 right); an SG90 on D3 tilts the
// tube: 90 degrees points the thrust up, 0 degrees straight forward.
${FC_CORE}${escs([9, 10])}${TOF}${COMPASS}
Servo tilt;

// The lap: legs of LEG seconds on these compass headings, then land. A blimp turns wide, so the
// last leg (south) runs on for another LEG and a half: it brings the blimp back over the start.
const float LEG = ${t.leg};
const int NLEGS = 5;
const float LAP[NLEGS] = {90, 0, 270, 180, 180};  // east, north, west, south: a left-hand square
const float CRUISE = ${t.cruise};
const float HEADING_KP = ${t.headingKp};  // deg/s of turn per degree of heading error
const float RATE_KP = ${t.rateKp};        // throttle difference per deg/s of rate error
const float STEER = ${t.steer};           // +1: the right motor speeds up to turn left

unsigned long start, last;
float h = 0.27, vz = 0;  // envelope-centre height (m) and climb rate

void setup() {
  Serial.begin(115200);
  Wire.begin();
  Wire.setClock(400000);
  mpuBegin();
  compassBegin();
  tof.setTimeout(50);
  tof.init();
  tof.setMeasurementTimingBudget(20000);
  tof.startContinuous();
  tilt.attach(3);
  tilt.write(90);
  escBegin();
  calibrateGyro();
  delay(1500);  // the ESCs arm after a second at minimum throttle
  Serial.println("armed");
  start = last = micros();
}

void loop() {
  unsigned long now = micros();
  float dt = (now - last) / 1e6;
  last = now;
  float t = (now - start) / 1e6;
  updateAttitude(dt);

  // Height of the gondola from the laser (it hangs level, so no tilt correction is needed),
  // shown with the sensor's own height under the envelope's centre added (0.25 m): what the
  // world calls the blimp's height is its envelope centre.
  static unsigned long lastSample = 0;
  static float lastH = 0.27;
  // 8190 mm means "nothing in range" (under 3 cm, or over 2 m): keep the last height then.
  if (tofNew() && tofMm < 8000) {
    h = tofMm / 1000.0 + 0.25;
    if (lastSample) vz = 0.7 * vz + 0.3 * (h - lastH) / ((now - lastSample) / 1e6);
    lastH = h;
    lastSample = now;
  }

  int leg = t < 2 ? -1 : (int)((t - 2) / LEG);
  bool done = t > 2 + 5.4 * LEG;
  if (done) {
    // Lap over: motors off, tube up. A blimp trimmed a few grams heavy sinks gently down.
    escWrite(0, 0);
    escWrite(1, 0);
    tilt.write(90);
    static bool said = false;
    if (!said) Serial.println("lap done, landing");
    said = true;
    delay(4);
    return;
  }

  // Height: the tube's tilt decides how much of the thrust goes up. At cruise about 18 degrees
  // holds the trim (the envelope itself also lifts as it flies a little nose up); more climbs,
  // less sinks. The set point climbs at 0.2 m/s, and the D term damps the difference between
  // that and the real climb rate (damping the climb itself would fight the climb all the way
  // up, and the blimp, which coasts a long way once moving, would overshoot by half a metre).
  // The integral learns the exact trim, once close (it would wind up during the climb).
  static float iH = 0, sp = 0.27;
  float step = constrain(1.5 - sp, -0.2 * dt, 0.2 * dt);
  sp += step;
  float e = sp - h;
  if (fabs(e) < 0.15) iH = constrain(iH + e * dt, -3, 3);
  float up = constrain(18 + 25 * e + 60 * (step / dt - vz) + 3 * iH, 0, 90);
  tilt.write((int)up);

  // Heading: the compass gives the error, the gyro the turn rate (yawRate: left positive).
  float base = leg < 0 ? 0 : CRUISE;
  float want = LAP[constrain(leg, 0, NLEGS - 1)];
  float err = turnTo(compassHeading(), want);       // positive: turn right
  float wantRate = constrain(-HEADING_KP * err, -40, 40);  // deg/s, left positive
  float u = constrain(RATE_KP * (wantRate - yawRate), -0.3, 0.3);
  escWrite(0, base - STEER * u);  // left
  escWrite(1, base + STEER * u);  // right

  static int n = 0;
  if (++n % 250 == 0) {
    Serial.print("leg ");
    Serial.print(leg + 1);
    Serial.print(" heading ");
    Serial.println(compassHeading());
  }
  delay(4);
}
`;
}

export interface TriTuning {
  /** Tail tilt (degrees) per deg/s of yaw-rate error, and per deg·s (integral). */
  yawKp: number;
  yawKi: number;
  /** +1: the servo tilts the tail the right way; −1 is the servo mounted the other way round. */
  servoSign: number;
}

export const TRI_TUNING: TriTuning = { yawKp: 0.3, yawKi: 0.5, servoSign: 1 };

/**
 * D5, the tricopter: hover at 1 m on the laser, hold the nose north for 8 s, then turn 90°
 * left with the tail servo and hold that, then land. ESCs: front left D9, front right D10,
 * tail D11; tail servo on D3.
 */
export function triSketch(o: Partial<TriTuning> = {}): string {
  const t = { ...TRI_TUNING, ...o };
  return `// Tricopter: hover at 1 m, turn 90 degrees left with the tail servo, land.
// Front left motor on D9, front right D10, tail D11; the tail servo (MG90S) on D3 tilts the
// tail motor sideways: 90 degrees is upright.
${FC_CORE}${escs([9, 10, 11])}${TOF}
Servo tail;

// The tail motor is 200 mm behind the centre and the front pair 156 mm ahead, so the tail
// carries a little more (1.11 x) for the frame to balance; pitch moves weight between them.
const float TAIL_SHARE = 1.11;
const float ANGLE_KP = 3;
Pid rollRateP = {0.0012, 0, 0, 0, 0};
Pid pitchRateP = {0.0012, 0, 0, 0, 0};
Pid altP = {0.4, 0.3, 0.3, 1, 0};
// Yaw: heading error -> wanted turn rate -> tail tilt. The integral learns the tilt that
// cancels the three props' unbalanced twist (two spin one way, one the other).
Pid yawP = {${t.yawKp}, ${t.yawKi}, 0, 50, 0};
const float SERVO_SIGN = ${t.servoSign};
const float HOVER = 0.42;

unsigned long start, last;
float sp, h, lastH, vz;
float heading = 0;  // degrees turned left since take-off, from the gyro
bool landed = false;

void setup() {
  Serial.begin(115200);
  Wire.begin();
  Wire.setClock(400000);
  mpuBegin();
  tof.setTimeout(50);
  tof.init();
  tof.setMeasurementTimingBudget(20000);
  tof.startContinuous();
  tail.attach(3);
  tail.write(90);
  escBegin();
  calibrateGyro();
  delay(1500);
  Serial.println("armed");
  tofNew();
  h = lastH = sp = tofMm / 1000.0 + 0.015;
  start = last = micros();
}

void loop() {
  unsigned long now = micros();
  float dt = (now - last) / 1e6;
  last = now;
  float t = (now - start) / 1e6;
  updateAttitude(dt);
  // The gyro alone keeps the heading: it drifts a little, fine for a 20 s flight.
  heading += yawRate * dt;

  static unsigned long lastSample = 0;
  if (tofNew()) {
    h = tofMm / 1000.0 * cos(radians(roll)) * cos(radians(pitch)) + 0.015;
    if (lastSample) vz = 0.6 * vz + 0.4 * (h - lastH) / ((now - lastSample) / 1e6);
    lastH = h;
    lastSample = now;
  }

  float target = t < 18 ? 1 : 0;
  float step = constrain(target - sp, -0.5 * dt, 0.5 * dt);
  sp += step;
  if (target == 0 && h < 0.155) landed = true;
  if (landed) {
    for (int i = 0; i < 3; i++) escWrite(i, 0);
    tail.write(90);
    delay(4);
    return;
  }
  float thr = HOVER + pidStep(altP, sp - h, step / dt - vz, dt);

  float r = pidStep(rollRateP, ANGLE_KP * (0 - roll) - rollRate, 0, dt);
  float p = pidStep(pitchRateP, ANGLE_KP * (0 - pitch) - pitchRate, 0, dt);

  // Turn 90 degrees left after 8 s.
  float wantHeading = t < 8 ? 0 : 90;
  float wantRate = constrain(1.5 * (wantHeading - heading), -30, 30);
  float tiltDeg = constrain(pidStep(yawP, wantRate - yawRate, 0, dt), -25, 25);
  tail.write((int)(90 + SERVO_SIGN * tiltDeg));

  escWrite(0, thr + r + 0.6 * p);       // front left
  escWrite(1, thr - r + 0.6 * p);       // front right
  escWrite(2, TAIL_SHARE * thr - p);    // tail
  static int n = 0;
  if (++n % 250 == 0) {
    Serial.print("heading ");
    Serial.println(heading);
  }
  delay(4);
}
`;
}

export interface CoaxTuning {
  /** +1 tilts the lower rotor with the lean (right, for a rotor under the centre of mass). */
  vectorSign: number;
  /** Throttle difference per deg/s of yaw-rate error. */
  yawKp: number;
}

export const COAX_TUNING: CoaxTuning = { vectorSign: 1, yawKp: 0.002 };

/**
 * D7, the coaxial drone: hover at 1 m with no yaw drift, then turn 90° left by speeding up one
 * rotor, and land. Upper rotor on D9, lower on D10; gimbal servos roll on D5, pitch on D6.
 */
export function coaxSketch(o: Partial<CoaxTuning> = {}): string {
  const t = { ...COAX_TUNING, ...o };
  return `// Coaxial drone: hover at 1 m without turning, then yaw 90 degrees left, land.
// Upper rotor (CCW) on D9, lower rotor (CW) on D10. The lower motor hangs on a two-servo
// gimbal: roll servo on D5, pitch servo on D6, 90 degrees is straight.
${FC_CORE}${escs([9, 10])}${TOF}
Servo gRoll, gPitch;

// Servo.h's default range: 544 us is 0 degrees, 2400 us is 180.
int servoUs(float deg) { return 544 + (int)(deg * (2400 - 544) / 180.0); }

// The lower rotor is 9 cm under the centre of mass. Tilt its thrust toward +z (right) and it
// pushes the bottom of the drone right, so the top leans left: to bring a right-side-down
// lean back, tilt the gimbal *with* the lean, the opposite of what feels natural.
const float VECTOR_SIGN = ${t.vectorSign};
const float YAW_KP = ${t.yawKp};
// The coax weighs 0.51 kg against the quad's 0.79 kg with the same motors, so each step of
// throttle moves it 1.5 times as hard: the altitude gains are smaller. With the quad's gains
// the throttle swings by ±0.2, and since the two rotors never see a new throttle at exactly
// the same moment (Servo.h sends their pulses one after the other), the swings turn into a
// yaw wobble.
Pid altP = {0.25, 0.2, 0.2, 1, 0};
// Integral: the two props never twist exactly equally (the lower one works in the upper one's
// downwash), and the I term learns the difference. Gentle gains: the 20 ms ESC update and the
// 50 ms motor lag make a sharp yaw loop ring.
Pid yawP = {YAW_KP, YAW_KP, 0, 20, 0};
const float HOVER = 0.5;

unsigned long start, last;
float sp, h, lastH, vz;
float heading = 0;  // degrees turned left since take-off (gyro)
bool landed = false;

void setup() {
  Serial.begin(115200);
  Wire.begin();
  Wire.setClock(400000);
  mpuBegin();
  tof.setTimeout(50);
  tof.init();
  tof.setMeasurementTimingBudget(20000);
  tof.startContinuous();
  gRoll.attach(5);
  gPitch.attach(6);
  gRoll.write(90);
  gPitch.write(90);
  escBegin();
  calibrateGyro();
  delay(1500);
  Serial.println("armed");
  tofNew();
  h = lastH = sp = tofMm / 1000.0 + 0.015;
  start = last = micros();
}

void loop() {
  unsigned long now = micros();
  float dt = (now - last) / 1e6;
  last = now;
  float t = (now - start) / 1e6;
  updateAttitude(dt);
  heading += yawRate * dt;

  static unsigned long lastSample = 0;
  if (tofNew()) {
    h = tofMm / 1000.0 * cos(radians(roll)) * cos(radians(pitch)) + 0.015;
    if (lastSample) vz = 0.6 * vz + 0.4 * (h - lastH) / ((now - lastSample) / 1e6);
    lastH = h;
    lastSample = now;
  }

  float target = t < 18 ? 1 : 0;
  float step = constrain(target - sp, -0.5 * dt, 0.5 * dt);
  sp += step;
  if (target == 0 && h < 0.155) landed = true;
  if (landed) {
    escWrite(0, 0);
    escWrite(1, 0);
    delay(4);
    return;
  }
  float thr = HOVER + pidStep(altP, sp - h, step / dt - vz, dt);

  // Yaw: the upper rotor twists the frame clockwise, the lower one counter-clockwise. Speed
  // the lower one up to turn left (and slow the upper one, so the total lift stays the same).
  float wantHeading = t < 8 ? 0 : 90;
  float wantRate = constrain(1.0 * (wantHeading - heading), -20, 20);
  float u = constrain(pidStep(yawP, wantRate - yawRate, 0, dt), -0.15, 0.15);
  escWrite(0, thr - u);  // upper
  escWrite(1, thr + u);  // lower

  // Attitude by thrust vectoring: a PD on the lean, out to the gimbal (degrees).
  float gr = constrain(0.6 * roll + 0.35 * rollRate, -20, 20);
  float gp = constrain(0.6 * pitch + 0.35 * pitchRate, -20, 20);
  // write(degrees) only has whole degrees; on a gimbal that small a step is a visible jerk that
  // the loop keeps hunting around. writeMicroseconds() has about 0.1 degree steps.
  gRoll.writeMicroseconds(servoUs(90 + VECTOR_SIGN * gr));
  gPitch.writeMicroseconds(servoUs(90 + VECTOR_SIGN * gp));
  static int n = 0;
  if (++n % 250 == 0) {
    Serial.print("heading ");
    Serial.println(heading);
  }
  delay(4);
}
`;
}
