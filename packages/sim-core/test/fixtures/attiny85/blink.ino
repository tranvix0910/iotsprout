// The Franzininho's LED is on PB1.
void setup() { pinMode(PB1, OUTPUT); }

void loop() {
  digitalWrite(PB1, HIGH);
  delay(100);
  digitalWrite(PB1, LOW);
  delay(100);
}
