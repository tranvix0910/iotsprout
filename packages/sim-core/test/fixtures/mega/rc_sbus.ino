// RC receiver SBUS (uninverted pad) on the Mega's Serial1 (RX1, D19): 100000 baud 8E2,
// 25-byte frames starting with 0x0F. Prints channels 1-4 in microseconds and the failsafe flag.
byte frame[25];
byte n = 0;

void setup() {
  Serial.begin(115200);
  Serial1.begin(100000, SERIAL_8E2);
}

void loop() {
  while (Serial1.available()) {
    byte b = Serial1.read();
    if (n == 0 && b != 0x0F) continue;
    frame[n++] = b;
    if (n < 25) continue;
    n = 0;
    if (frame[24] != 0x00) continue;
    unsigned int c[4];
    c[0] = (frame[1] | frame[2] << 8) & 0x7FF;
    c[1] = (frame[2] >> 3 | frame[3] << 5) & 0x7FF;
    c[2] = (frame[3] >> 6 | frame[4] << 2 | frame[5] << 10) & 0x7FF;
    c[3] = (frame[5] >> 1 | frame[6] << 7) & 0x7FF;
    static unsigned long printed = 0;
    if (millis() - printed < 100) continue;
    printed = millis();
    for (int i = 0; i < 4; i++) {
      Serial.print(((long)c[i] - 992) * 5 / 8 + 1500);
      Serial.print(' ');
    }
    Serial.println(frame[23] & 0x08 ? "failsafe" : "ok");
  }
}
