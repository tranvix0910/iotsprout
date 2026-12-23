import { LAKE_BUOYS } from "@iotsprout/world/spec";
import { DRIVE, NAV } from "./navigationSketches";

/*
 * Sketches of the boat and underwater starters (S1–S6). Each one runs on an Uno in lockstep
 * with the sandbox; the lessons in content/courses/boats-and-sailing and underwater-robots
 * explain them line by line.
 */

/** S1: run both thrusters and cross the pool to the finish buoy, then stop. */
export const TWIN_BOAT_SKETCH = `// Twin-propeller boat: cross the pool straight to the finish buoy, then stop.
// Left thruster on L298N channel A, right on channel B, as the wheels of a 2WD car.
${DRIVE}

void setup() {
  driverPins();
  drive(200, 200);   // both thrusters at the same speed: straight ahead
  delay(1800);       // about 2.5 m, then it coasts
  drive(0, 0);       // the boat coasts and stops in the water's drag
}

void loop() {}
`;

/** S2: one thruster and a rudder on D10; sweep round the turn buoy. */
export const RUDDER_BOAT_SKETCH = `// Rudder boat: go ahead, then hold the rudder over to turn left round a buoy.
#include <Servo.h>
${DRIVE}

Servo rudder;
const int STRAIGHT = 90;  // degrees; less turns the boat left, more turns it right

void setup() {
  driverPins();
  rudder.attach(10);
  rudder.write(STRAIGHT);
  // The thruster is on channel B (enable on D3). Servo.h uses Timer1, so analogWrite on D9
  // and D10 stops working once a servo is attached: channel A (ENA on D9) would not run.
  drive(0, 200);
  delay(900);
  rudder.write(STRAIGHT - 30);  // hard to port: the stern swings right, the bow left
  delay(1500);
  rudder.write(STRAIGHT);
  drive(0, 0);                  // stop: the boat coasts on round the buoy
}

void loop() {}
`;

const R = 6371008.8;
const LAKE_GEO = { lat: 48.8634, lon: 2.2525 };
const geo = (x: number, z: number) => ({
  lat: LAKE_GEO.lat + (-z / R) * (180 / Math.PI),
  lon: LAKE_GEO.lon + (x / (R * Math.cos((LAKE_GEO.lat * Math.PI) / 180))) * (180 / Math.PI),
});

/** S3: visit the lake's buoys by GPS and compass, the A7 rover's logic on water. */
export function gpsBoatSketch(buoys: [number, number][] = LAKE_BUOYS): string {
  const pts = buoys.map(([x, z]) => geo(x, z));
  return `// GPS boat: visit three buoys on a lake with a current, steering by the compass.
${DRIVE}

${NAV}

const byte BUOYS = ${pts.length};
const float BUOY_LAT[BUOYS] = {${pts.map((p) => p.lat.toFixed(7)).join(", ")}};
const float BUOY_LON[BUOYS] = {${pts.map((p) => p.lon.toFixed(7)).join(", ")}};
// A buoy counts as reached within this many metres. The buoys have a 1.5 m radius and the GPS
// is about 1 m off, so 1 m keeps the boat inside the buoy's circle without circling round it.
const float ARRIVE_M = 1.0;
byte next = 0;

void setup() {
  Serial.begin(9600);
  driverPins();
  compassBegin();
}

void loop() {
  readGps();
  if (!fix) return;  // wait for the first position
  // After the last buoy the boat keeps station on it: a boat that stops drifts with the current.
  byte target = next < BUOYS ? next : BUOYS - 1;
  float metres;
  float bearing = bearingTo(BUOY_LAT[target], BUOY_LON[target], metres);
  if (next < BUOYS && metres < ARRIVE_M) {
    next++;
    return;
  }
  if (next >= BUOYS && metres < ARRIVE_M) {
    drive(0, 0);
    return;
  }
  // A boat keeps sliding after a turn, so steer gently and keep the thrusters pushing:
  // the current pushes it sideways, and re-aiming at the buoy every loop corrects for that.
  float error = turnTo(compassHeading(), bearing);
  int turn = constrain(error * 3, -120, 120);
  int speed = abs(error) > 60 ? 60 : 160;
  drive(speed + turn, speed - turn);
  delay(20);
}
`;
}

export const GPS_BOAT_SKETCH = gpsBoatSketch();

/**
 * S4: sail to a buoy straight upwind by tacking. The wind vane says where the wind comes from
 * relative to the bow; the boat steers to keep it 45° off the bow on one side, then the other.
 */
