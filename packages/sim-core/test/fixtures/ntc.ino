// NTC module on A0; prints the temperature with the Beta equation.
const float BETA = 3950;

void setup() { Serial.begin(115200); }

void loop() {
  int raw = analogRead(A0);
  float celsius = 1 / (log(1 / (1023. / raw - 1)) / BETA + 1.0 / 298.15) - 273.15;
  Serial.println(celsius);
  delay(20);
}
