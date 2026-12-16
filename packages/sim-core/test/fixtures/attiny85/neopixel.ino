// Four NeoPixels on PB2 of the Franzininho (Adafruit NeoPixel, GRB at 800 kHz).
#include <Adafruit_NeoPixel.h>

Adafruit_NeoPixel strip(4, PB2, NEO_GRB + NEO_KHZ800);

void setup() {
  strip.begin();
  strip.setPixelColor(0, strip.Color(255, 0, 0));
  strip.setPixelColor(1, strip.Color(0, 255, 0));
  strip.setPixelColor(2, strip.Color(0, 0, 255));
  strip.setPixelColor(3, strip.Color(0x12, 0x34, 0x56));
  strip.show();
}

void loop() {}
