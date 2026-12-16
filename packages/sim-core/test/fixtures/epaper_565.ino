// E-paper: the 5.65" 600x448 seven-colour ACeP module on hardware SPI. Draws one bar of each
// colour, two pixels per byte, straight to the controller (no frame buffer).
#include <SPI.h>

const int CS = 10, DC = 9, RST = 8, BUSY = 7;
const int W = 600, H = 448;
// Colour codes: 0 black, 1 white, 2 green, 3 blue, 4 red, 5 yellow, 6 orange.

void waitBusy() {
  while (digitalRead(BUSY) == LOW) {} // BUSY_N is LOW while the controller works
}

void command(uint8_t c) {
  digitalWrite(DC, LOW);
  digitalWrite(CS, LOW);
  SPI.transfer(c);
  digitalWrite(CS, HIGH);
  digitalWrite(DC, HIGH);
}

void data(uint8_t d) {
  digitalWrite(CS, LOW);
  SPI.transfer(d);
  digitalWrite(CS, HIGH);
}

// Seven 80-pixel bars from x = 20, y = 100 to 347; white paper elsewhere.
uint8_t colourAt(int x, int y) {
  if (y < 100 || y >= 348 || x < 20 || x >= 580) return 1;
  return (x - 20) / 80;
}

void setup() {
  Serial.begin(115200);
  pinMode(CS, OUTPUT);
  pinMode(DC, OUTPUT);
  pinMode(RST, OUTPUT);
  pinMode(BUSY, INPUT);
  digitalWrite(CS, HIGH);
  SPI.begin();
  digitalWrite(RST, LOW);
  delay(10);
  digitalWrite(RST, HIGH);
  delay(10);
  waitBusy();
  command(0x00); // panel setting
  data(0xEF);
  data(0x08);
  command(0x61); // resolution 600 x 448
  data(0x02);
  data(0x58);
  data(0x01);
  data(0xC0);
  command(0x50); // VCOM and data interval: DDX 1
  data(0x37);
  command(0x10); // image data, high nibble first
  digitalWrite(CS, LOW);
  for (int y = 0; y < H; y++)
    for (int x = 0; x < W; x += 2) SPI.transfer(colourAt(x, y) << 4 | colourAt(x + 1, y));
  digitalWrite(CS, HIGH);
  command(0x04); // power on
  waitBusy();
  command(0x12); // refresh
  Serial.println("Refreshing");
  waitBusy();
  command(0x02); // power off
  waitBusy();
  Serial.println("Refreshed");
}

void loop() {}
