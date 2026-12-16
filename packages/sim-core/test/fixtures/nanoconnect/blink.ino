// LED_BUILTIN is D13 on the Nano RP2040 Connect, which is GPIO6 on the RP2040.
void setup() { pinMode(LED_BUILTIN, OUTPUT); }

void loop() {
  digitalWrite(LED_BUILTIN, HIGH);
  delay(100);
  digitalWrite(LED_BUILTIN, LOW);
  delay(100);
}
