/*
 * Arduino sketches of the competition starters (T15.25). The sumo robot and the line racer
 * drive an L298N like every car here: ENA (pin 9) and ENB (pin 3) set each side's speed with
 * PWM, IN1–IN4 (8, 7, 5, 4) its direction; motor A is the left side, motor B the right.
 */

const DRIVE = `const int ENA = 9, IN1 = 8, IN2 = 7, IN3 = 5, IN4 = 4, ENB = 3;  // L298N

// Set each side's speed, -255 (full backward) to 255 (full forward).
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

export interface SumoTuning {
  /** Wait after power-on before moving, ms (the rules ask for 5 s; the sandbox uses 3). */
  startMs: number;
  /** Closer than this, cm, the opponent is in front: charge. */
  seeCm: number;
  /** Charge and search speeds, 0–255. */
  attack: number;
  search: number;
  /** How long to back off and turn after the edge sensor sees white, ms. */
  backMs: number;
  turnMs: number;
  /** Keep charging this long after the sonar last saw the opponent, ms. */
  holdMs: number;
}

export const SUMO_TUNING: SumoTuning = {
  startMs: 3000,
  seeCm: 60,
  attack: 255,
  search: 150,
  backMs: 250,
  turnMs: 300,
  holdMs: 800,
};

/**
 * W14 starter: wait for the start, then a state machine. The edge sensor wins over everything
 * (seeing white means one more push takes us out); then attack what the sonar sees; else spin
 * slowly to search.
 */
export function sumoSketch(o: Partial<SumoTuning> = {}): string {
  const t = { ...SUMO_TUNING, ...o };
  return `// Mini sumo: find the opponent with the sonar and push it out of the ring; never leave
// the ring yourself. The edge bar's three TCRT5000s (OUT1 left on A0, OUT2 centre on A1,
// OUT3 right on A2) read LOW over the white border and HIGH over the black ring.
${DRIVE}

const int TRIG = 11, ECHO = 12;
const int EDGE[3] = {A0, A1, A2};
const unsigned long START_MS = ${t.startMs};  // the rules' start delay
const int SEE_CM = ${t.seeCm};                  // the ring is 77 cm across
const int ATTACK = ${t.attack}, SEARCH = ${t.search};
const unsigned long BACK_MS = ${t.backMs}, TURN_MS = ${t.turnMs};
// Touching the opponent, the sonar is closer than its 2 cm minimum and hears no echo, so keep
// charging for a while after it last saw something.
const unsigned long HOLD_MS = ${t.holdMs};
unsigned long lastSeen = 0;

// States as plain ints: the Arduino IDE writes function prototypes above an enum's declaration.
const int WAIT = 0, SEARCHING = 1, ATTACK_ST = 2, BACK_OFF = 3, TURN = 4;
int state = WAIT;
unsigned long since = 0;
int turnDir = 1;  // +1 turns right, -1 left

long distanceCm() {
  digitalWrite(TRIG, LOW);
  delayMicroseconds(2);
  digitalWrite(TRIG, HIGH);
  delayMicroseconds(10);
  digitalWrite(TRIG, LOW);
  long us = pulseIn(ECHO, HIGH, 6000);  // 6 ms is about 1 m: nothing further matters
  return us == 0 ? 999 : us / 58;
}

// Which edge eye sees white: -1 left, 0 centre, 1 right, 2 none.
int edgeSeen() {
  if (digitalRead(EDGE[0]) == LOW) return -1;
  if (digitalRead(EDGE[2]) == LOW) return 1;
  if (digitalRead(EDGE[1]) == LOW) return 0;
  return 2;
}

void enter(int s) {
  state = s;
  since = millis();
  Serial.println(s == SEARCHING ? "search" : s == ATTACK_ST ? "attack" : s == BACK_OFF ? "edge" : "turn");
}

void setup() {
  Serial.begin(115200);
  motorPins();
  for (int p : EDGE) pinMode(p, INPUT);
  pinMode(TRIG, OUTPUT);
  pinMode(ECHO, INPUT);
  drive(0, 0);
}

void loop() {
  unsigned long now = millis();
  if (state == WAIT) {
    if (now >= START_MS) enter(SEARCHING);
    return;
  }
  int edge = edgeSeen();
  if (edge != 2 && state != BACK_OFF && state != TURN) {
    // White under the nose: back off, then turn away from the side that saw it.
    turnDir = edge < 0 ? 1 : -1;
    enter(BACK_OFF);
  }
  long cm = distanceCm();
  if (cm < SEE_CM) lastSeen = now;
  switch (state) {
    case BACK_OFF:
      drive(-200, -200);
      if (now - since > BACK_MS) enter(TURN);
      break;
    case TURN:
      drive(200 * turnDir, -200 * turnDir);
      if (now - since > TURN_MS) enter(SEARCHING);
      break;
    case SEARCHING:
      drive(SEARCH, -SEARCH);  // spin right on the spot, sweeping the sonar round
      if (cm < SEE_CM) enter(ATTACK_ST);
      break;
    case ATTACK_ST:
      drive(ATTACK, ATTACK);
      // Not seen for HOLD_MS (it slid away sideways): search again.
      if (now - lastSeen > HOLD_MS) enter(SEARCHING);
      break;
    default:
      break;
  }
}
`;
}

export interface RaceTuning {
  base: number;
  kp: number;
  kd: number;
}

export const RACE_TUNING: RaceTuning = { base: 230, kp: 70, kd: 160 };

/**
 * Line race starter: the 5-eye PD follower at race speed, slowing in bends. The lap is timed
 * from the world (the grader's lapTime rule), so the sketch only drives.
 */
export function raceSketch(o: Partial<RaceTuning> = {}): string {
  const t = { ...RACE_TUNING, ...o };
  return `// Line race: follow the loop as fast as the line lets you. A PD controller on a 5-eye bar
// (OUT1 left on A0 ... OUT5 right on A4; HIGH over the black line). The lap clock starts
// when the robot drives through the green start gate and stops in the finish zone behind it.
${DRIVE}

const int EYES[5] = {A0, A1, A2, A3, A4};
const int BASE = ${t.base};                 // speed on a straight
const float KP = ${t.kp}, KD = ${t.kd};    // proportional and derivative gains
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
  // Slow down in bends: the bigger the error, the lower the base speed.
  int base = BASE - 25 * abs(error);
  drive(base + turn, base - turn);
  delay(10);
}
`;
}
