// INA219 current monitor with the Adafruit INA219 library (32 V, 2 A calibration).
#include <Wire.h>
#include <Adafruit_INA219.h>

Adafruit_INA219 ina;

void setup() {
  Serial.begin(115200);
  if (!ina.begin()) {
    Serial.println("no sensor");
    for (;;) {}
  }
  Serial.println("ok");
}

void loop() {
  Serial.print(ina.getBusVoltage_V(), 3);
  Serial.print(' ');
  Serial.print(ina.getShuntVoltage_mV(), 2);
  Serial.print(' ');
  Serial.print(ina.getCurrent_mA(), 1);
  Serial.print(' ');
  Serial.println(ina.getPower_mW(), 0);
  delay(100);
}
