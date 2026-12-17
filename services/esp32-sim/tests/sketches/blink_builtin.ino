// LED_BUILTIN is the addressable RGB LED on the ESP32-S3 and C3 DevKits (GPIO48 and GPIO8 in
// the arduino-esp32 variants); the harness reports it as that GPIO.
void setup() {
  pinMode(LED_BUILTIN, OUTPUT);
}

void loop() {
  digitalWrite(LED_BUILTIN, HIGH);
  delay(300);
  digitalWrite(LED_BUILTIN, LOW);
  delay(300);
}
