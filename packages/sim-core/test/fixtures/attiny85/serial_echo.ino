// Echoes Serial (software UART, RX on PB1) in upper case.
void setup() { Serial.begin(9600); }

void loop() {
  if (Serial.available()) {
    char c = Serial.read();
    Serial.write(c >= 'a' && c <= 'z' ? c - 32 : c);
  }
}
