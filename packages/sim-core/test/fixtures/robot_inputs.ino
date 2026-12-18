// Robot inputs: IR obstacle module on D2, limit switch on D3, encoder A/B on D4/D5 (counted in
// loop), QTR-8RC sensors 1-8 on D6-D13 (read by timing, like QTRSensors does).
const int OBSTACLE = 2;
const int LIMIT = 3;
const int ENC_A = 4;
const int ENC_B = 5;
const int QTR[8] = {6, 7, 8, 9, 10, 11, 12, 13};
long ticks = 0;
int lastA = 0;

void readQtr(unsigned int *t) {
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
  unsigned long now;
  while ((now = micros() - start) < 3000) {
    for (int i = 0; i < 8; i++)
      if (t[i] == 3000 && digitalRead(QTR[i]) == LOW) t[i] = now;
  }
}

void setup() {
  Serial.begin(115200);
  pinMode(OBSTACLE, INPUT);
  pinMode(LIMIT, INPUT_PULLUP);
  pinMode(ENC_A, INPUT);
  pinMode(ENC_B, INPUT);
  lastA = digitalRead(ENC_A);
}

void loop() {
  unsigned long until = millis() + 50;
  while (millis() < until) {
    int a = digitalRead(ENC_A);
    if (a != lastA) {
      ticks += (a == digitalRead(ENC_B)) ? -1 : 1;
      lastA = a;
    }
  }
  unsigned int t[8];
  readQtr(t);
  Serial.print(digitalRead(OBSTACLE) == LOW ? "obstacle" : "clear");
  Serial.print(' ');
  Serial.print(digitalRead(LIMIT) == LOW ? "pressed" : "open");
  Serial.print(' ');
  Serial.print(ticks);
  for (int i = 0; i < 8; i++) {
    Serial.print(' ');
    Serial.print(t[i]);
  }
  Serial.println();
}
