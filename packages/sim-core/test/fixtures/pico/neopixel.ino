#include <Adafruit_NeoPixel.h>

Adafruit_NeoPixel strip(4, 2, NEO_GRB + NEO_KHZ800);

void setup() {
  strip.begin();
  strip.setPixelColor(0, strip.Color(255, 0, 0));
  strip.setPixelColor(1, strip.Color(0, 255, 0));
  strip.setPixelColor(2, strip.Color(0, 0, 255));
  strip.setPixelColor(3, strip.Color(0x12, 0x34, 0x56));
  strip.show();
  delay(20);
  strip.setPixelColor(0, strip.Color(1, 2, 3));
  strip.show();
}

void loop() {}
