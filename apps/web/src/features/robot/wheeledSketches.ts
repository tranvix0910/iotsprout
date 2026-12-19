/*
 * Arduino sketches of the wheeled starter projects (T15.13). Every car drives an L298N:
 * ENA (pin 9) and ENB (pin 3) set each side's speed with PWM, IN1–IN4 (8, 7, 5, 4) its
 * direction; motor A is the left side, motor B the right.
 */

/** The shared motor helper: a negative speed turns that side backward. */
const drive = (
  ena = 9,
) => `const int ENA = ${ena}, IN1 = 8, IN2 = 7, IN3 = 5, IN4 = 4, ENB = 3;  // L298N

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

void motorPins() {
  int outs[] = {ENA, IN1, IN2, IN3, IN4, ENB};
  for (int p : outs) pinMode(p, OUTPUT);
}`;
const DRIVE = drive();

/** W1 starter: drive a square, forward then a 90° spin, four times, timed with millis(). */
export const SQUARE_SKETCH = `// 2WD car: drive a square. Forward for STRAIGHT_MS, spin left for TURN_MS, four times.
// Tune TURN_MS until each turn is 90 degrees: it depends on the speed, the wheels and the floor.
${DRIVE}

const int SPEED = 180;
const unsigned long STRAIGHT_MS = 1500;
const unsigned long TURN_MS = 310;

void setup() {
  Serial.begin(115200);
  motorPins();
  for (int side = 1; side <= 4; side++) {
    Serial.print("side ");
    Serial.println(side);
    drive(SPEED, SPEED);
    delay(STRAIGHT_MS);
    drive(0, 0);  // stop first, so every turn starts from rest and turns the same amount
    delay(300);
    drive(-SPEED, SPEED);  // left wheel back, right forward: spin left on the spot
    delay(TURN_MS);
    drive(0, 0);
    delay(300);
  }
  drive(0, 0);
  Serial.println("done");
}

void loop() {}
`;

/** W2 starter: spin in place both ways, the skid-steer turn, then stop. */
export const SKID_SKETCH = `// 4WD skid-steer car: drive forward, spin right in place, spin left, stop.
// Both left motors share L298N channel A, both right motors channel B. To spin, one side goes
// forward and the other backward, so all four tyres must slide sideways: the car needs much
// more power to turn than to go straight.
${DRIVE}

void setup() {
  Serial.begin(115200);
  motorPins();
  Serial.println("forward");
  drive(200, 200);
  delay(1500);
  Serial.println("spin right");
  drive(230, -230);
  delay(1500);
  Serial.println("spin left");
  drive(-230, 230);
  delay(1500);
  drive(0, 0);
  Serial.println("stop");
}

void loop() {}
`;

/** A1 with 5 eyes: a PID line follower on the 5-channel bar (OUT1 left ... OUT5 right). */
export const PID_LINE_SKETCH = `// PID line follower with a 5-channel line sensor (OUT1 left on A0 ... OUT5 right on A4).
// Each eye reads HIGH over the black line. The weighted average of the eyes that see the line
// is the error: -2 (far left) ... 0 (centred) ... +2 (far right).
${DRIVE}

const int EYES[5] = {A0, A1, A2, A3, A4};
const int BASE = 200;           // speed on a straight
const float KP = 80, KD = 150;  // proportional and derivative gains
float lastError = 0;

void setup() {
  motorPins();
  for (int p : EYES) pinMode(p, INPUT);
}

void loop() {
  int seen = 0;
  float sum = 0;
  for (int i = 0; i < 5; i++)
    if (digitalRead(EYES[i]) == HIGH) {
      sum += i - 2;
      seen++;
    }
  // Lost the line: keep turning the way it went last.
  float error = seen ? sum / seen : (lastError < 0 ? -2.5 : 2.5);
  float turn = KP * error + KD * (error - lastError);
  lastError = error;
  // Positive error: the line is to the right, so speed up the left wheel.
  drive(BASE + turn, BASE - turn);
  delay(20);  // a fixed 20 ms loop, so the D term sees the same time step each time
}
`;

