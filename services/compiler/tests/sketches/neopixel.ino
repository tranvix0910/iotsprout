#include <Adafruit_NeoPixel.h>

Adafruit_NeoPixel strip(8, 6, NEO_GRB + NEO_KHZ800);

void setup() { strip.begin(); }

void loop() {
  strip.fill(strip.Color(0, 150, 0));
  strip.show();
  delay(500);
}
