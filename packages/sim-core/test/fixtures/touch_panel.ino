// 4-wire touch panel: X+ A0, Y+ A1, X- D8, Y- D9. Prints the raw X and Y readings every 50 ms.
int readAxis(int high, int low, int sense, int other) {
  pinMode(other, INPUT);
  pinMode(sense, INPUT);
  pinMode(high, OUTPUT);
  pinMode(low, OUTPUT);
  digitalWrite(high, HIGH);
  digitalWrite(low, LOW);
  delayMicroseconds(20);
  return analogRead(sense);
}

void setup() { Serial.begin(115200); }

void loop() {
  int x = readAxis(A0, 8, A1, 9);
  int y = readAxis(A1, 9, A0, 8);
  Serial.print(x);
  Serial.print(" ");
  Serial.println(y);
  delay(50);
}
