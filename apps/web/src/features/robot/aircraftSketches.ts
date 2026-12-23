import { CIRCUIT, RUNWAY } from "@iotsprout/world/spec";
import { FC_CORE, TOF } from "./droneSketches";

/** The airfield circuit in the sketch's frame: metres east and south of the runway's west end. */
const WP_TABLE = CIRCUIT.map(([x, z, h]) => `{${x - RUNWAY.from}, ${z}, ${h}}`).join(", ");

/*
 * Arduino sketches of the aircraft starters and the "Airplanes and helicopters" course (T15.22).
 * Each is the drone flight-controller core (droneSketches.ts FC_CORE: the MPU6050 driver, the
 * gyro calibration and the PID type) plus what an aircraft needs, written out in full:
 *
 * - planes (D9 trainer, D10 flying wing): an attitude estimate that knows the plane is turning
 *   (the accelerometer feels the turn as well as gravity), height from a BMP280 fused with the
 *   accelerometer, position and track from a NEO-6M GPS with dead reckoning between fixes,
 *   and servos for the control surfaces;
 * - the helicopter (D8): CCPM swashplate mixing and a heading-hold tail;
 * - the quad-plane VTOL (D11): the quad mixer, a pusher and a transition between the two.
 *
 * Conventions are those of packages/robot aircraft.ts and the drone sketches: the nose is +x,
 * roll is positive with the right wing down, pitch positive with the nose up, and heading is in
 * degrees counter-clockwise from east (0 east, 90 north), as the sandbox measures it. GPS
 * positions are metres east (x) and south (z) of where the aircraft was switched on.
 *
 * Servos: Servo.h's write(0..180) is 544..2400 µs. The sketches write microseconds so a
 * surface moves in steps of about 0.1°, not 1°: `surface(s, deg)` puts it `deg` off centre.
 */

/** Surface servos: degrees off centre to microseconds. */
const SURFACE = `
// A surface servo 'deg' degrees off its centre (90). Servo.h maps 0..180 deg to 544..2400 us.
void surface(Servo &s, float deg) {
  s.writeMicroseconds(544 + (int)((90 + deg) * 1856.0 / 180.0));
}

// The shortest way round from one heading to another, -180..180 degrees.
float wrap180(float d) {
  while (d > 180) d -= 360;
  while (d < -180) d += 360;
  return d;
}
`;

