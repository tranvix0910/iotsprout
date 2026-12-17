// VL53L1X long-range time-of-flight sensor with the Pololu VL53L1X library, continuous ranging.
#include <Wire.h>
#include <VL53L1X.h>

VL53L1X tof;

void setup() {
  Serial.begin(115200);
  Wire.begin();
  tof.setTimeout(500);
  if (!tof.init()) {
    Serial.println("no sensor");
    for (;;) {}
  }
  tof.setDistanceMode(VL53L1X::Long);
  tof.setMeasurementTimingBudget(50000);
  tof.startContinuous(50);
  Serial.println("ok");
}

void loop() {
  uint16_t mm = tof.read();
  Serial.print(mm);
  Serial.print(' ');
  Serial.println(VL53L1X::rangeStatusToString(tof.ranging_data.range_status));
}
