// MPU6050 tilt: pitch (nose up positive, module X forward, Z up) from the accelerometer,
// atan2(ax, sqrt(ay^2 + az^2)), averaged over 20 samples. Raw registers over Wire.
#include <Wire.h>

const byte MPU = 0x68;

void setup() {
  Serial.begin(115200);
  Wire.begin();
  Wire.beginTransmission(MPU);
  Wire.write(0x6B);
  Wire.write(0); // wake up
  Wire.endTransmission();
}

void loop() {
  float sum = 0, gyro = 0;
  for (int i = 0; i < 20; i++) {
    Wire.beginTransmission(MPU);
    Wire.write(0x3B);
    Wire.endTransmission(false);
    Wire.requestFrom(MPU, (byte)14);
    int ax = Wire.read() << 8 | Wire.read();
    int ay = Wire.read() << 8 | Wire.read();
    int az = Wire.read() << 8 | Wire.read();
    Wire.read(); Wire.read();
    Wire.read(); Wire.read();
    int gy = Wire.read() << 8 | Wire.read();
    Wire.read(); Wire.read();
    sum += atan2((float)ax, sqrt((float)ay * ay + (float)az * az)) * 180 / PI;
    gyro += gy / 131.0;
    delay(2);
  }
  Serial.print(sum / 20, 2);
  Serial.print(' ');
  Serial.println(gyro / 20, 2);
}
