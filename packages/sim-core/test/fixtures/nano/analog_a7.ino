// A6 and A7 are analog-only on the Nano.
void setup() { Serial.begin(115200); }

void loop() {
  Serial.print(analogRead(A6));
  Serial.print(' ');
  Serial.println(analogRead(A7));
  delay(20);
}
