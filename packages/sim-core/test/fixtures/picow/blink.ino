// LED_BUILTIN on the Pico W is the WiFi chip's GPIO 0, which the simulator does not have;
// the core then falls back to GP25, so this blinks GP25.
void setup() { pinMode(LED_BUILTIN, OUTPUT); }

void loop() {
  digitalWrite(LED_BUILTIN, HIGH);
  delay(100);
  digitalWrite(LED_BUILTIN, LOW);
  delay(100);
}
