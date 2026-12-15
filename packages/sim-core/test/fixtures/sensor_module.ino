// Reads a sensor module's analog output on A0 and its comparator output on D2.
void setup() {
  Serial.begin(115200);
  pinMode(2, INPUT);
}

void loop() {
  int a = analogRead(A0);
  Serial.print(a);
  Serial.print(' ');
  Serial.println(digitalRead(2));
  delay(50);
}
