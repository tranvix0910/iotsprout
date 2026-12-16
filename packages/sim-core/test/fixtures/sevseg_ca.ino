// SevSeg on a 4-digit common-anode display, same wiring as sevseg_cc. Shows "Ab-8".
#include <SevSeg.h>

SevSeg display;

void setup() {
  byte digits[] = {10, 11, 12, 13};
  byte segments[] = {2, 3, 4, 5, 6, 7, 8, 9};
  display.begin(COMMON_ANODE, 4, digits, segments, true);
  display.setChars("Ab-8");
}

void loop() { display.refreshDisplay(); }
