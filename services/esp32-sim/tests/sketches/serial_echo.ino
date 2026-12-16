void setup() {
  Serial.begin(115200);
  Serial.println("ready");
}

void loop() {
  if (Serial.available()) {
    String line = Serial.readStringUntil('\n');
    Serial.print("echo: ");
    Serial.println(line);
  }
}
