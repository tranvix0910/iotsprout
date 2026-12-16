// ATTinyCore's Serial is a software UART: TX on PB0 (AIN0), RX on PB1 (AIN1).
void setup() {
  Serial.begin(9600);
  Serial.println("Hello, ATtiny!");
}

void loop() {
  delay(200);
  Serial.println(millis() / 200);
}
