// GPS NEO-6M on SoftwareSerial (module TX to D4) at 9600 baud, decoded with TinyGPSPlus.
#include <SoftwareSerial.h>
#include <TinyGPSPlus.h>

SoftwareSerial gpsSerial(4, 3);
TinyGPSPlus gps;

void setup() {
  Serial.begin(115200);
  gpsSerial.begin(9600);
  Serial.println("ready");
}

void loop() {
  while (gpsSerial.available()) gps.encode(gpsSerial.read());
  if (gps.location.isUpdated()) {
    char line[48];
    snprintf(line, sizeof line, "%04d-%02d-%02d %02d:%02d:%02d ", gps.date.year(), gps.date.month(),
             gps.date.day(), gps.time.hour(), gps.time.minute(), gps.time.second());
    Serial.print(line);
    Serial.print(gps.location.lat(), 6);
    Serial.print(' ');
    Serial.print(gps.location.lng(), 6);
    Serial.print(' ');
    Serial.print(gps.altitude.meters(), 1);
    Serial.print(' ');
    Serial.print(gps.speed.kmph(), 1);
    Serial.print(' ');
    Serial.print(gps.course.deg(), 1);
    Serial.print(' ');
    Serial.print(gps.satellites.value());
    Serial.print(' ');
    Serial.print(gps.passedChecksum());
    Serial.print(' ');
    Serial.println(gps.failedChecksum());
  }
}
