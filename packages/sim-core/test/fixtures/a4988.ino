// A4988 stepper driver: STEP D3, DIR D4, ENABLE D5, MS1 D6, MS2 D7, MS3 D8, SLEEP D9, RESET D10.
// Each phase waits for a character on Serial, so the test can check the motor in between.
const int STEP = 3, DIR = 4, EN = 5, MS1 = 6, MS2 = 7, MS3 = 8, SLP = 9, RST = 10;

void steps(int n) {
  for (int i = 0; i < n; i++) {
    digitalWrite(STEP, HIGH);
    delayMicroseconds(200);
    digitalWrite(STEP, LOW);
    delayMicroseconds(200);
  }
}

void mode(int a, int b, int c) {
  digitalWrite(MS1, a);
  digitalWrite(MS2, b);
  digitalWrite(MS3, c);
}

void phase(const char *name) {
  Serial.println(name);
  while (Serial.read() < 0) {}
}

void setup() {
  Serial.begin(115200);
  for (int p = 3; p <= 10; p++) pinMode(p, OUTPUT);
  digitalWrite(EN, LOW);
  digitalWrite(SLP, HIGH);
  digitalWrite(RST, HIGH);
  delay(2);
  mode(0, 0, 0);  // full step
  digitalWrite(DIR, HIGH);
  steps(200);
  phase("full");
  mode(0, 1, 0);  // quarter step
  digitalWrite(DIR, LOW);
  steps(100);
  phase("quarter");
  digitalWrite(EN, HIGH);  // outputs off: the translator still counts
  digitalWrite(DIR, HIGH);
  steps(50);
  phase("disabled");
  digitalWrite(EN, LOW);
  phase("enabled");
  digitalWrite(SLP, LOW);  // asleep: STEP is ignored
  steps(10);
  digitalWrite(SLP, HIGH);
  delay(2);
  phase("slept");
  mode(1, 1, 1);  // sixteenth step
  steps(16);
  phase("sixteenth");
  digitalWrite(RST, LOW);  // translator back to Home
  delayMicroseconds(10);
  digitalWrite(RST, HIGH);
  phase("reset");
  mode(0, 0, 0);
  steps(1);
  phase("done");
}

void loop() {}
