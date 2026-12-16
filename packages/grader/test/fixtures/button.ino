// Correct button: D2 uses the internal pull-up; the LED on D13 is on while pressed.
void setup() {
  pinMode(2, INPUT_PULLUP);
  pinMode(13, OUTPUT);
}

void loop() { digitalWrite(13, digitalRead(2) == LOW ? HIGH : LOW); }
