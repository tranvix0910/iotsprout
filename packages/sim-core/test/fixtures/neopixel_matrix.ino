// An 8x8 NeoPixel matrix on D6: LED i gets red = i, green = 255 - i, blue = 2 * i.
#include <Adafruit_NeoPixel.h>

Adafruit_NeoPixel matrix(64, 6, NEO_GRB + NEO_KHZ800);

void setup() {
  matrix.begin();
  for (byte i = 0; i < 64; i++) matrix.setPixelColor(i, matrix.Color(i, 255 - i, 2 * i));
  matrix.show();
}

void loop() {}
