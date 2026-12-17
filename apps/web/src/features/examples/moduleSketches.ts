// Starter sketches for the modules IoTSprout draws itself. Each uses only the Arduino core and
// permissively licensed libraries from services/compiler/libraries.txt.

export const EPAPER = `// E-paper: a 2.9" black-and-white module (SSD1680, Waveshare V2 command set) on hardware SPI.
// Adafruit GFX draws the picture 8 rows at a time, so the Uno needs only 128 bytes for it.
// A full refresh takes about 2 s while BUSY is HIGH; the picture stays after power is gone.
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
  digitalWrite(RST, LOW); // hardware reset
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
  command(0x44); // RAM X window, in bytes of 8 pixels
  data(0);
  data(W / 8 - 1);
  command(0x45); // RAM Y window, in rows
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

// The whole picture, shifted up by \`top\` so each band draws its own 8 rows. Colour 1 is white.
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
  command(0x24); // write the black/white RAM: bit 1 = white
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
`;

export const OLED_I2C = `// OLED (4-pin I2C): a 0.96" SSD1306 module at address 0x3C shows a title and the uptime.
#include <Wire.h>
#include <Adafruit_GFX.h>
#include <Adafruit_SSD1306.h>

Adafruit_SSD1306 display(128, 64, &Wire, -1);

void setup() {
  Serial.begin(9600);
  if (!display.begin(SSD1306_SWITCHCAPVCC, 0x3C)) {
    Serial.println("Display not found");
    for (;;) {}
  }
  Serial.println("Display ready");
}

void loop() {
  unsigned long seconds = millis() / 1000;
  display.clearDisplay();
  display.setTextColor(SSD1306_WHITE);
  display.setTextSize(2);
  display.setCursor(0, 0);
  display.print("IoTSprout");
  display.setTextSize(1);
  display.setCursor(0, 28);
  display.print("Uptime: ");
  display.print(seconds);
  display.print(" s");
  // A bar that fills up once a minute.
  display.drawRect(0, 48, 128, 12, SSD1306_WHITE);
  display.fillRect(2, 50, (seconds % 60) * 124 / 59, 8, SSD1306_WHITE);
  display.display();
  delay(200);
}
`;

export const BMP280 = `// BMP280: read temperature, pressure and altitude over I2C (address 0x76) twice a second.
// Select the sensor to change the weather.
#include <Wire.h>
#include <Adafruit_BMP280.h>

Adafruit_BMP280 bmp;

void setup() {
  Serial.begin(9600);
  if (!bmp.begin(0x76)) {
    Serial.println("BMP280 not found");
    for (;;) {}
  }
}

void loop() {
  Serial.print("Temperature: ");
  Serial.print(bmp.readTemperature(), 2);
  Serial.print(" C  Pressure: ");
  Serial.print(bmp.readPressure() / 100.0, 2);
  Serial.print(" hPa  Altitude: ");
  Serial.print(bmp.readAltitude(1013.25), 1);
  Serial.println(" m");
  delay(500);
}
`;

export const PHOTODIODE = `// Photodiode: AO on A0 rises in proportion to light (about 2.35 V at 1000 lux), and DO on
// pin 2 goes LOW when it is brighter than the module's trimmer. Select it to change the light.
const float VOLTS_PER_LUX = 2.35 / 1000;

void setup() {
  Serial.begin(9600);
  pinMode(2, INPUT);
  pinMode(LED_BUILTIN, OUTPUT);
}

void loop() {
  float volts = analogRead(A0) * 5.0 / 1023;
  bool bright = digitalRead(2) == LOW;
  digitalWrite(LED_BUILTIN, bright ? LOW : HIGH); // a night light
  Serial.print("Light: ");
  Serial.print(volts / VOLTS_PER_LUX, 0);
  Serial.print(" lux (");
  Serial.print(volts, 2);
  Serial.print(" V) ");
  Serial.println(bright ? "bright" : "dark");
  delay(250);
}
`;

