// BMP280 on hardware SPI (CSB on D10), one forced measurement each second.
#include <SPI.h>
#include <Adafruit_BMP280.h>

Adafruit_BMP280 bmp(10);

void setup() {
  Serial.begin(115200);
  if (!bmp.begin()) {
    Serial.println("no sensor");
    for (;;) {}
  }
  bmp.setSampling(Adafruit_BMP280::MODE_FORCED, Adafruit_BMP280::SAMPLING_X2,
                  Adafruit_BMP280::SAMPLING_X16, Adafruit_BMP280::FILTER_OFF,
                  Adafruit_BMP280::STANDBY_MS_1);
  Serial.println("ok");
}

void loop() {
  if (bmp.takeForcedMeasurement()) {
    Serial.print("T=");
    Serial.print(bmp.readTemperature(), 2);
    Serial.print(" P=");
    Serial.println(bmp.readPressure() / 100.0, 2);
  } else {
    Serial.println("failed");
  }
  delay(1000);
}
