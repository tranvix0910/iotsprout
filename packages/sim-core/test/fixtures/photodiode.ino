// Photodiode module: AO on A0 rises with light; DO on D2 goes LOW above the trimmer's threshold.
void setup() {
  Serial.begin(115200);
  pinMode(2, INPUT);
}

void loop() {
  Serial.print(analogRead(A0));
  Serial.print(digitalRead(2) == LOW ? " bright" : " dark");
  Serial.println();
  delay(100);
}
