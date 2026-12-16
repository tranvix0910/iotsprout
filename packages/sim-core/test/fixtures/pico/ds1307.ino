// DS1307 on the Pico's Wire (GP4 SDA, GP5 SCL), read with RTClib.
// DS1307 over I2C with RTClib: report the clock, set it, use RAM and the 1 Hz SQW output.
#include <RTClib.h>

RTC_DS1307 rtc;

void print(const DateTime &t) {
  char buf[] = "YYYY-MM-DD hh:mm:ss";
  Serial.print(t.toString(buf));
  Serial.print(' ');
  Serial.println(t.dayOfTheWeek());
}

void setup() {
  Serial.begin(115200);
  while (!Serial) delay(1);
  if (!rtc.begin()) {
    Serial.println("no rtc");
    return;
  }
  Serial.println(rtc.isrunning() ? "running" : "halted");
  print(rtc.now());
  rtc.adjust(DateTime(2026, 12, 31, 23, 59, 58));
  rtc.writenvram(5, 42);
  Serial.println(rtc.readnvram(5));
  rtc.writeSqwPinMode(DS1307_SquareWave1HZ);
}

void loop() {
  delay(1000);
  print(rtc.now());
}
