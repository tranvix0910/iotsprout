// RPLIDAR A1 on the Mega's Serial1 (TX1 D18 to the lidar's RX, RX1 D19 to its TX), 115200 baud.
// Asks for health, starts a scan and prints the distance nearest 0, 90, 180 and 270 degrees
// after each full turn.
float nearest[4];
float best[4];

void request(byte cmd) {
  Serial1.write(0xA5);
  Serial1.write(cmd);
}

bool readBytes(byte *buf, int n) {
  unsigned long t = millis();
  for (int i = 0; i < n;) {
    if (Serial1.available()) buf[i++] = Serial1.read();
    else if (millis() - t > 500) return false;
  }
  return true;
}

void setup() {
  Serial.begin(115200);
  Serial1.begin(115200);
  delay(10);
  request(0x52); // GET_HEALTH
  byte d[10];
  if (!readBytes(d, 10) || d[0] != 0xA5 || d[1] != 0x5A) {
    Serial.println("no lidar");
    for (;;) {}
  }
  Serial.print("health ");
  Serial.println(d[7]);
  request(0x20); // SCAN
  readBytes(d, 7);
  for (int i = 0; i < 4; i++) best[i] = 99;
}

void loop() {
  byte s[5];
  if (!readBytes(s, 5)) return;
  bool start = s[0] & 1;
  if (start == ((s[0] >> 1) & 1) || !(s[1] & 1)) return; // out of sync
  float angle = ((s[1] >> 1) | (s[2] << 7)) / 64.0;
  float mm = (s[3] | (s[4] << 8)) / 4.0;
  if (start) {
    for (int i = 0; i < 4; i++) {
      Serial.print(best[i] * 1000, 0);
      Serial.print(i < 3 ? ' ' : '\n');
      best[i] = 99;
    }
  }
  for (int i = 0; i < 4; i++) {
    float diff = fabs(angle - i * 90.0);
    if (diff > 180) diff = 360 - diff;
    if (diff < 2 && mm > 0) best[i] = min(best[i], mm / 1000);
  }
}
