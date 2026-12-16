// Franzininho (ATtiny85): blink PB1 every 250 ms with millis(), copy the PB3 button
// (INPUT_PULLUP) to PB4, and drive PB0 HIGH while analogRead(A1 = PB2) is above 512.
void setup() {
  pinMode(PB1, OUTPUT);
  pinMode(PB4, OUTPUT);
  pinMode(PB0, OUTPUT);
  pinMode(PB3, INPUT_PULLUP);
}

void loop() {
  digitalWrite(PB1, (millis() / 250) % 2);
  digitalWrite(PB4, digitalRead(PB3));
  digitalWrite(PB0, analogRead(A1) > 512);
}