/** The plane's attitude, heading, height and GPS navigation. */
const PLANE_NAV = `
#include <Adafruit_BMP280.h>
Adafruit_BMP280 bmp;

// ---------- Attitude for a plane ----------
// The drone filter pulls roll and pitch toward the accelerometer's "down". A turning plane
// banks, and in a balanced turn the accelerometer feels the turn's push exactly along the
// plane's own floor: it reads "level" at any bank. Left alone, the filter would slowly level
// the estimate while the plane is still banked. The fix: the turn's acceleration is the speed
// times the turn rate (a = V * omega), so take it out of the reading first.
float heading = 0;  // degrees, 0 along the runway (east), positive turning left
float airspeed = 0; // m/s: GPS ground speed (the airfield has no wind)
bool trustAccel = false;

void planeAttitude(float dt) {
  mpuRead();
  rollRate = gx - gx0;
  pitchRate = -(gy - gy0);
  yawRate = gz - gz0;
  // The gyros turn with the plane: banked 30 deg left in a level turn, the "pitch" gyro feels
  // half the turn and the "yaw" gyro 87% of it, though neither pitch nor heading is what
  // changes in a body sense. Turn body rates into rates of roll, pitch and heading (the Euler
  // angle equations, in any flight dynamics textbook) before integrating.
  float r = radians(roll), cr = cos(r), sr = sin(r), cp = cos(radians(pitch));
  float tp = tan(radians(pitch));
  roll += (rollRate + (pitchRate * sr - yawRate * cr) * tp) * dt;
  pitch += (pitchRate * cr + yawRate * sr) * dt;
  heading += (yawRate * cr - pitchRate * sr) / cp * dt;
  heading = wrap180(heading);
  if (trustAccel) {
    // Turning at omega rad/s at speed V: V * omega sideways (chip Y) and up (chip Z), in g.
    float ay2 = ay - radians(yawRate) * airspeed / 9.81;
    float az2 = az + radians(-pitchRate) * airspeed / 9.81;
    roll = 0.9995 * roll + 0.0005 * degrees(atan2(ay2, az2));
    pitch = 0.9995 * pitch + 0.0005 * degrees(atan2(ax, az2));
  }
}

// ---------- Height: BMP280 + accelerometer ----------
float baseAlt;          // pressure altitude on the ground, m
float h = 0, vz = 0;    // height above the start (m) and climb rate (m/s)
float aBias = 0;
unsigned long lastBaro = 0;

void baroBegin() {
  bmp.begin(0x76);
  // 16x pressure, 2x temperature, no standby: a reading every 44 ms (the default is 2 a second).
  bmp.setSampling(Adafruit_BMP280::MODE_NORMAL, Adafruit_BMP280::SAMPLING_X2,
                  Adafruit_BMP280::SAMPLING_X16, Adafruit_BMP280::FILTER_OFF,
                  Adafruit_BMP280::STANDBY_MS_1);
  baseAlt = 0;
  for (int i = 0; i < 40; i++) {
    delay(45);
    baseAlt += bmp.readAltitude(1013.25) / 40;
  }
}

void updateHeight(float dt, unsigned long now) {
  // The accelerometer's upward part, minus 1 g, is the vertical acceleration.
  float p = radians(pitch), r = radians(roll);
  float up = ax * sin(p) + ay * sin(r) * cos(p) + az * cos(r) * cos(p);
  float aUp = (up - 1) * 9.81 - aBias;
  vz += aUp * dt;
  h += vz * dt;
  if (now - lastBaro > 44000) {
    lastBaro = now;
    float e = (bmp.readAltitude(1013.25) - baseAlt) - h;
    h += 0.1 * e;
    vz += 0.3 * e;
    aBias -= 0.05 * e;
  }
}

// ---------- GPS (NEO-6M on Serial, 9600 baud) ----------
// Position as whole minutes of arc in units of 0.00001' (about 2 cm): an AVR float has only
// 7 digits, too few for ddmm.mmmmm.
long lat0, lon0, lat, lon;
bool fix = false, gpsNew = false;
float gpsSpeed = 0, gpsCourse = 0;  // m/s, degrees clockwise from north
bool courseNew = false;
float px = 0, pz = 0;               // where we are: metres east and south of the start
char line[90];
int len = 0;

long nmeaMin(const char *s, char hemi) {
  const char *dot = strchr(s, '.');
  if (!dot) return 0;
  long whole = atol(s);
  long frac = 0;
  int digits = 0;
  for (const char *c = dot + 1; *c >= '0' && *c <= '9' && digits < 5; c++, digits++)
    frac = frac * 10 + (*c - '0');
  while (digits++ < 5) frac *= 10;
  long v = ((whole / 100) * 60 + whole % 100) * 100000L + frac;
  return (hemi == 'S' || hemi == 'W') ? -v : v;
}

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
    char a[16], b[16], g[16], q[16];
    if (strncmp(line, "$GPRMC", 6) == 0) {
      field(line, 7, a);  // speed over ground, knots
      field(line, 8, b);  // track, degrees clockwise from north (empty when standing still)
      gpsSpeed = atof(a) * 0.514444;
      if (b[0]) {
        gpsCourse = atof(b);
        courseNew = true;
      }
      continue;
    }
    if (strncmp(line, "$GPGGA", 6) != 0) continue;
    field(line, 6, q);
    if (q[0] == '0' || q[0] == 0) continue;
    field(line, 2, a);
    field(line, 3, q);
    field(line, 4, b);
    field(line, 5, g);
    lat = nmeaMin(a, q[0]);
    lon = nmeaMin(b, g[0]);
    if (!fix) {
      lat0 = lat;
      lon0 = lon;
      fix = true;
    }
    gpsNew = true;
  }
}

// Metres east and south of the first fix (a minute of latitude is 1852 m).
float gpsX() { return (lon - lon0) * 0.01852 * cos(radians(lat0 / 6e6)); }
float gpsZ() { return -(lat - lat0) * 0.01852; }

// GPS gives a fix once a second; at 12 m/s that is 12 m between fixes. In between, fly the
// position forward along the heading at the GPS speed (dead reckoning), and pull it toward each
// fix. The fix is about 0.2 s old when its sentence has arrived (it is sent at 9600 baud
// after two others), so move it on by that much first.
void updatePosition(float dt) {
  readGps();
  airspeed = gpsSpeed;
  float hr = radians(heading);
  px += airspeed * cos(hr) * dt;
  pz -= airspeed * sin(hr) * dt;
  if (gpsNew) {
    gpsNew = false;
    float fx = gpsX() + airspeed * cos(hr) * 0.2;
    float fz = gpsZ() - airspeed * sin(hr) * 0.2;
    px += 0.6 * (fx - px);
    pz += 0.6 * (fz - pz);
  }
  // In the air the GPS track is where the nose points (no wind, no slip): it corrects the gyro
  // heading's slow drift. The NMEA track is clockwise from north; ours is anticlockwise from east.
  if (courseNew) {
    courseNew = false;
    if (airspeed > 4) heading += 0.3 * wrap180((90 - gpsCourse) - heading);
  }
}

// The heading (our convention) from here to a point.
float bearingTo(float x, float z) { return degrees(atan2(-(z - pz), x - px)); }
`;