export const GPS = `// GPS: read the NEO-6M's NMEA sentences on Serial (GPS TX to the board's RX, pin 0) and print
// the position from each $GPGGA sentence whose checksum is right. Select the module to move it.
char line[100];
byte len = 0;

// Field n (0 = sentence name) of a comma-separated sentence, copied into out.
void field(const char *s, int n, char *out, int size) {
  while (n > 0 && *s) {
    if (*s++ == ',') n--;
  }
  int i = 0;
  while (*s && *s != ',' && *s != '*' && i < size - 1) out[i++] = *s++;
  out[i] = 0;
}

bool checksumOk(const char *s) {
  byte x = 0;
  for (s++; *s && *s != '*'; s++) x ^= *s;
  return *s == '*' && strtol(s + 1, NULL, 16) == x;
}

// ddmm.mmmmm and N/S (or dddmm.mmmmm and E/W) to signed decimal degrees.
float toDegrees(const char *value, const char *hemisphere) {
  float v = atof(value);
  int d = int(v / 100);
  float deg = d + (v - d * 100) / 60;
  return (hemisphere[0] == 'S' || hemisphere[0] == 'W') ? -deg : deg;
}

void handle(const char *s) {
  if (strncmp(s, "$GPGGA", 6) != 0 || !checksumOk(s)) return;
  char time[12], lat[14], ns[2], lon[14], ew[2], quality[2], sats[4], alt[10];
  field(s, 1, time, sizeof time);
  field(s, 2, lat, sizeof lat);
  field(s, 3, ns, sizeof ns);
  field(s, 4, lon, sizeof lon);
  field(s, 5, ew, sizeof ew);
  field(s, 6, quality, sizeof quality);
  field(s, 7, sats, sizeof sats);
  field(s, 9, alt, sizeof alt);
  if (quality[0] == '0') {
    Serial.println("No fix");
    return;
  }
  Serial.print("Lat: ");
  Serial.print(toDegrees(lat, ns), 5);
  Serial.print(" Lon: ");
  Serial.print(toDegrees(lon, ew), 5);
  Serial.print(" Alt: ");
  Serial.print(alt);
  Serial.print(" m Sats: ");
  Serial.print(atoi(sats));
  Serial.print(" UTC: ");
  Serial.println(time);
}

void setup() {
  Serial.begin(9600);
  Serial.println("Waiting for GPS");
}

void loop() {
  while (Serial.available()) {
    char c = Serial.read();
    if (c == '\\n') {
      line[len] = 0;
      handle(line);
      len = 0;
    } else if (c != '\\r' && len < sizeof line - 1) {
      line[len++] = c;
    }
  }
}
`;

export const DS3231 = `// DS3231: print the time and the chip's temperature each second. Alarm 1 fires 3 s after
// start and pulls INT/SQW (pin 2) LOW until the sketch clears it.
#include <RTClib.h>

RTC_DS3231 rtc;

void print2(int n) {
  if (n < 10) Serial.print('0');
  Serial.print(n);
}

void setup() {
  Serial.begin(9600);
  pinMode(2, INPUT_PULLUP);
  if (!rtc.begin()) {
    Serial.println("DS3231 not found");
    for (;;) {}
  }
  if (rtc.lostPower()) rtc.adjust(DateTime(F(__DATE__), F(__TIME__)));
  rtc.disable32K();
  rtc.clearAlarm(1);
  rtc.clearAlarm(2);
  rtc.disableAlarm(2);
  rtc.writeSqwPinMode(DS3231_OFF); // INT/SQW is the alarm interrupt
  rtc.setAlarm1(rtc.now() + TimeSpan(3), DS3231_A1_Second);
}

void loop() {
  static uint8_t last = 60;
  DateTime now = rtc.now();
  if (now.second() != last) {
    last = now.second();
    print2(now.hour());
    Serial.print(':');
    print2(now.minute());
    Serial.print(':');
    print2(now.second());
    Serial.print("  ");
    Serial.print(rtc.getTemperature(), 2);
    Serial.println(" C");
  }
  if (digitalRead(2) == LOW) {
    Serial.println("Alarm!");
    rtc.clearAlarm(1);
  }
  delay(50);
}
`;

export const A4988 = `// A4988: one turn forward and half a turn back, with STEP on pin 3, DIR on pin 4 and ENABLE
// (active LOW) on pin 5. MS1-MS3 are low, so each pulse is a full 1.8 degree step.
const int STEP = 3, DIR = 4, EN = 5;
const int STEPS_PER_REV = 200;

void turn(int steps, bool forward) {
  digitalWrite(DIR, forward ? HIGH : LOW);
  for (int i = 0; i < steps; i++) {
    digitalWrite(STEP, HIGH);
    delayMicroseconds(2000);
    digitalWrite(STEP, LOW);
    delayMicroseconds(2000);
  }
}

void setup() {
  Serial.begin(9600);
  pinMode(STEP, OUTPUT);
  pinMode(DIR, OUTPUT);
  pinMode(EN, OUTPUT);
  digitalWrite(EN, LOW);
}

void loop() {
  Serial.println("forward one turn");
  turn(STEPS_PER_REV, true);
  delay(500);
  Serial.println("back half a turn");
  turn(STEPS_PER_REV / 2, false);
  delay(500);
}
`;

