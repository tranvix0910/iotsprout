// Two 74HC595 shift registers in cascade (QH' of the first into SER of the second).
// SER on D11, SRCLK on D12, RCLK on D8. Each 16-bit value is sent high byte first, so the
// low byte stays in the first chip.
const int dataPin = 11;
const int clockPin = 12;
const int latchPin = 8;

void show(unsigned int value) {
  digitalWrite(latchPin, LOW);
  shiftOut(dataPin, clockPin, MSBFIRST, value >> 8);
  shiftOut(dataPin, clockPin, MSBFIRST, value & 0xFF);
  digitalWrite(latchPin, HIGH);
}

void setup() {
  pinMode(dataPin, OUTPUT);
  pinMode(clockPin, OUTPUT);
  pinMode(latchPin, OUTPUT);
  show(0x3C81);
  delay(20);
  show(0xA5F0);
}

void loop() {}
