// Adafruit_ILI9341 on hardware SPI (MOSI D11, SCK D13), CS=10, DC=9, RST=8.
#include <Adafruit_GFX.h>
#include <Adafruit_ILI9341.h>

Adafruit_ILI9341 tft(10, 9, 8);

void setup() {
  Serial.begin(115200);
  tft.begin();
  tft.fillScreen(ILI9341_BLACK);
  tft.fillRect(10, 20, 30, 40, ILI9341_RED);
  tft.drawPixel(239, 319, ILI9341_WHITE);
  tft.drawPixel(5, 6, tft.color565(0x12, 0x34, 0x56));
  tft.setRotation(1);
  tft.drawPixel(0, 0, ILI9341_GREEN);
  tft.drawPixel(319, 0, ILI9341_BLUE);
  tft.setRotation(2);
  tft.drawPixel(1, 1, ILI9341_YELLOW);
  tft.setRotation(3);
  tft.drawPixel(1, 1, ILI9341_CYAN);
  Serial.println("ok");
}

void loop() {}
