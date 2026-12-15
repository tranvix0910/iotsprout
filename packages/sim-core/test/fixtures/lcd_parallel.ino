// LiquidCrystal on a 16x2 LCD in 4-bit mode: RS=12, E=11, D4..D7 = 5, 4, 3, 2.
#include <LiquidCrystal.h>

LiquidCrystal lcd(12, 11, 5, 4, 3, 2);
byte heart[8] = {0b00000, 0b01010, 0b11111, 0b11111, 0b01110, 0b00100, 0b00000, 0b00000};

void setup() {
  lcd.begin(16, 2);
  lcd.createChar(0, heart);
  lcd.setCursor(0, 0); // leave CGRAM mode, or print() would overwrite the character
  lcd.print("Parallel LCD");
  lcd.setCursor(0, 1);
  lcd.write(byte(0));
  lcd.print(" 4-bit mode");
  lcd.blink();
}

void loop() {}
