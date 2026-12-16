// ILI9341 on SPI0 (GP18 SCK, GP19 MOSI): CS GP17, D/C GP20, RST GP21.
#include <Adafruit_GFX.h>
#include <Adafruit_ILI9341.h>

Adafruit_ILI9341 tft(17, 20, 21);

void setup() {
  Serial.begin(115200);
  while (!Serial) delay(1);
  tft.begin();
  tft.fillScreen(ILI9341_BLACK);
  tft.fillRect(10, 20, 30, 40, ILI9341_RED);
  Serial.println("ok");
}

void loop() {}
