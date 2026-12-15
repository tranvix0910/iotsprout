// Mistake: forgets pinMode, so digitalWrite only toggles the internal pull-up.
void setup() {}

void loop() {
  digitalWrite(13, HIGH);
  delay(500);
  digitalWrite(13, LOW);
  delay(500);
}
