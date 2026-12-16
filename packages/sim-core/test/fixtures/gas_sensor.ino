// MQ-2 gas sensor module: AOUT on A0, DOUT on D2 (LOW when gas is above the threshold).
void setup() {
  Serial.begin(115200);
  pinMode(2, INPUT);
}

void loop() {
  Serial.print(analogRead(A0));
  Serial.print(' ');
  Serial.println(digitalRead(2) == LOW ? "GAS" : "ok");
  delay(50);
}