/**
 * D9: the trainer takes off, flies the left-hand circuit (four corners) and lands in the zone.
 * The cascade on every surface: a wanted bank and pitch from the navigation, then the servo
 * angle from the attitude error and its rate. `aileronSign` -1 is the reversed-aileron lesson
 * variant; `stallSpeed` is the speed the autopilot treats as the minimum.
 */
export function trainerSketch(o: { aileronSign?: number; minSpeed?: number } = {}): string {
  return `// Trainer plane: take off, fly the circuit, land in the zone.
// Nano: ESC on D9, aileron servo on D3, elevator on D5, rudder on D6. MPU6050 and BMP280 on I2C,
// NEO-6M GPS on RX (D0).
${FC_CORE}${SURFACE}${PLANE_NAV}
Servo esc, ail, ele, rud;

// +1 when more than 90 deg on the aileron servo rolls right (check it on the bench!).
const float AILERON_SIGN = ${o.aileronSign ?? 1};
// The cruise speed and the slowest speed the autopilot flies at, m/s. The wing stalls near 8.
const float CRUISE = 12, MIN_SPEED = ${o.minSpeed ?? 10};

// The circuit, metres east and south of the start (the runway's west end) and height, m:
// climb out east past the runway, turn left (north), fly back west, then line up.
const int NWP = 4;
const float WP[NWP][3] = {${WP_TABLE}};
// Aim point on the centre line (z = 0), 10 m past the start, on a 1:20 glide path. The plane
// floats a few metres in the flare and rolls about 20 m, stopping well inside the zone.
const float TOUCH_X = 10, GLIDE = 0.05;

// Flight phases. Plain ints, not an enum: the Arduino IDE writes a prototype of setMode() near
// the top of the sketch, before an enum declared here would exist.
const int ROLL = 0, CLIMB_AND_CIRCUIT = 1, FINAL = 2, FLARE = 3, ROLLOUT = 4;
int mode = ROLL;
const char *NAMES[] = {"roll", "nav", "final", "flare", "rollout"};
unsigned long flareAt;
int wp = 0;
unsigned long last;

void setMode(int m) {
  mode = m;
  Serial.println(NAMES[m]);
}

void setup() {
  Serial.begin(9600);
  Wire.begin();
  Wire.setClock(400000);
  mpuBegin();
  baroBegin();
  esc.attach(9, 1000, 2000);
  esc.writeMicroseconds(1000);  // arm the ESC: a second at minimum throttle
  ail.attach(3);
  ele.attach(5);
  rud.attach(6);
  surface(ail, 0);
  surface(ele, 0);
  surface(rud, 0);
  calibrateGyro();
  roll = pitch = 0;  // standing on its wheels, near enough level
  delay(1500);
  while (!fix) readGps();  // no take-off without a GPS fix
  px = gpsX();
  pz = gpsZ();
  setMode(ROLL);
  last = micros();
}

void loop() {
  unsigned long now = micros();
  float dt = (now - last) / 1e6;
  last = now;
  planeAttitude(dt);
  updateHeight(dt, now);
  updatePosition(dt);

  float wantPitch = 0, wantRoll = 0, thr = 1, rudder = 0;
  if (mode == ROLL) {
    // Full throttle, the rudder (and the nose wheel with it) keeping straight down the runway.
    // Accelerating, the accelerometer's "down" leans back: trust the gyro alone until airborne.
    rudder = 2 * heading;
    if (airspeed > MIN_SPEED) {
      trustAccel = true;
      setMode(CLIMB_AND_CIRCUIT);
    }
  }
  if (mode == CLIMB_AND_CIRCUIT) {
    float ex = WP[wp][0] - px, ez = WP[wp][1] - pz;
    if (sqrt(ex * ex + ez * ez) < 12) {
      if (wp < NWP - 1) wp++;
      else setMode(FINAL);
    }
    // Height error to a pitch (nose up to climb), damped by the climb rate.
    wantPitch = constrain(2 * (WP[wp][2] - h) - 2 * vz, -8, 12);
    // Heading error to a bank: bank left (negative roll) to turn left.
    wantRoll = constrain(-0.8 * wrap180(bearingTo(WP[wp][0], WP[wp][1]) - heading), -20, 20);
    // Throttle holds the speed.
    thr = constrain(0.55 + 0.15 * (CRUISE - airspeed), 0.2, 1);
  }
  if (mode == FINAL) {
    // Aim at a point 40 m ahead on the centre line: the closer to the line, the straighter.
    float aim = max(px + 40, 0.0);
    float b = degrees(atan2(pz, aim - px));
    wantRoll = constrain(-1.2 * wrap180(b - heading) + 0.3 * yawRate, -25, 25);
    // Follow the glide path down to the touchdown point; a bank needs a little more nose up.
    float want = max(0.3, (TOUCH_X - px) * GLIDE);
    wantPitch = constrain(2 * (want - h) - 2 * (vz + airspeed * GLIDE), -8, 8) + 0.15 * abs(roll);
    // On the glide path the power, not the nose, sets the speed: hold MIN_SPEED + 0.5.
    thr = constrain(0.35 + 0.2 * (MIN_SPEED + 0.5 - airspeed), 0, 1);
    if (h < 1.5) {
      flareAt = now;
      setMode(FLARE);
    }
  }
  if (mode == FLARE) {
    // The flare: power back and the nose raised just enough to slow the sink to 0.2 m/s, so
    // the wing (not the wheels) takes the energy out. The plane floats, slowing, and settles
    // onto its main wheels. Wings level, and no rudder: the nose must point where the plane is
    // going when the wheels touch, or their grip sideways trips it over a wing.
    thr = h > 0.4 ? 0.2 : 0;
    wantPitch = constrain(3 + 15 * (-0.2 - vz), 0, 10);
    wantRoll = 0;
    if (now - flareAt > 4000000) setMode(ROLLOUT);
  }
  // Attitude loops: surface angle from the error and the rate (the "D" part damps it).
  float e = constrain(2 * (wantPitch - pitch) - 0.3 * pitchRate, -25, 25);
  float a = constrain(1.2 * (wantRoll - roll) - 0.15 * rollRate, -18, 18);
  if (mode == ROLLOUT) {
    // On the ground: bumps fool the attitude estimate, so stop flying the attitude and let the
    // grass stop it.
    // No steering either: touching down a little off the centre line is fine, but swinging the
    // nose wheel round at speed trips the plane over a wing. Full up elevator keeps the weight
    // off the nose wheel, so a bump cannot dig it in (pilots call it "holding the nose off").
    e = 25;
    a = 0;
    thr = 0;
  }
  surface(ele, e);
  surface(ail, AILERON_SIGN * a);
  surface(rud, constrain(0.5 * a + rudder, -25, 25));  // a little rudder with the ailerons
  esc.writeMicroseconds(1000 + (int)(1000 * constrain(thr, 0.0, 1.0)));
  delay(4);
}
`;
}

