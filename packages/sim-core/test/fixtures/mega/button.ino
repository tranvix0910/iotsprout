// D2 is a button with the internal pull-up; D13 mirrors "pressed" (D2 low).
void setup() {
  pinMode(2, INPUT_PULLUP);
  pinMode(13, OUTPUT);
}

void loop() { digitalWrite(13, digitalRead(2) == LOW ? HIGH : LOW); }
