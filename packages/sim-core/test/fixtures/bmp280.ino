// BMP280 on I2C at 0x76 (SDO low), normal mode: print temperature and pressure twice a second.
#include <Wire.h>
#include <Adafruit_BMP280.h>

Adafruit_BMP280 bmp;

void setup() {
  Serial.begin(115200);
  if (!bmp.begin(0x76)) {
    Serial.println("no sensor");
    for (;;) {}
  }
  Serial.println("ok");
}

void loop() {
  Serial.print("T=");
  Serial.print(bmp.readTemperature(), 2);
  Serial.print(" P=");
  Serial.println(bmp.readPressure() / 100.0, 2);
  delay(500);
}
