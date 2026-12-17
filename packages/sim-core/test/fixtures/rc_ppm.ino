// RC receiver PPM on D2: measure each channel from falling edge to falling edge with an
// interrupt; a gap over 3 ms starts a new frame.
volatile unsigned int ch[8];
volatile byte idx = 0;
volatile unsigned long last = 0;

void edge() {
  unsigned long now = micros();
  unsigned long w = now - last;
  last = now;
  if (w > 3000) idx = 0;
  else if (idx < 8) ch[idx++] = w;
}

void setup() {
  Serial.begin(115200);
  pinMode(2, INPUT);
  attachInterrupt(digitalPinToInterrupt(2), edge, FALLING);
}

void loop() {
  delay(100);
  noInterrupts();
  unsigned int c[4] = {ch[0], ch[1], ch[2], ch[3]};
  interrupts();
  for (int i = 0; i < 4; i++) {
    Serial.print(c[i]);
    Serial.print(i < 3 ? ' ' : '\n');
  }
}
