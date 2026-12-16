// SevSeg on a 4-digit common-cathode display: segments A..G, DP on D2..D9 (through resistors),
// digits DIG1..DIG4 on D10..D13. Shows "12.34" by multiplexing one digit at a time.
#include <SevSeg.h>

SevSeg display;

void setup() {
  byte digits[] = {10, 11, 12, 13};
  byte segments[] = {2, 3, 4, 5, 6, 7, 8, 9};
  display.begin(COMMON_CATHODE, 4, digits, segments, true);
  display.setNumber(1234, 2);
}

void loop() { display.refreshDisplay(); }
