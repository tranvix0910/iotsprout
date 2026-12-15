// Franzininho (ATtiny85): USI in two-wire mode drives SDA (PB0) from USIDR bit 7, HIGH for the
// first 100 ms and LOW after. PB4 shows whether analogRead(A1 = PB2) against the internal
// 2.56 V reference is in 350..450 (1 V reads about 400).
void setup() {
  pinMode(PB0, OUTPUT);
  pinMode(PB4, OUTPUT);
  USICR = (1 << USIWM1);
  analogReference(INTERNAL2V56);
}

void loop() {
  USIDR = millis() < 100 ? 0x80 : 0x00;
  int v = analogRead(A1);
  digitalWrite(PB4, v > 350 && v < 450);
}
