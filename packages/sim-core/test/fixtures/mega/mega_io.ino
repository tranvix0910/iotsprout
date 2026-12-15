// Exercises Mega-only hardware: high pins, A8–A15, Serial1–3 and Timers 3–5.
void setup() {
  Serial.begin(115200);
  Serial1.begin(9600);
  Serial2.begin(19200);
  Serial3.begin(57600);
  pinMode(53, OUTPUT);
  pinMode(22, INPUT_PULLUP);
  analogWrite(2, 64);   // Timer3 (OC3B)
  analogWrite(7, 128);  // Timer4 (OC4B)
  analogWrite(44, 192); // Timer5 (OC5C)
  Serial1.println("one");
  Serial2.println("two");
  Serial3.println("three");
}

void loop() {
  digitalWrite(53, digitalRead(22) == LOW ? HIGH : LOW);
  Serial.println(analogRead(A15));
  delay(20);
}
