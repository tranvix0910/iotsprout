// Button on GP15 (pull-up) drives GP16; GP26 (A0) is printed; GP17 gets PWM.
void setup() {
  Serial1.begin(115200);
  pinMode(15, INPUT_PULLUP);
  pinMode(16, OUTPUT);
  analogWrite(17, 64);
}

void loop() {
  digitalWrite(16, digitalRead(15) == LOW ? HIGH : LOW);
  Serial1.println(analogRead(A0));
  delay(20);
}
