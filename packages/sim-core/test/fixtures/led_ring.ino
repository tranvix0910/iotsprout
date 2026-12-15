// 16-pixel NeoPixel ring on D2 (Adafruit NeoPixel, GRB at 800 kHz).
#include <Adafruit_NeoPixel.h>

Adafruit_NeoPixel ring(16, 2, NEO_GRB + NEO_KHZ800);

void setup() {
  ring.begin();
  for (int i = 0; i < 16; i++) ring.setPixelColor(i, ring.Color(i * 16, 255 - i * 16, i));
  ring.show();
}

void loop() {}
