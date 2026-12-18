// QMC5883L compass: raw registers over Wire, heading = atan2(Y, X) in degrees.
#include <Wire.h>

const byte QMC = 0x0D;

void writeReg(byte reg, byte value) {
  Wire.beginTransmission(QMC);
  Wire.write(reg);
  Wire.write(value);
  Wire.endTransmission();
}

void setup() {
  Serial.begin(115200);
  Wire.begin();
  writeReg(0x0B, 0x01); // SET/RESET period, as the datasheet recommends
  writeReg(0x09, 0x1D); // continuous, 200 Hz, 8 G, OSR 512
  Wire.beginTransmission(QMC);
  Wire.write(0x0D);
  Wire.endTransmission();
  Wire.requestFrom(QMC, (byte)1);
  Serial.print("id ");
  Serial.println(Wire.read(), HEX);
}

void loop() {
  Wire.beginTransmission(QMC);
  Wire.write(0x00);
  Wire.endTransmission();
  Wire.requestFrom(QMC, (byte)6);
  int x = Wire.read() | (Wire.read() << 8);
  int y = Wire.read() | (Wire.read() << 8);
  int z = Wire.read() | (Wire.read() << 8);
  float heading = atan2(y, x) * 180.0 / PI;
  if (heading < 0) heading += 360;
  Serial.print(x);
  Serial.print(' ');
  Serial.print(y);
  Serial.print(' ');
  Serial.print(z);
  Serial.print(' ');
  Serial.println(heading, 1);
  delay(50);
}
