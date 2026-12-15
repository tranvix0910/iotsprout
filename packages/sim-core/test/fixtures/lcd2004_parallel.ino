// LiquidCrystal on a 20x4 LCD in 8-bit mode: RS=12, E=11, D0..D7 = 2..9.
#include <LiquidCrystal.h>

LiquidCrystal lcd(12, 11, 2, 3, 4, 5, 6, 7, 8, 9);

void setup() {
  lcd.begin(20, 4);
  for (byte row = 0; row < 4; row++) {
    lcd.setCursor(row, row);
    lcd.print("Row ");
    lcd.print(row);
    lcd.print(" of a 20x4");
  }
  lcd.setCursor(19, 3);
  lcd.print("!");
}

void loop() {}
