// Never sleeps: toggles D13 as fast as possible and prints a counter, to load the CPU.
unsigned long n = 0;

void setup() {
  Serial.begin(115200);
  pinMode(13, OUTPUT);
}

void loop() {
  PINB = _BV(5);
  if (++n % 50000 == 0) Serial.println(n);
}
