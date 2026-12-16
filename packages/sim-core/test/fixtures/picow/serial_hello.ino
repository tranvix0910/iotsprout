// Serial is USB CDC on Arduino-Pico, as on the Pico.
void setup() {
  Serial.begin(115200);
  while (!Serial) delay(1);
  Serial.println("Hello, Pico W!");
}

void loop() {
  if (Serial.available()) {
    char c = Serial.read();
    Serial.write(c >= 'a' && c <= 'z' ? c - 32 : c);
  }
}
