// LiquidCrystal_I2C on a 20x4 LCD backpack at 0x27.
#include <Wire.h>
#include <LiquidCrystal_I2C.h>

LiquidCrystal_I2C lcd(0x27, 20, 4);

void setup() {
  lcd.init();
  lcd.backlight();
  lcd.setCursor(0, 0);
  lcd.print("20x4 over I2C");
  lcd.setCursor(0, 1);
  lcd.print("Second line");
  lcd.setCursor(0, 2);
  lcd.print("Third line");
  lcd.setCursor(0, 3);
  lcd.print("Fourth line, col 0-19");
}

void loop() {}
