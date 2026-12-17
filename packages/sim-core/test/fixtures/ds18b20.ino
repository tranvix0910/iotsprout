// Two DS18B20s on D2: find them, set the second to 9-bit, then read both by address and
// with SKIP ROM. Prints the ROM codes, resolutions, the conversion time and temperatures.
#include <OneWire.h>
#include <DallasTemperature.h>

OneWire wire(2);
DallasTemperature sensors(&wire);
DeviceAddress a, b;

void printAddress(const DeviceAddress d) {
  for (int i = 0; i < 8; i++) {
    if (d[i] < 16) Serial.print('0');
    Serial.print(d[i], HEX);
  }
}

void setup() {
  Serial.begin(115200);
  sensors.begin();
  Serial.print("count=");
  Serial.println(sensors.getDeviceCount());
  if (!sensors.getAddress(a, 0) || !sensors.getAddress(b, 1)) {
    Serial.println("no sensors");
    return;
  }
  printAddress(a);
  Serial.print(' ');
  printAddress(b);
  Serial.println();
  sensors.setResolution(b, 9);
  Serial.print("res=");
  Serial.print(sensors.getResolution(a));
  Serial.print(',');
  Serial.println(sensors.getResolution(b));
  Serial.print("parasite=");
  Serial.println(sensors.isParasitePowerMode());
}

void loop() {
  unsigned long start = millis();
  sensors.requestTemperatures();
  unsigned long took = millis() - start;
  Serial.print("ms=");
  Serial.print(took);
  Serial.print(" a=");
  Serial.print(sensors.getTempC(a), 4);
  Serial.print(" b=");
  Serial.print(sensors.getTempC(b), 4);
  Serial.print(" i0=");
  Serial.println(sensors.getTempCByIndex(0), 4);
  delay(100);
}
