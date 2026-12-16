// DS3231: print the time and temperature each second, and report alarm 1 (5 s after start)
// when INT/SQW on D2 goes LOW.
#include <RTClib.h>

RTC_DS3231 rtc;

void print2(int n) {
  if (n < 10) Serial.print('0');
  Serial.print(n);
}

void setup() {
  Serial.begin(115200);
  pinMode(2, INPUT_PULLUP);
  if (!rtc.begin()) {
    Serial.println("no RTC");
    for (;;) {}
  }
  if (rtc.lostPower()) rtc.adjust(DateTime(2026, 1, 1, 0, 0, 0));
  rtc.disable32K();
  rtc.clearAlarm(1);
  rtc.clearAlarm(2);
  rtc.disableAlarm(2);
  rtc.writeSqwPinMode(DS3231_OFF);
  rtc.setAlarm1(rtc.now() + TimeSpan(5), DS3231_A1_Second);
  Serial.println("ready");
}

void loop() {
  static uint8_t last = 60;
  DateTime now = rtc.now();
  if (now.second() != last) {
    last = now.second();
    print2(now.hour());
    Serial.print(':');
    print2(now.minute());
    Serial.print(':');
    print2(now.second());
    Serial.print(" T=");
    Serial.println(rtc.getTemperature(), 2);
  }
  if (digitalRead(2) == LOW) {
    Serial.println("Alarm!");
    rtc.clearAlarm(1);
  }
  delay(50);
}