/**
 * D10: the flying wing, hand-launched. It climbs to 10 m above the launch point, then circles
 * left on elevon mixing. `rollSign` -1 is the lesson's wrong variant (roll mixed backwards).
 */
export function wingSketch(o: { rollSign?: number; mix?: string } = {}): string {
  const mix =
    o.mix ??
    `  surface(left, pitchCmd - ROLL_SIGN * rollCmd);
  surface(right, pitchCmd + ROLL_SIGN * rollCmd);`;
  return `// Flying wing: hand launch, climb to 10 m, then circle left on elevon mixing.
// Nano: ESC (pusher) on D9, left elevon servo on D3, right elevon on D5. MPU6050 and BMP280
// on I2C, NEO-6M GPS on RX (D0).
${FC_CORE}${SURFACE}${PLANE_NAV}
Servo esc, left, right;

// More than 90 deg lifts an elevon's trailing edge. Both up pitch the nose up; left down and
// right up roll right. +1 mixes roll that way round.
const float ROLL_SIGN = ${o.rollSign ?? 1};
const float CLIMB_TO = 10;  // m above the launch point
unsigned long last, start;

void setup() {
  Serial.begin(9600);
  Wire.begin();
  Wire.setClock(400000);
  mpuBegin();
  baroBegin();
  esc.attach(9, 1000, 2000);
  esc.writeMicroseconds(1000);
  left.attach(3);
  right.attach(5);
  surface(left, 0);
  surface(right, 0);
  calibrateGyro();
  roll = pitch = 0;
  trustAccel = true;
  delay(1500);
  while (!fix) readGps();
  px = gpsX();
  pz = gpsZ();
  // Ready: the motor runs and the autopilot holds the wings level. Now throw it.
  Serial.println("ready");
  start = last = micros();
}

void loop() {
  unsigned long now = micros();
  float dt = (now - last) / 1e6;
  last = now;
  planeAttitude(dt);
  updateHeight(dt, now);
  updatePosition(dt);
  float t = (now - start) / 1e6;

  // Bank 20 deg left once it has climbed for a while: a steady left circle.
  float wantRoll = t > 8 ? -20 : 0;
  // Height to pitch, damped by the climb rate; a bank needs a little more nose up.
  float wantPitch = constrain(1.0 * (CLIMB_TO - h) - 1.5 * vz, -6, 8) + 0.15 * abs(roll);
  // Too slow: nose down to win speed back before the wing stalls (GPS speed, once moving).
  if (airspeed > 1) wantPitch -= constrain(3 * (9 - airspeed), 0, 12);
  float pitchCmd = constrain(1.0 * (wantPitch - pitch) - 0.15 * pitchRate, -20, 20);
  float rollCmd = constrain(1.0 * (wantRoll - roll) - 0.15 * rollRate, -15, 15);
  // Elevon mixing: pitch moves both surfaces the same way, roll moves them opposite.
${mix}
  esc.writeMicroseconds(1650);
  delay(4);
}
`;
}

