// MS5837-30BA depth sensor with the Blue Robotics library: pressure, temperature and depth.
#include <Wire.h>
#include "MS5837.h"

MS5837 sensor;

void setup() {
  Serial.begin(115200);
  Wire.begin();
  if (!sensor.init()) {
    Serial.println("no sensor");
    for (;;) {}
  }
  sensor.setModel(MS5837::MS5837_30BA);
  sensor.setFluidDensity(1029); // sea water
  Serial.println("ok");
}

void loop() {
  sensor.read();
  Serial.print(sensor.pressure(), 1);
  Serial.print(' ');
  Serial.print(sensor.temperature(), 2);
  Serial.print(' ');
  Serial.println(sensor.depth(), 2);
  delay(100);
}