export const L293D = `// L293D: motor 1 speeds up and slows down with PWM on EN1 (pin 9), then turns the other way.
// IN1 (pin 8) and IN2 (pin 7) set the direction; both LOW brakes.
const int EN1 = 9, IN1 = 8, IN2 = 7;

void run(bool forward) {
  digitalWrite(IN1, forward ? HIGH : LOW);
  digitalWrite(IN2, forward ? LOW : HIGH);
  for (int speed = 0; speed <= 255; speed += 51) {
    analogWrite(EN1, speed);
    Serial.print(forward ? "forward " : "backward ");
    Serial.println(speed);
    delay(speed == 255 ? 1500 : 400); // stay at full speed a little longer
  }
}

void setup() {
  Serial.begin(9600);
  pinMode(EN1, OUTPUT);
  pinMode(IN1, OUTPUT);
  pinMode(IN2, OUTPUT);
}

void loop() {
  run(true);
  run(false);
  digitalWrite(IN1, LOW);
  digitalWrite(IN2, LOW);
  Serial.println("brake");
  delay(1000);
}
`;

export const RELAY_MODULE = `// Relay module: switch two lamps (LEDs here) through a 2-channel relay module. The inputs
// are active LOW: writing LOW to IN1 (pin 7) or IN2 (pin 6) energizes that relay.
const int IN1 = 7, IN2 = 6;

void setup() {
  Serial.begin(9600);
  pinMode(IN1, OUTPUT);
  pinMode(IN2, OUTPUT);
  digitalWrite(IN1, HIGH); // both off
  digitalWrite(IN2, HIGH);
}

void loop() {
  digitalWrite(IN1, LOW);
  Serial.println("relay 1 on");
  delay(1000);
  digitalWrite(IN1, HIGH);
  digitalWrite(IN2, LOW);
  Serial.println("relay 2 on");
  delay(1000);
  digitalWrite(IN2, HIGH);
  Serial.println("both off");
  delay(1000);
}
`;

export const EPAPER_213_BWR = `// E-paper: a 2.13" 122x250 black/white/red module (SSD16xx command set) on hardware SPI.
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
`;

export const EPAPER_290_BWR = `// E-paper: a 2.9" 128x296 black/white/red module (SSD16xx command set) on hardware SPI.
// Adafruit GFX draws the picture 8 rows at a time, so the Uno needs only 128 bytes for it.
#include <SPI.h>
#include <Adafruit_GFX.h>

const int CS = 10, DC = 9, RST = 8, BUSY = 7;
const int W = 128, H = 296, BAND = 8;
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
`;

export const EPAPER_420 = `// E-paper: a 4.2" 400x300 black-and-white module (SSD16xx command set) on hardware SPI.
// Adafruit GFX draws the picture 8 rows at a time, so the Uno needs only 400 bytes for it.
#include <SPI.h>
#include <Adafruit_GFX.h>

const int CS = 10, DC = 9, RST = 8, BUSY = 7;
const int W = 400, H = 300, BAND = 8;
const bool RED = false;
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
`;

export const EPAPER_750 = `// E-paper: the 7.5" 800x480 black-and-white module (UC8179) on hardware SPI. A full refresh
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
`;

export const EPAPER_565 = `// E-paper: the 5.65" 600x448 seven-colour ACeP module on hardware SPI. Draws one bar of each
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
`;

