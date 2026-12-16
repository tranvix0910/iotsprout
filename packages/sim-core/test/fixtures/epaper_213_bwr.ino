// E-paper: a 2.13" 122x250 black/white/red module (SSD16xx command set) on hardware SPI.
// Adafruit GFX draws the picture 8 rows at a time, so the Uno needs only 128 bytes for it.
#include <SPI.h>
#include <Adafruit_GFX.h>

const int CS = 10, DC = 9, RST = 8, BUSY = 7;
const int W = 122, H = 250, BAND = 8;
const bool RED = true;
GFXcanvas1 band(W, BAND);

void waitBusy() {
  while (digitalRead(BUSY) == HIGH) {}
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

void begin() {
  digitalWrite(RST, LOW);
  delay(10);
  digitalWrite(RST, HIGH);
  delay(10);
  waitBusy();
  command(0x12); // software reset
  waitBusy();
  command(0x01); // driver output: H gate lines
  data((H - 1) & 0xFF);
  data((H - 1) >> 8);
  data(0x00);
  command(0x11); // data entry: X then Y, both increasing
  data(0x03);
  command(0x44); // RAM X window, in bytes of 8 pixels
  data(0);
  data((W + 7) / 8 - 1);
  command(0x45); // RAM Y window
  data(0);
  data(0);
  data((H - 1) & 0xFF);
  data((H - 1) >> 8);
}

// Black ink (colour 0 on white 1): a border and a filled circle in the middle.
void blackLayer(int top) {
  band.fillScreen(1);
  band.drawRect(0, -top, W, H, 0);
  band.fillCircle(W / 2, H / 2 - top, min(W, H) / 4, 0);
}

// Red ink (colour 1 on 0): a 20x20 square near the top.
void redLayer(int top) {
  band.fillScreen(0);
  band.fillRect(W / 2 - 10, 20 - top, 20, 20, 1);
}

void sendRam(uint8_t ram, void (*layer)(int)) {
  command(0x4E); // address counters to the top-left corner
  data(0);
  command(0x4F);
  data(0);
  data(0);
  command(ram);
  digitalWrite(CS, LOW);
  for (int top = 0; top < H; top += BAND) {
    layer(top);
    uint8_t *buf = band.getBuffer();
    // The last band may run past the panel; the RAM window would wrap those rows to the top.
    int rows = min(BAND, H - top);
    for (int i = 0; i < (W + 7) / 8 * rows; i++) SPI.transfer(buf[i]);
  }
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
  begin();
  sendRam(0x24, blackLayer); // B/W RAM, 1 = white
  if (RED) sendRam(0x26, redLayer); // RED RAM, 1 = red
  command(0x22); // full update
  data(0xF7);
  command(0x20); // master activation
  Serial.println("Refreshing");
  waitBusy();
  Serial.println("Refreshed");
}

void loop() {}
