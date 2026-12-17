// Weather meter wind sensors: vane on A0 (10 k pull-up), anemometer reed switch on D2.
// Speed = closures per second x 2.4 km/h.
const float VANE_V[16] = {3.84, 1.98, 2.25, 0.41, 0.45, 0.32, 0.90, 0.62,
                          1.40, 1.19, 3.08, 2.93, 4.62, 4.04, 4.33, 3.43};
volatile unsigned int closures = 0;

void count() { closures++; }

void setup() {
  Serial.begin(115200);
  pinMode(2, INPUT_PULLUP);
  attachInterrupt(digitalPinToInterrupt(2), count, FALLING);
}

void loop() {
  closures = 0;
  delay(1000);
  float kmh = closures * 2.4;
  float v = analogRead(A0) * 5.0 / 1023;
  int best = 0;
  for (int i = 1; i < 16; i++)
    if (fabs(VANE_V[i] - v) < fabs(VANE_V[best] - v)) best = i;
  Serial.print(kmh, 1);
  Serial.print(" km/h from ");
  Serial.println(best * 22.5, 1);
}