export const MAX7219_MATRIX = `// MAX7219 8x8 LED matrix: a smiley, then a dot that runs across the rows. LedControl talks
// to the chip on DIN (pin 11), CLK (pin 13) and CS (pin 10).
#include <LedControl.h>

LedControl matrix(11, 13, 10, 1); // DIN, CLK, CS, one module

const byte SMILEY[8] = {
  0b00111100,
  0b01000010,
  0b10100101,
  0b10000001,
  0b10100101,
  0b10011001,
  0b01000010,
  0b00111100,
};

void setup() {
  Serial.begin(9600);
  matrix.shutdown(0, false); // the chip starts in shutdown mode
  matrix.setIntensity(0, 8); // brightness 0-15
  matrix.clearDisplay(0);
}

void loop() {
  for (int row = 0; row < 8; row++) matrix.setRow(0, row, SMILEY[row]);
  Serial.println("smiley");
  delay(1500);
  matrix.clearDisplay(0);
  for (int i = 0; i < 64; i++) {
    matrix.setLed(0, i / 8, i % 8, true);
    delay(20);
    matrix.setLed(0, i / 8, i % 8, false);
  }
}
`;

export const MAX7219_MATRIX_4 = `// Four chained MAX7219 matrices (the 4-in-1 module) scroll "HI!" from right to left.
// Device 0 is the matrix nearest the input header, on the right.
#include <LedControl.h>

const int MODULES = 4;
const int WIDTH = MODULES * 8;
LedControl matrix(11, 13, 10, MODULES); // DIN, CLK, CS

// Columns of each letter, left to right; bit 0 is the top row.
const byte TEXT[] = {
  0x7F, 0x08, 0x08, 0x7F, 0x00, // H
  0x41, 0x7F, 0x41, 0x00,       // I
  0x5F, 0x00, 0x00, 0x00,       // !
};
const int TEXT_LEN = sizeof(TEXT);

void setup() {
  Serial.begin(9600);
  for (int m = 0; m < MODULES; m++) {
    matrix.shutdown(m, false);
    matrix.setIntensity(m, 4);
    matrix.clearDisplay(m);
  }
}

// Draw the text with its first column at x (0 = leftmost LED), one setRow per row and module.
void draw(int x) {
  for (int row = 0; row < 8; row++) {
    for (int m = 0; m < MODULES; m++) {
      byte bits = 0;
      for (int c = 0; c < 8; c++) {
        int i = (MODULES - 1 - m) * 8 + c - x; // module 0 is on the right
        if (i >= 0 && i < TEXT_LEN && (TEXT[i] >> row) & 1) bits |= 0x80 >> c;
      }
      matrix.setRow(m, row, bits);
    }
  }
}

void loop() {
  for (int x = WIDTH; x > -TEXT_LEN; x--) {
    draw(x);
    delay(40);
  }
  Serial.println("scrolled");
}
`;

export const TM1637 = `// TM1637 4-digit display: a clock-style mm:ss counter with a blinking colon, brightness
// stepping up every 10 seconds. CLK on pin 2, DIO on pin 3.
#include <TM1637Display.h>

TM1637Display display(2, 3);

void setup() {
  Serial.begin(9600);
  display.setBrightness(0);
  display.clear();
}

void loop() {
  unsigned long s = millis() / 1000;
  int shown = (s / 60) * 100 + s % 60;
  bool colon = (millis() / 500) % 2 == 0;
  display.setBrightness((s / 10) % 8);
  display.showNumberDecEx(shown, colon ? 0b01000000 : 0, true);
  static unsigned long printed = 99999;
  if (s != printed) {
    printed = s;
    Serial.print("time ");
    Serial.println(shown);
  }
  delay(100);
}
`;

export const MFRC522_READER = `// RC522 RFID reader: prints each card's UID and the text in block 4. Tick "Card on the
// reader" in the properties panel to present the card; change its UID there.
// SDA (chip select) on pin 10, RST on pin 9, SCK 13, MOSI 11, MISO 12.
#include <SPI.h>
#include <MFRC522.h>

MFRC522 rfid(10, 9);
MFRC522::MIFARE_Key key;

void setup() {
  Serial.begin(9600);
  SPI.begin();
  rfid.PCD_Init();
  for (byte i = 0; i < 6; i++) key.keyByte[i] = 0xFF; // factory key A
  Serial.println("Present a card");
}

void loop() {
  if (!rfid.PICC_IsNewCardPresent() || !rfid.PICC_ReadCardSerial()) return;
  Serial.print("Card UID:");
  for (byte i = 0; i < rfid.uid.size; i++) {
    Serial.print(rfid.uid.uidByte[i] < 0x10 ? " 0" : " ");
    Serial.print(rfid.uid.uidByte[i], HEX);
  }
  Serial.println();

  byte block = 4;
  if (rfid.PCD_Authenticate(MFRC522::PICC_CMD_MF_AUTH_KEY_A, block, &key, &rfid.uid) ==
      MFRC522::STATUS_OK) {
    byte text[16] = "Hello, IoT!";
    rfid.MIFARE_Write(block, text, 16);
    byte buffer[18];
    byte size = sizeof(buffer);
    if (rfid.MIFARE_Read(block, buffer, &size) == MFRC522::STATUS_OK) {
      Serial.print("Block 4: ");
      Serial.println((char *)buffer);
    }
  }
  rfid.PICC_HaltA();
  rfid.PCD_StopCrypto1();
}
`;

