// PCA9685 at 0x40 with raw register writes (Wire only): 50 Hz servo frequency, channel 0 at
// 1000 us, channel 1 at 2000 us; after 500 ms channel 0 moves to 1500 us. Channel 15 runs at
// full on. Reads back PRE_SCALE and MODE1 to check them.
#include <Wire.h>

const uint8_t PCA = 0x40;

void write8(uint8_t reg, uint8_t v) {
  Wire.beginTransmission(PCA);
  Wire.write(reg);
  Wire.write(v);
  Wire.endTransmission();
}

uint8_t read8(uint8_t reg) {
  Wire.beginTransmission(PCA);
  Wire.write(reg);
  Wire.endTransmission();
  Wire.requestFrom(PCA, (uint8_t)1);
  return Wire.read();
}

// One channel's ON and OFF counts in a single auto-incremented write.
void setPwm(uint8_t ch, uint16_t on, uint16_t off) {
  Wire.beginTransmission(PCA);
  Wire.write(0x06 + 4 * ch);
  Wire.write(on & 0xff);
  Wire.write(on >> 8);
  Wire.write(off & 0xff);
  Wire.write(off >> 8);
  Wire.endTransmission();
}

// Pulse width in us to counts: 4096 counts per 20 ms period.
uint16_t counts(uint16_t us) { return (uint32_t)us * 4096 / 20000; }

void setup() {
  Serial.begin(115200);
  Wire.begin();
  write8(0x00, 0x10);           // sleep, so PRE_SCALE can be written
  write8(0xFE, 121);            // 25 MHz / (4096 * 50 Hz) - 1 = 121
  write8(0x00, 0x20);           // wake, auto-increment on
  delay(1);                     // the oscillator needs 500 us
  setPwm(0, 0, counts(1000));
  setPwm(1, 0, counts(2000));
  setPwm(15, 0x1000, 0);        // full on
  Serial.print("prescale ");
  Serial.println(read8(0xFE));
  Serial.print("mode1 ");
  Serial.println(read8(0x00), HEX);
  delay(500);
  setPwm(0, 0, counts(1500));
  Serial.println("moved");
}

void loop() {}