export function sailboatSketch(offWind = 45, tackMs = 5000, sheet = 27): string {
  return `// Sailboat: reach a buoy straight upwind by tacking (zig-zagging) with the wind ${offWind} degrees off the bow.
#include <Servo.h>

Servo rudder, winch;

// Wind vane on A0: each of its 16 positions reads a different voltage (10 kOhm pull-up).
const int VANE_COUNTS[16] = {785, 406, 461, 84, 93, 66, 184, 126,
                             287, 244, 630, 599, 944, 827, 886, 702};

// Where the wind comes from, degrees from the bow: positive on the right, negative on the left.
float windAngle() {
  int raw = analogRead(A0);
  int best = 0;
  for (int i = 1; i < 16; i++)
    if (abs(raw - VANE_COUNTS[i]) < abs(raw - VANE_COUNTS[best])) best = i;
  float a = best * 22.5;
  return a > 180 ? a - 360 : a;
}

const float OFF_WIND = ${offWind};          // how close to the wind the boat sails
const unsigned long TACK_MS = ${tackMs};  // time on each tack
int side = 1;                         // +1: wind on the right, -1: on the left
unsigned long tackedAt = 0;

void setup() {
  rudder.attach(10);
  winch.attach(11);
  winch.write(${sheet});    // sheet in: close-hauled
  rudder.write(90);
  delay(200);
  side = windAngle() >= 0 ? 1 : -1;  // keep the wind on the side it is now
}

void loop() {
  if (millis() - tackedAt > TACK_MS) {  // tack: put the wind on the other side
    side = -side;
    tackedAt = millis();
  }
  // Too close to the wind: bear away. Too far off: head up. More than 90 turns right.
  float error = windAngle() - side * OFF_WIND;
  rudder.write(constrain(90 + 0.8 * error, 55, 125));
  delay(20);
}
`;
}

export const SAILBOAT_SKETCH = sailboatSketch();

/** S5: hold 1 m depth with a PI controller on the MS5837 reading, driving the vertical ESCs. */
export function rovSketch(kp = 1.2, ki = 0.25, target = 1.0): string {
  return `// ROV depth hold: read the MS5837 depth sensor and push down with the vertical thrusters
// just enough to stay at ${target} m. The ROV floats a little, so with the thrusters off it rises.
#include <Servo.h>
#include <Wire.h>

Servo escVL, escVR;
const byte MS5837 = 0x76;
unsigned int C[7];

void msCommand(byte c) {
  Wire.beginTransmission(MS5837);
  Wire.write(c);
  Wire.endTransmission();
}

unsigned long msRead24(byte convert) {
  msCommand(convert);
  delay(20);  // OSR 8192 takes up to 18 ms
  msCommand(0x00);
  Wire.requestFrom(MS5837, (byte)3);
  unsigned long v = Wire.read();
  v = (v << 8) | Wire.read();
  v = (v << 8) | Wire.read();
  return v;
}

void msBegin() {
  Wire.begin();
  msCommand(0x1E);  // reset
  delay(10);
  for (byte i = 0; i < 7; i++) {
    msCommand(0xA0 + i * 2);
    Wire.requestFrom(MS5837, (byte)2);
    C[i] = (Wire.read() << 8) | Wire.read();
  }
}

// Pressure in mbar (first-order compensation from the datasheet).
float msPressure() {
  unsigned long D1 = msRead24(0x4A);
  unsigned long D2 = msRead24(0x5A);
  long dT = (long)D2 - ((long)C[5] << 8);
  long long off = ((long long)C[2] << 16) + (((long long)C[4] * dT) >> 7);
  long long sens = ((long long)C[1] << 15) + (((long long)C[3] * dT) >> 8);
  long p = (long)(((D1 * sens) / 2097152 - off) / 8192);
  return p / 10.0;
}

// Air pressure at the surface, mbar. A fixed sea-level value, as Blue Robotics' MS5837 library
// uses: zeroing at start-up would be off by however deep the sensor already is (about 3 cm here).
const float SURFACE = 1013.25;
float depthM() {
  // 1 m of fresh water adds 997 kg/m3 x 9.81 m/s2 x 1 m = 97.8 mbar.
  return (msPressure() - SURFACE) / 97.8;
}

// ESC throttle 0..1 as a 1000-2000 us pulse.
void thrust(float t) {
  t = constrain(t, 0, 1);
  escVL.writeMicroseconds(1000 + 1000 * t);
  escVR.writeMicroseconds(1000 + 1000 * t);
}

const float TARGET = ${target};  // m
const float KP = ${kp}, KI = ${ki};
float integral = 0;
unsigned long last = 0;

void setup() {
  Serial.begin(115200);
  escVL.attach(5);
  escVR.attach(6);
  thrust(0);
  msBegin();
  delay(1200);             // the ESCs arm after 1 s at zero throttle
  last = millis();
}

void loop() {
  float d = depthM();
  float dt = (millis() - last) / 1000.0;
  last = millis();
  float error = TARGET - d;  // positive: too shallow, push down harder
  integral = constrain(integral + error * dt, 0, 1.5);
  thrust(KP * error + KI * integral);
  Serial.println(d, 3);
}
`;
}

export const ROV_SKETCH = rovSketch();

/** S6: flap the tail with a sine wave on the servo. */
export function fishSketch(amplitude = 35, hz = 2): string {
  return `// Robot fish: flap the tail fin from side to side to swim forward.
#include <Servo.h>

Servo tail;
const float AMPLITUDE = ${amplitude};  // degrees either side of straight
const float FREQUENCY = ${hz};   // flaps per second

void setup() {
  tail.attach(9);
  tail.write(90);
}

void loop() {
  float t = millis() / 1000.0;
  tail.write(90 + AMPLITUDE * sin(2 * PI * FREQUENCY * t));
  delay(10);
}
`;
}

export const FISH_SKETCH = fishSketch();