/** A2 with a scanning sonar: stop, look left and right, turn toward the more open side. */
export const SCAN_SKETCH = `// Obstacle avoider with a scanning sonar: an HC-SR04 on an SG90 servo (signal on pin 10).
// Drive forward while the way ahead is clear; when something is closer than 30 cm, stop,
// look right (30 degrees) and left (150 degrees), and turn toward the side with more room.
// The Servo library uses Timer1, which turns off analogWrite on pins 9 and 10, so the
// L298N's ENA is on pin 6 here instead of 9.
#include <Servo.h>
${drive(6)}

const int TRIG = 11, ECHO = 12;
Servo pan;

long distanceCm() {
  digitalWrite(TRIG, LOW);
  delayMicroseconds(2);
  digitalWrite(TRIG, HIGH);
  delayMicroseconds(10);
  digitalWrite(TRIG, LOW);
  long us = pulseIn(ECHO, HIGH, 30000);
  return us == 0 ? 500 : us / 58;
}

long lookAt(int angle) {
  pan.write(angle);
  delay(350);  // the SG90 needs about 0.1 s per 60 degrees, then a moment to settle
  return distanceCm();
}

void setup() {
  Serial.begin(115200);
  motorPins();
  pinMode(TRIG, OUTPUT);
  pinMode(ECHO, INPUT);
  pan.attach(10);
  pan.write(90);
  delay(300);
}

// While driving, the sonar glances 25 degrees right, ahead and 25 degrees left in turn: its
// 15 degree cone alone misses a box corner in front of the car's wheels.
const int GLANCE[4] = {65, 90, 115, 90};
int glance = 0;

void loop() {
  pan.write(GLANCE[glance]);
  glance = (glance + 1) % 4;
  delay(60);  // 25 degrees takes the SG90 about 40 ms
  long ahead = distanceCm();
  if (ahead > 30) {
    drive(170, 170);
    return;
  }
  drive(0, 0);
  long right = lookAt(30);
  long left = lookAt(150);
  pan.write(90);
  Serial.print("left ");
  Serial.print(left);
  Serial.print(" right ");
  Serial.println(right);
  // Hemmed in (a wall close on either side): back out first, so the car's corners have room to
  // swing round. A 2WD car spins about its axle, and its tail sweeps a 13 cm circle.
  if (min(left, right) < 15) {
    drive(-150, -150);
    delay(400);
  }
  if (left > right) drive(-170, 170);  // spin left
  else drive(170, -170);               // spin right
  // A different angle each time (about 50 to 140 degrees): with one fixed angle the car can
  // swing back and forth in the same corner for ever.
  delay(200 + random(400));
  drive(0, 0);
  delay(150);
}
`;

/** A3: keep the right-hand wall at 15 cm with a PD controller on the side sonar. */
export const WALL_SKETCH = `// Wall follower: keep the wall on the right at 15 cm. The side HC-SR04 (TRIG 11, ECHO 12)
// measures the distance; a front HC-SR04 (TRIG 10, ECHO 2) sees the corner coming.
${DRIVE}

const int SIDE_TRIG = 11, SIDE_ECHO = 12, FRONT_TRIG = 10, FRONT_ECHO = 2;
const float TARGET = 15;           // cm from the wall
const float KP = 9, KD = 40;       // gains
const int BASE = 150;
float lastError = 0;

long distanceCm(int trig, int echo) {
  digitalWrite(trig, LOW);
  delayMicroseconds(2);
  digitalWrite(trig, HIGH);
  delayMicroseconds(10);
  digitalWrite(trig, LOW);
  long us = pulseIn(echo, HIGH, 30000);
  return us == 0 ? 500 : us / 58;
}

void setup() {
  Serial.begin(115200);
  motorPins();
  pinMode(SIDE_TRIG, OUTPUT);
  pinMode(FRONT_TRIG, OUTPUT);
  pinMode(SIDE_ECHO, INPUT);
  pinMode(FRONT_ECHO, INPUT);
}

void loop() {
  long front = distanceCm(FRONT_TRIG, FRONT_ECHO);
  if (front < 22) {
    drive(-140, 140);  // a wall ahead: turn left on the spot
    delay(40);
    return;
  }
  long side = min(distanceCm(SIDE_TRIG, SIDE_ECHO), 40L);
  // Positive error: too far from the wall, steer right (toward it).
  float error = side - TARGET;
  float turn = KP * error + KD * (error - lastError);
  lastError = error;
  drive(BASE + turn, BASE - turn);
  Serial.println(side);
  delay(30);
}
`;

