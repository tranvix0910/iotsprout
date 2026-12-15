// Segments A..G, DP on D2..D9 and digit commons DIG1..DIG4 on D10..D13.
// Common anode: DIG1 HIGH selects digit 1, and LOW segments light, showing "1".
const byte SEGMENTS[] = {2, 3, 4, 5, 6, 7, 8, 9};
const byte ONE = 0b00000110; // bit 0 = A ... bit 7 = DP; "1" lights B and C

void setup() {
  for (byte i = 0; i < 8; i++) {
    pinMode(SEGMENTS[i], OUTPUT);
    digitalWrite(SEGMENTS[i], (ONE >> i) & 1 ? LOW : HIGH);
  }
  for (byte d = 10; d <= 13; d++) {
    pinMode(d, OUTPUT);
    digitalWrite(d, d == 10 ? HIGH : LOW);
  }
}

void loop() {}
