// Peak-to-peak of the mic signal on A0 over 50 ms, and how many DOUT pulses arrived on D2.
volatile unsigned int pulses = 0;
void count() { pulses++; }

void setup() {
  Serial.begin(115200);
  pinMode(2, INPUT);
  attachInterrupt(digitalPinToInterrupt(2), count, RISING);
}

void loop() {
  int lo = 1023, hi = 0;
  noInterrupts();
  pulses = 0;
  interrupts();
  unsigned long start = millis();
  while (millis() - start < 50) {
    int v = analogRead(A0);
    if (v < lo) lo = v;
    if (v > hi) hi = v;
  }
  noInterrupts();
  unsigned int n = pulses;
  interrupts();
  Serial.print(hi - lo);
  Serial.print(' ');
  Serial.println(n);
}
