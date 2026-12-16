// BMP280 on I2C (SDO to GND, address 0x76) read with the Adafruit BMP280 library.
// Prints the chip ID, then temperature, pressure and altitude in normal mode, then one
// forced-mode reading at 1x oversampling.
#include <Adafruit_BMP280.h>

Adafruit_BMP280 bmp;

void report() {
  Serial.print(bmp.readTemperature(), 2);
  Serial.print(' ');
  Serial.print(bmp.readPressure(), 1);
  Serial.print(' ');
  Serial.println(bmp.readAltitude(1013.25), 1);
}

void setup() {
  Serial.begin(115200);
  if (!bmp.begin(0x76)) {
    Serial.println("no sensor");
    while (true) {}
  }
  Serial.println(bmp.sensorID(), HEX);
  delay(100);
  report();
  while (Serial.read() != 'f') {}
  bmp.setSampling(Adafruit_BMP280::MODE_FORCED, Adafruit_BMP280::SAMPLING_X1,
                  Adafruit_BMP280::SAMPLING_X1, Adafruit_BMP280::FILTER_OFF);
  if (bmp.takeForcedMeasurement()) report();
  Serial.println("done");
}

void loop() {}
