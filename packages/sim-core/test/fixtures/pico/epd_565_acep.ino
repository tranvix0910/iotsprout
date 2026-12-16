// 5.65" 7-colour ACeP e-paper on the Pico with Adafruit EPD: SPI0 (SCK GP18, MOSI GP19), CS GP17,
// DC GP20, RST GP21, BUSY GP22. Draws one 20x10 bar of each of the seven colours, then refreshes.
#include <Adafruit_EPD.h>

Adafruit_ACEP display(600, 448, 20, 21, 17, -1, 22);

void setup() {
  Serial.begin(115200);
  display.begin();
  display.clearBuffer();
  for (uint8_t c = ACEP_COLOR_BLACK; c <= ACEP_COLOR_ORANGE; c++)
    display.fillRect(10 + 30 * c, 20, 20, 10, c);
  unsigned long start = millis();
  display.display();
  Serial.print("done ");
  Serial.println(millis() - start);
}

void loop() {}
