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
