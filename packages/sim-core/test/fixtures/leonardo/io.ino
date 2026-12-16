// Leonardo pin map: D2 (PD1) with INPUT_PULLUP lights D13 (PC7) when pressed, A0 (PF7, ADC7)
// and A6 (D4, PD4, ADC8 through MUX5) are printed, and D9 (OC1A on PB5) runs PWM at 128.
void setup() {
  Serial.begin(115200);
  pinMode(13, OUTPUT);
  pinMode(2, INPUT_PULLUP);
  analogWrite(9, 128);
}

void loop() {
  digitalWrite(13, !digitalRead(2));
  if (Serial) {
    Serial.print(analogRead(A0));
    Serial.print(' ');
    Serial.println(analogRead(A6));
  }
  delay(10);
}
