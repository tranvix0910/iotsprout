// E-paper: the 7.5" 800x480 black-and-white module (UC8179) on hardware SPI. A full refresh
// draws a border and a circle; then a partial refresh fills a 64x64 square in the top-left.
// Adafruit GFX draws the picture 8 rows at a time, so the Uno needs only 800 bytes for it.
#include <SPI.h>
#include <Adafruit_GFX.h>

const int CS = 10, DC = 9, RST = 8, BUSY = 7;
const int W = 800, H = 480, BAND = 8;
GFXcanvas1 band(W, BAND);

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
  command(0x00); // panel setting: KW mode, scan up (top line first), shift right
  data(0x1F);
  command(0x61); // resolution 800 x 480
  data(0x03);
  data(0x20);
  data(0x01);
  data(0xE0);
  command(0x50); // VCOM and data interval: copy NEW to OLD after refresh, DDX 01 (0 = black)
  data(0x39);
  data(0x07);
  command(0x04); // power on
  waitBusy();
  command(0x10); // OLD image: blank
  digitalWrite(CS, LOW);
  for (long i = 0; i < (long)W / 8 * H; i++) SPI.transfer(0xFF);
  digitalWrite(CS, HIGH);
  command(0x13); // NEW image, 1 = white
  digitalWrite(CS, LOW);
  for (int top = 0; top < H; top += BAND) {
    band.fillScreen(1);
    band.drawRect(0, -top, W, H, 0);
    band.fillCircle(W / 2, H / 2 - top, 120, 0);
    uint8_t *buf = band.getBuffer();
    for (int i = 0; i < W / 8 * BAND; i++) SPI.transfer(buf[i]);
  }
  digitalWrite(CS, HIGH);
  command(0x12); // full refresh
  Serial.println("Refreshing");
  waitBusy();
  Serial.println("Refreshed");
  command(0x91); // partial in
  command(0x90); // window: x 0-63, y 0-63, gates inside only
  data(0);
  data(0);
  data(0);
  data(63);
  data(0);
  data(0);
  data(0);
  data(63);
  data(0x01);
  command(0x13);
  digitalWrite(CS, LOW);
  for (int i = 0; i < 8 * 64; i++) SPI.transfer(0x00);
  digitalWrite(CS, HIGH);
  command(0x12); // partial refresh
  waitBusy();
  command(0x92); // partial out
  Serial.println("Partial");
}

void loop() {}