/**
 * D8: the 450 helicopter spools up, hovers at 1 m on the downward laser with the tail rotor
 * holding the heading, and lands. `tailSign` -1 is the wrong variant (tail feedback reversed).
 */
export function heliSketch(o: { tailSign?: number } = {}): string {
  return `// 450 helicopter: spool up, hover at 1 m for 12 s holding the heading, land.
// Nano: ESC on D9, swashplate servos front-left D3, front-right D5, back D6, tail pitch D10.
// MPU6050 and the downward VL53L0X on I2C.
${FC_CORE}${TOF}
Servo esc, sFL, sFR, sBack, sTail;

// +1: more tail pitch when the nose turns left (positive yaw rate) turns it back right.
const float TAIL_SIGN = ${o.tailSign ?? 1};
// The plan, seconds: spool the head up on flat pitch, lift off, hover at 1 m, land.
const float LIFT_AT = 6, LAND_AT = 18;
// Cyclic trim, degrees of blade pitch (see the cyclic below).
const float ROLL_TRIM = 0.45, PITCH_TRIM = -0.05;
// Blade pitch (deg) per degree of servo travel through the 1:2 ball links.
const float K = 0.5;

// A servo 'deg' degrees off its centre, in microseconds (Servo.h: 0..180 deg is 544..2400 us).
void servoDeg(Servo &s, float deg) {
  s.writeMicroseconds(544 + (int)((90 + deg) * 1856.0 / 180.0));
}

// Height of the frame centre (9 cm on its skids), climb rate, the height set point.
float h = 0.09, lastH = 0.09, vz = 0, sp = 0.09, iAlt = 0, iYaw = 0;
unsigned long last, start, lastSample = 0;

void setup() {
  Serial.begin(115200);
  Wire.begin();
  Wire.setClock(400000);
  mpuBegin();
  tof.setTimeout(50);
  tof.init();
  tof.setMeasurementTimingBudget(20000);
  tof.startContinuous();
  esc.attach(9, 1000, 2000);
  esc.writeMicroseconds(1000);
  sFL.attach(3);
  sFR.attach(5);
  sBack.attach(6);
  sTail.attach(10);
  calibrateGyro();
  roll = pitch = 0;  // on the pad, level
  delay(1500);
  Serial.println("armed");
  start = last = micros();
}

void loop() {
  unsigned long now = micros();
  float dt = (now - last) / 1e6;
  last = now;
  float t = (now - start) / 1e6;
  // Attitude from the gyro alone. A rotor's thrust is what the accelerometer feels, and it
  // points down the shaft however the heli leans, so in a hover "down" by the accelerometer is
  // always "level". Started level on the pad, the calibrated gyro stays right for a short flight.
  mpuRead();
  rollRate = gx - gx0;
  pitchRate = -(gy - gy0);
  yawRate = gz - gz0;
  roll += rollRate * dt;
  pitch += pitchRate * dt;
  // The laser sits 6.7 cm under the frame's centre: the height of the centre, tilt corrected.
  // Closer than its 3 cm minimum (on the pad) it reports out of range: skip those.
  if (tofNew() && tofMm < 2000) {
    h = tofMm / 1000.0 * cos(radians(roll)) * cos(radians(pitch)) + 0.067;
    if (lastSample) vz = 0.6 * vz + 0.4 * (h - lastH) / ((now - lastSample) / 1e6);
    lastH = h;
    lastSample = now;
  }
  if (t < LIFT_AT) iAlt = iYaw = 0;  // nothing to integrate on the pad
  // The set point moves toward the plan at 0.4 m/s, so it climbs and descends gently.
  float target = t < LIFT_AT ? 0.09 : t < LAND_AT ? 1 : 0;
  float step = constrain(target - sp, -0.4 * dt, 0.4 * dt);
  sp += step;
  float e = sp - h;
  iAlt = constrain(iAlt + e * dt, -2, 2);
  // Collective (deg of blade pitch): about 4 deg holds the weight at hover.
  float col = t < LIFT_AT ? 0 : constrain(4 + 3 * e + 2 * (step / dt - vz) + 3 * iAlt, -6, 12);
  if (t > LAND_AT && h < 0.2) col = -2;  // down: pin it to the pad
  // Cyclic keeps the disc level: tilt and its rate, plus a trim. The tail rotor pushes the
  // tail sideways, and that push is a sideways force on the whole heli: it drifts unless the
  // main disc leans a little against it (on a real heli, the "tail rotor drift" you trim out).
  // ROLL_TRIM and PITCH_TRIM are what this airframe needs, found by hovering and watching it.
  float rollC = constrain(ROLL_TRIM - 0.15 * roll - 0.05 * rollRate, -6, 6);
  float pitchC = constrain(PITCH_TRIM - 0.15 * pitch - 0.05 * pitchRate, -6, 6);
  // Tail: 3 deg of pitch cancels the main rotor's twist; the yaw rate and its integral (the
  // heading error) trim it.
  iYaw = constrain(iYaw + yawRate * dt, -50, 50);
  float tail = constrain(3 + TAIL_SIGN * (0.05 * yawRate + 0.08 * iYaw), -20, 20);
  // 120 deg CCPM: collective lifts all three; roll the two front servos opposite; pitch the
  // back servo against the front pair.
  float c = col / K, r = rollC / K, p = pitchC / (2 * K);
  servoDeg(sFL, c + r + p);
  servoDeg(sFR, c - r + p);
  servoDeg(sBack, c - 2 * p);
  servoDeg(sTail, tail / 0.5);
  // A fixed throttle: the head settles near 2300 rpm (a real heli uses a governor).
  esc.writeMicroseconds(t < 0.5 ? 1000 : 1750);
  delay(4);
}
`;
}

