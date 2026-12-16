// DS3231 RTC with RTClib. SQW/INT is wired to D2 (open drain, so INPUT_PULLUP).
// Sets the clock just before New Year, fires alarm 1 on a seconds match, then switches the
// SQW pin to a 1 Hz square wave.
#include <RTClib.h>

RTC_DS3231 rtc;
uint8_t last = 255;
bool squareWave = false;

void setup() {
  Serial.begin(115200);
  pinMode(2, INPUT_PULLUP);
  if (!rtc.begin()) {
    Serial.println("no rtc");
    while (true) {}
  }
  Serial.println(rtc.lostPower() ? "lost power" : "ok");
  rtc.adjust(DateTime(2026, 12, 31, 23, 59, 58));
  Serial.println(rtc.lostPower() ? "lost power" : "ok");
  rtc.disable32K();
  rtc.clearAlarm(1);
  rtc.clearAlarm(2);
  rtc.disableAlarm(2);
  rtc.writeSqwPinMode(DS3231_OFF);
  rtc.setAlarm1(DateTime(2027, 1, 1, 0, 0, 1), DS3231_A1_Second);
  Serial.println(rtc.getTemperature(), 2);
}

void loop() {
  DateTime now = rtc.now();
  if (now.second() == last) return;
  last = now.second();
  char line[40];
  snprintf(line, sizeof line, "%04d-%02d-%02d %02d:%02d:%02d %d %d %d", now.year(), now.month(),
           now.day(), now.hour(), now.minute(), now.second(), now.dayOfTheWeek(),
           rtc.alarmFired(1), digitalRead(2));
  Serial.println(line);
  if (rtc.alarmFired(1)) {
    rtc.clearAlarm(1);
    Serial.println(digitalRead(2));
  }
  if (!squareWave && now.second() == 2) {
    squareWave = true;
    rtc.writeSqwPinMode(DS3231_SquareWave1Hz);
  }
}
