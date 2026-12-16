// Serial is the ATmega32U4's own USB port: wait for the host to open it, then echo upper-case.
void setup() {
  Serial.begin(115200);
  while (!Serial) {}
  Serial.println("Hello, IoTSprout!");
  Serial1.begin(9600);
  Serial1.println("Hello, UART!");
}

void loop() {
  if (Serial.available()) {
    char c = Serial.read();
    Serial.write(c >= 'a' && c <= 'z' ? c - 32 : c);
  }
}
