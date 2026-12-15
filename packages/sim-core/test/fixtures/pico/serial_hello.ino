// Serial is USB CDC on Arduino-Pico; Serial1 is UART0 on GP0/GP1.
void setup() {
  Serial.begin(115200);
  while (!Serial) delay(1);
  Serial.println("Hello, Pico!");
  Serial1.begin(115200);
  Serial1.println("Hello, UART!");
}

void loop() {
  if (Serial.available()) {
    char c = Serial.read();
    Serial.write(c >= 'a' && c <= 'z' ? c - 32 : c);
  }
}