export const DC_MOTOR = `// DC motor: an L293D drives the motor between OUT1 and OUT2. EN1 (pin 9) sets the speed with
// PWM; IN1 (pin 8) and IN2 (pin 7) set the direction. Both inputs the same brakes it.
const int EN1 = 9, IN1 = 8, IN2 = 7;

void spin(bool forward, int speed) {
  digitalWrite(IN1, forward ? HIGH : LOW);
  digitalWrite(IN2, forward ? LOW : HIGH);
  analogWrite(EN1, speed);
  Serial.print(forward ? "forward " : "backward ");
  Serial.println(speed);
  delay(1500);
}

void setup() {
  Serial.begin(9600);
  pinMode(EN1, OUTPUT);
  pinMode(IN1, OUTPUT);
  pinMode(IN2, OUTPUT);
}

void loop() {
  spin(true, 255);
  spin(true, 128); // half the voltage on average: half the speed
  spin(false, 255);
  digitalWrite(IN1, LOW);
  digitalWrite(IN2, LOW);
  Serial.println("brake");
  delay(1000);
}
`;

export const L298N = `// L298N: two DC motors. Motor A's ENA jumper is off, so pin 9's PWM sets its speed; motor B's
// ENB jumper is on, so it always runs at full speed. IN1/IN2 and IN3/IN4 set the directions.
const int ENA = 9, IN1 = 8, IN2 = 7, IN3 = 5, IN4 = 4;

void setup() {
  Serial.begin(9600);
  pinMode(ENA, OUTPUT);
  pinMode(IN1, OUTPUT);
  pinMode(IN2, OUTPUT);
  pinMode(IN3, OUTPUT);
  pinMode(IN4, OUTPUT);
}

void loop() {
  // A and B forward; A speeds up.
  digitalWrite(IN1, HIGH);
  digitalWrite(IN2, LOW);
  digitalWrite(IN3, HIGH);
  digitalWrite(IN4, LOW);
  for (int speed = 64; speed <= 255; speed += 191) {
    analogWrite(ENA, speed);
    Serial.print("A forward ");
    Serial.println(speed);
    delay(1500);
  }
  // Both backward at full speed.
  digitalWrite(IN1, LOW);
  digitalWrite(IN2, HIGH);
  digitalWrite(IN3, LOW);
  digitalWrite(IN4, HIGH);
  Serial.println("both backward");
  delay(1500);
  // Brake both.
  digitalWrite(IN2, LOW);
  digitalWrite(IN4, LOW);
  Serial.println("brake");
  delay(1000);
}
`;

export const ULN2003 = `// 28BYJ-48 stepper on a ULN2003 board: one output turn with full steps (2048 per turn, the
// Stepper library), then one turn back with half steps (4096 per turn, written by hand).
// The board's LEDs A-D show which coils are on.
#include <Stepper.h>

const int IN1 = 8, IN2 = 9, IN3 = 10, IN4 = 11;
const int FULL_STEPS = 2048;
// The library energizes its pins 1+3, 2+3, 2+4, 1+4, so give it IN1, IN3, IN2, IN4.
Stepper motor(FULL_STEPS, IN1, IN3, IN2, IN4);

// Half steps: one coil, then two neighbours, then the next one alone.
const byte HALF[8] = {0b0001, 0b0011, 0b0010, 0b0110, 0b0100, 0b1100, 0b1000, 0b1001};

void coils(byte bits) {
  digitalWrite(IN1, bits & 1);
  digitalWrite(IN2, bits & 2);
  digitalWrite(IN3, bits & 4);
  digitalWrite(IN4, bits & 8);
}

void setup() {
  Serial.begin(9600);
  motor.setSpeed(10); // rpm; the 28BYJ-48 manages about 15 at 5 V
}

void loop() {
  Serial.println("full steps: one turn forward");
  motor.step(FULL_STEPS);
  delay(500);
  Serial.println("half steps: one turn back");
  for (int i = 4096; i > 0; i--) {
    coils(HALF[i & 7]);
    delay(2);
  }
  coils(0); // coils off: it holds by its gearbox and does not heat up
  delay(500);
}
`;

