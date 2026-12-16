// Mistake: D2 is a plain INPUT with no pull-up, so it floats while the button is up.
void setup() {
  pinMode(2, INPUT);
  pinMode(13, OUTPUT);
}

void loop() { digitalWrite(13, digitalRead(2) == LOW ? HIGH : LOW); }
