#include <Wire.h>

void setup() {
  Wire.begin();
  Wire.beginTransmission(0x27);
  Wire.write(0x12);
  Wire.write(0x34);
  Wire.endTransmission();

  Wire.requestFrom(0x27, 2);
  Serial.begin(115200);
  while (Wire.available()) Serial.println(Wire.read());
}

void loop() {}
