// 2.13" B/W/R e-paper on the Pico with Adafruit EPD: SPI0 (SCK GP18, MOSI GP19), CS GP17, DC GP20,
// RST GP21, BUSY GP22. Draws a black rectangle, a corner pixel and a red square, then refreshes.
#include <Adafruit_ThinkInk.h>

ThinkInk_213_Tricolor_RW display(20, 21, 17, -1, 22);

void setup() {
  Serial.begin(115200);
  display.begin(THINKINK_TRICOLOR);
  display.clearBuffer();
  display.fillRect(10, 20, 30, 15, EPD_BLACK);
  display.drawPixel(display.width() - 1, display.height() - 1, EPD_BLACK);
  display.fillRect(60, 40, 8, 8, EPD_RED);
  unsigned long start = millis();
  display.display();
  Serial.print("done ");
  Serial.println(millis() - start);
}

void loop() {}
