#include <SPI.h>

const uint8_t out[] = {0xA1, 0xB2, 0xC3};

void setup() {
  Serial.begin(115200);
  SPI.begin();
  for (uint8_t i = 0; i < 3; i++) Serial.println(SPI.transfer(out[i]));
}

void loop() {}
