// HMC5883L compass: raw registers over Wire. Data comes in the order X, Z, Y, MSB first.
#include <Wire.h>

const byte HMC = 0x1E;

void setup() {
  Serial.begin(115200);
  Wire.begin();
  Wire.beginTransmission(HMC);
  Wire.write(0x00);
  Wire.write(0x70); // 8 samples averaged, 15 Hz
  Wire.write(0x20); // gain 1090 LSB/G
  Wire.write(0x00); // continuous measurement
  Wire.endTransmission();
  Wire.beginTransmission(HMC);
  Wire.write(10);
  Wire.endTransmission();
  Wire.requestFrom(HMC, (byte)3);
  Serial.print("id ");
  while (Wire.available()) Serial.write(Wire.read());
  Serial.println();
  delay(70);
}

void loop() {
  Wire.beginTransmission(HMC);
  Wire.write(0x03);
  Wire.endTransmission();
  Wire.requestFrom(HMC, (byte)6);
  int x = (Wire.read() << 8) | Wire.read();
  int z = (Wire.read() << 8) | Wire.read();
  int y = (Wire.read() << 8) | Wire.read();
  float heading = atan2(y, x) * 180.0 / PI;
  if (heading < 0) heading += 360;
  Serial.print(x);
  Serial.print(' ');
  Serial.print(y);
  Serial.print(' ');
  Serial.print(z);
  Serial.print(' ');
  Serial.println(heading, 1);
  delay(70);
}
