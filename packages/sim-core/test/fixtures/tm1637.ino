// TM1637 fixture: CLK 2, DIO 3. Shows 12:34 at brightness 7, then 0042 at brightness 1, then
// turns the display off.
#include <TM1637Display.h>

TM1637Display display(2, 3);

void setup() {
  Serial.begin(9600);
  display.setBrightness(7);
  display.showNumberDecEx(1234, 0b01000000, true);
  Serial.println("12:34");
  delay(200);
  display.setBrightness(1);
  display.showNumberDec(42, true);
  Serial.println("0042");
  delay(200);
  display.setBrightness(7, false);
  display.showNumberDec(42, true);
  Serial.println("off");
}

void loop() {}
