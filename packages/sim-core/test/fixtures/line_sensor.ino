// Three line-sensor outputs on D2, D3, D4, printed as 0/1 every 20 ms.
void setup() {
  Serial.begin(115200);
  for (int p = 2; p <= 4; p++) pinMode(p, INPUT);
}

void loop() {
  Serial.print(digitalRead(2));
  Serial.print(digitalRead(3));
  Serial.println(digitalRead(4));
  delay(20);
}
