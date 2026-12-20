import { FC_CORE } from "./droneSketches";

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
const float WP[NWP][3] = {{110, 0, 8}, {150, -40, 10}, {-70, -40, 10}, {-115, -20, 8}};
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
    // On the ground: bumps fool the attitude estimate, so centre the stick, steer with the
    // nose wheel and let the grass stop it.
    e = a = 0;
    thr = 0;
    rudder = 2 * heading;
  }
  surface(ele, e);
  surface(ail, AILERON_SIGN * a);
  surface(rud, constrain(0.5 * a + rudder, -25, 25));  // a little rudder with the ailerons
  esc.writeMicroseconds(1000 + (int)(1000 * constrain(thr, 0.0, 1.0)));
  delay(4);
}
`;
}
