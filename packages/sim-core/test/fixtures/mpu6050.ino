#include <Adafruit_MPU6050.h>
#include <Wire.h>

Adafruit_MPU6050 mpu;

void setup() {
  Serial.begin(115200);
  if (!mpu.begin()) {
    Serial.println("no mpu");
    for (;;) {}
  }
  mpu.setAccelerometerRange(MPU6050_RANGE_8_G);
  mpu.setGyroRange(MPU6050_RANGE_250_DEG);
  Serial.println("ok");
}

void loop() {
  sensors_event_t a, g, t;
  mpu.getEvent(&a, &g, &t);
  Serial.print(a.acceleration.x, 2);
  Serial.print(' ');
  Serial.print(a.acceleration.y, 2);
  Serial.print(' ');
  Serial.print(a.acceleration.z, 2);
  Serial.print(' ');
  Serial.print(g.gyro.x, 3);
  Serial.print(' ');
  Serial.print(g.gyro.y, 3);
  Serial.print(' ');
  Serial.print(g.gyro.z, 3);
  Serial.print(' ');
  Serial.println(t.temperature, 1);
  delay(100);
}
