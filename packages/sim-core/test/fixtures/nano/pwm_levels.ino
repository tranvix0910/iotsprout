// Holds each duty level for 100 ms on D9 (Timer1), D3 (Timer2) and D6 (Timer0).
const int levels[] = {0, 64, 128, 255};

void setup() {
  pinMode(9, OUTPUT);
  pinMode(3, OUTPUT);
  pinMode(6, OUTPUT);
}

void loop() {
  for (int i = 0; i < 4; i++) {
    analogWrite(9, levels[i]);
    analogWrite(3, levels[i]);
    analogWrite(6, levels[i]);
    delay(100);
  }
}