/** W12: bump and turn by varying angles, back off from cliffs. */
export const VACUUM_SKETCH = `// Robot vacuum: drive forward; when the bumper hits something, back off and turn by an angle
// that changes every time, so the robot covers the room instead of repeating one path. The two
// cliff sensors look down at the floor: if either loses it (the top of the stairs), reverse.
// Bumper switch on pin 2 (LOW when pressed), cliff sensors on A0 (left) and A1 (right): their
// OUT is LOW while they see the floor and HIGH over a drop.
${DRIVE}

const int BUMP = 2, CLIFF_L = A0, CLIFF_R = A1;

void escape(int backMs, bool left) {
  drive(0, 0);  // brake first: the L298N shorts the motor, which stops it fastest
  delay(60);
  drive(-160, -160);
  delay(backMs);
  // Turn for 200-900 ms (about 50-230 degrees): a different angle each time. random() is
  // the Arduino's pseudo-random generator; the same seed gives the same run every time.
  int turnMs = random(200, 900);
  if (left) drive(-170, 170);
  else drive(170, -170);
  delay(turnMs);
}

void setup() {
  Serial.begin(115200);
  motorPins();
  pinMode(BUMP, INPUT_PULLUP);
  pinMode(CLIFF_L, INPUT);
  pinMode(CLIFF_R, INPUT);
  randomSeed(42);
}

void loop() {
  bool cliffL = digitalRead(CLIFF_L) == HIGH;
  bool cliffR = digitalRead(CLIFF_R) == HIGH;
  if (cliffL || cliffR) {
    Serial.println("cliff");
    escape(400, cliffR);  // turn away from the side that saw the edge
  } else if (digitalRead(BUMP) == LOW) {
    Serial.println("bump");
    escape(250, random(2) == 0);
  } else {
    drive(140, 140);
  }
}
`;

/** W13: follow the aisle line with the QTR-8 and report each station tag the RC522 reads. */
export const AGV_SKETCH = `// Warehouse AGV: follow the aisle line with a QTR-8RC array and report every RFID tag on the
// floor. QTR-8RC eyes 1-8 (left to right) on D2, A0, A1, A2, A3, D6, A4, A5; the RC522 on SPI
// (SDA 10, SCK 13, MOSI 11, MISO 12) with its RST pin left unconnected.
// A QTR-8RC eye: charge its capacitor HIGH, switch to input, and time how long it takes to
// fall: fast over white (much reflected light), slow over the black line.
#include <SPI.h>
#include <MFRC522.h>
${DRIVE}

const int QTR[8] = {2, A0, A1, A2, A3, 6, A4, A5};
MFRC522 rfid(10, 255);  // SDA on 10, no reset pin
const int BASE = 140;
const float KP = 0.06, KD = 0.4;
long lastError = 0;

// Each eye's fall time, us, capped at 3000 (Pololu: white ~100 us, black ~2500 us).
void readQtr(unsigned int t[8]) {
  for (int i = 0; i < 8; i++) {
    pinMode(QTR[i], OUTPUT);
    digitalWrite(QTR[i], HIGH);
  }
  delayMicroseconds(10);
  for (int i = 0; i < 8; i++) {
    pinMode(QTR[i], INPUT);
    t[i] = 3000;
  }
  unsigned long start = micros();
  int left = 8;
  while (left && micros() - start < 3000)
    for (int i = 0; i < 8; i++)
      if (t[i] == 3000 && digitalRead(QTR[i]) == LOW) {
        t[i] = micros() - start;
        left--;
      }
}

void setup() {
  Serial.begin(115200);
  motorPins();
  SPI.begin();
  rfid.PCD_Init();
  Serial.println("AGV ready");
}

void loop() {
  unsigned int t[8];
  readQtr(t);
  // Line position 0 (left eye) ... 7000 (right eye), weighted by how dark each eye sees.
  long sum = 0, weight = 0;
  for (int i = 0; i < 8; i++)
    if (t[i] > 800) {
      sum += (long)i * 1000 * t[i];
      weight += t[i];
    }
  long error = weight ? sum / weight - 3500 : (lastError < 0 ? -3500 : 3500);
  float turn = KP * error + KD * (error - lastError);
  lastError = error;
  drive(BASE + turn, BASE - turn);

  if (rfid.PICC_IsNewCardPresent() && rfid.PICC_ReadCardSerial()) {
    Serial.print("TAG ");
    for (byte i = 0; i < rfid.uid.size; i++) {
      if (rfid.uid.uidByte[i] < 0x10) Serial.print('0');
      Serial.print(rfid.uid.uidByte[i], HEX);
    }
    Serial.println();
    rfid.PICC_HaltA();
  }
}
`;
