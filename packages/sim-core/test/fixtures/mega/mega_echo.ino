// Echoes Serial2 input back in upper case.
void setup() { Serial2.begin(115200); }

void loop() {
  if (Serial2.available()) {
    char c = Serial2.read();
    Serial2.write(c >= 'a' && c <= 'z' ? c - 32 : c);
  }
}
