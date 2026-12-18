// VL53L0X time-of-flight sensor with the Pololu VL53L0X library: single-shot readings in mm.
#include <Wire.h>
#include <VL53L0X.h>

VL53L0X tof;

void setup() {
  Serial.begin(115200);
  Wire.begin();
  tof.setTimeout(500);
  if (!tof.init()) {
    Serial.println("no sensor");
    for (;;) {}
  }
  Serial.println("ok");
}

void loop() {
  uint16_t mm = tof.readRangeSingleMillimeters();
  if (tof.timeoutOccurred()) Serial.println("timeout");
  else Serial.println(mm);
}