/**
 * D11: the quad-plane takes off as a quad to 8 m, hovers, then the pusher accelerates it and
 * the lift motors hand the weight to the wing; on the wing the lift motors stop. `cutAt` is the
 * speed (m/s) above which the quad stops lifting; `wingAt` the speed at which the sketch
 * trusts the wing alone. The wrong variant switches to the wing at once (wingAt 0).
 */
export function vtolSketch(o: { cutAt?: number; wingAt?: number } = {}): string {
  return `// Quad-plane VTOL: take off vertically to 8 m, hover, transition to wing flight.
// Nano: lift ESCs on D9 (front right), D10 (rear right), D11 (rear left), D6 (front left),
// pusher ESC on D5, aileron servo on D3, elevator on D4. MPU6050 and BMP280 on I2C, GPS on RX.
${FC_CORE}${SURFACE}${PLANE_NAV}
const int ESC_PINS[5] = {9, 10, 11, 6, 5};
Servo esc[5], ail, ele;
// The quad mixer, one row per lift motor: roll, pitch and yaw share.
const float MIX[4][3] = {{-1, 1, -1}, {-1, -1, 1}, {1, -1, -1}, {1, 1, 1}};

const float HEIGHT = 8;     // m
const float WING_AT = ${o.wingAt ?? 13};   // m/s: the wing carries the plane from here
const float CUT_AT = ${o.cutAt ?? 13};   // m/s: the lift motors stop above this speed
const int HOVER = 0, TRANSITION = 1, WING = 2;
int mode = HOVER;
const char *NAMES[] = {"hover", "transition", "wing"};
float sp, iAlt = 0;
unsigned long last, start;

void escWrite(int i, float t) {
  esc[i].writeMicroseconds(1000 + (int)(1000 * constrain(t, 0.0, 1.0)));
}

void setMode(int m) {
  mode = m;
  Serial.println(NAMES[m]);
}

void setup() {
  Serial.begin(9600);
  Wire.begin();
  Wire.setClock(400000);
  mpuBegin();
  baroBegin();
  for (int i = 0; i < 5; i++) {
    esc[i].attach(ESC_PINS[i], 1000, 2000);
    esc[i].writeMicroseconds(1000);
  }
  ail.attach(3);
  ele.attach(4);
  surface(ail, 0);
  surface(ele, 0);
  calibrateGyro();
  trustAccel = true;
  delay(1500);
  while (!fix) readGps();
  px = gpsX();
  pz = gpsZ();
  sp = h;
  setMode(HOVER);
  start = last = micros();
}

void loop() {
  unsigned long now = micros();
  float dt = (now - last) / 1e6;
  last = now;
  float t = (now - start) / 1e6;
  planeAttitude(dt);
  updateHeight(dt, now);
  updatePosition(dt);
  float fwd = airspeed;

  if (mode == HOVER && t > 10) setMode(TRANSITION);
  if (mode == TRANSITION && fwd > WING_AT) setMode(WING);

  // The height set point climbs at 1.5 m/s to HEIGHT; the quad's throttle holds it.
  float step = constrain(HEIGHT - sp, -1.5 * dt, 1.5 * dt);
  sp += step;
  float e = sp - h;
  iAlt = constrain(iAlt + e * dt, -1, 1);
  float thr = 0.55 + 0.25 * e + 0.3 * (step / dt - vz) + 0.2 * iAlt;

  float pusher = 0, share = 1;
  if (mode == TRANSITION) {
    pusher = 1;
    // Hand the weight over to the wing as the speed builds: all quad at 4 m/s, none at CUT_AT.
    share = constrain(1 - (fwd - 4) / (CUT_AT - 4), 0, 1);
  }
  if (mode == WING) {
    pusher = constrain(0.6 + 0.15 * (14 - fwd), 0.2, 1);
    share = 0;
  }
  // The quad's attitude loops (angle and rate in one PD).
  float r = 0.012 * -roll - 0.0016 * rollRate;
  float pq = 0.012 * -pitch - 0.0016 * pitchRate;
  float y = -0.004 * yawRate;
  for (int i = 0; i < 4; i++)
    escWrite(i, share > 0 ? share * thr + MIX[i][0] * r + MIX[i][1] * pq + MIX[i][2] * y : 0);
  escWrite(4, pusher);
  // The wing's surfaces work all the time; they only bite once there is airspeed.
  // On the wing, height to pitch: 3 deg of nose up holds level flight at 13 m/s.
  float wantPitch = mode == WING ? constrain(3 + 3 * (HEIGHT - h) - 2 * vz, -6, 12) : 0;
  surface(ail, constrain(0.8 * -roll - 0.15 * rollRate, -15, 15));
  surface(ele, constrain(2 * (wantPitch - pitch) - 0.3 * pitchRate, -25, 25));
  delay(4);
}
`;
}