export const TB6612 = `// TB6612FNG: two DC motors, like the drive of a small robot car. PWMA/PWMB set the speeds,
// AIN1/AIN2 and BIN1/BIN2 the directions, and STBY must be HIGH or the chip sleeps.
const int PWMA = 5, AIN1 = 7, AIN2 = 8, PWMB = 6, BIN1 = 4, BIN2 = 2, STBY = 9;

// speed -255..255: the sign picks the direction.
void motor(int in1, int in2, int pwm, int speed) {
  digitalWrite(in1, speed > 0);
  digitalWrite(in2, speed < 0);
  analogWrite(pwm, abs(speed));
}

void setup() {
  Serial.begin(9600);
  const int pins[] = {PWMA, AIN1, AIN2, PWMB, BIN1, BIN2, STBY};
  for (int p : pins) pinMode(p, OUTPUT);
  digitalWrite(STBY, HIGH);
}

void loop() {
  Serial.println("both forward, B at half speed");
  motor(AIN1, AIN2, PWMA, 255);
  motor(BIN1, BIN2, PWMB, 128);
  delay(1500);
  Serial.println("spin: A forward, B backward");
  motor(BIN1, BIN2, PWMB, -255);
  delay(1500);
  Serial.println("standby");
  digitalWrite(STBY, LOW);
  delay(1000);
  digitalWrite(STBY, HIGH);
}
`;

export const PCA9685_SERVOS = `// PCA9685: drive two servos from I2C, with raw register writes (no extra library).
// 50 Hz servo frequency; servo 0 sweeps 0-180 degrees, servo 1 does the opposite.
#include <Wire.h>

const uint8_t PCA = 0x40;

void write8(uint8_t reg, uint8_t value) {
  Wire.beginTransmission(PCA);
  Wire.write(reg);
  Wire.write(value);
  Wire.endTransmission();
}

// One channel's ON and OFF counts in one auto-incremented write (registers 0x06 + 4n).
void setPwm(uint8_t ch, uint16_t on, uint16_t off) {
  Wire.beginTransmission(PCA);
  Wire.write(0x06 + 4 * ch);
  Wire.write(on & 0xff);
  Wire.write(on >> 8);
  Wire.write(off & 0xff);
  Wire.write(off >> 8);
  Wire.endTransmission();
}

// Angle to pulse width (Servo library range 544-2400 us), then to counts: 4096 per 20 ms.
void setAngle(uint8_t ch, int angle) {
  uint32_t us = 544 + (uint32_t)angle * (2400 - 544) / 180;
  setPwm(ch, 0, us * 4096 / 20000);
}

void setup() {
  Serial.begin(9600);
  Wire.begin();
  write8(0x00, 0x10); // sleep: PRE_SCALE can only be written while asleep
  write8(0xFE, 121);  // 25 MHz / (4096 * 50 Hz) - 1
  write8(0x00, 0x20); // wake up with register auto-increment
  delay(1);
}

void loop() {
  for (int a = 0; a <= 180; a += 30) {
    setAngle(0, a);
    setAngle(1, 180 - a);
    Serial.print("servo 0 at ");
    Serial.println(a);
    delay(400);
  }
}
`;

export const ESC = `// Brushless ESC: it arms only after it has seen minimum throttle for a while, so a motor
// never starts by surprise. Then the pulse width sets the throttle: 1000 us stop, 2000 us full.
#include <Servo.h>

Servo esc;

void setup() {
  Serial.begin(9600);
  esc.attach(9, 1000, 2000);
  esc.writeMicroseconds(1000); // minimum throttle
  Serial.println("arming...");
  delay(2000);
  Serial.println("armed");
}

void loop() {
  for (int us = 1000; us <= 1600; us += 100) {
    esc.writeMicroseconds(us);
    Serial.print("throttle ");
    Serial.print((us - 1000) / 10);
    Serial.println("%");
    delay(700);
  }
  esc.writeMicroseconds(1000);
  delay(1500);
}
`;
