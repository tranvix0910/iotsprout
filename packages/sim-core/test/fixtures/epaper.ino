// E-paper: a 2.9" black-and-white module (SSD1680, Waveshare V2 command set) on hardware SPI.
// Adafruit GFX draws the picture 8 rows at a time, so the Uno needs only 128 bytes for it.
#include <SPI.h>
#include <Adafruit_GFX.h>

const int CS = 10, DC = 9, RST = 8, BUSY = 7;
const int W = 128, H = 296, BAND = 8;
GFXcanvas1 band(W, BAND);
int refreshes = 0;

void waitBusy() {
  while (digitalRead(BUSY) == HIGH) {}
}

void command(uint8_t c) {
  digitalWrite(DC, LOW);
  digitalWrite(CS, LOW);
  SPI.transfer(c);
  digitalWrite(CS, HIGH);
}

void data(uint8_t d) {
  digitalWrite(DC, HIGH);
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
  command(0x01); // driver output: 296 gate lines
  data((H - 1) & 0xFF);
  data((H - 1) >> 8);
  data(0x00);
  command(0x11); // data entry: X then Y, both increasing
  data(0x03);
  command(0x44); // RAM X window, in bytes
  data(0);
  data(W / 8 - 1);
  command(0x45); // RAM Y window
  data(0);
  data(0);
  data((H - 1) & 0xFF);
  data((H - 1) >> 8);
  command(0x3C); // border waveform
  data(0x05);
  command(0x21); // display update control 1: normal RAM
  data(0x00);
  data(0x80);
  command(0x18); // internal temperature sensor
  data(0x80);
  waitBusy();
}

// The whole picture, shifted up by `top` so each band draws its own 8 rows. Colour 1 is white.
void scene(Adafruit_GFX &g, int top) {
  g.fillScreen(1);
  g.drawRect(0, -top, W, H, 0);
  g.setTextColor(0);
  g.setTextSize(2);
  g.setCursor(10, 16 - top);
  g.print("IoTSprout");
  g.fillCircle(64, 140 - top, 36, 0);
  g.setTextSize(1);
  g.setCursor(10, 240 - top);
  g.print("Refresh ");
  g.print(refreshes);
}

void show() {
  command(0x4E); // RAM address counters to the top-left corner
  data(0);
  command(0x4F);
  data(0);
  data(0);
  command(0x24); // write the B/W RAM
  digitalWrite(DC, HIGH);
  digitalWrite(CS, LOW);
  for (int top = 0; top < H; top += BAND) {
    scene(band, top);
    uint8_t *buf = band.getBuffer();
    for (int i = 0; i < W / 8 * BAND; i++) SPI.transfer(buf[i]);
  }
  digitalWrite(CS, HIGH);
  command(0x22); // full update
  data(0xF7);
  command(0x20); // master activation
  waitBusy();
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
}

void loop() {
  refreshes++;
  show();
  Serial.print("Refreshed ");
  Serial.println(refreshes);
  delay(5000);
}
