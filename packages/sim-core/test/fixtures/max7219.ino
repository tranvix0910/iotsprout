// MAX7219 fixture: LedControl on DIN 12, CLK 11, CS 10, two chained matrices. Draws a
// diagonal on module 0 and the top row on module 1, then dims and shuts module 1 down.
#include <LedControl.h>

LedControl lc(12, 11, 10, 2);

void setup() {
  Serial.begin(9600);
  for (int m = 0; m < 2; m++) {
    lc.shutdown(m, false);
    lc.setIntensity(m, 8);
    lc.clearDisplay(m);
  }
  for (int i = 0; i < 8; i++) lc.setLed(0, i, i, true);
  lc.setRow(1, 0, 0xFF);
  Serial.println("drawn");
  delay(200);
  lc.setIntensity(1, 2);
  lc.shutdown(1, true);
  Serial.println("module 1 off");
}

void loop() {}
