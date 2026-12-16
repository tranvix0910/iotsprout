// Serial is USB CDC. D2 (GPIO25) with INPUT_PULLUP copies to D3 (GPIO15); A0 is GPIO26.
void setup() {
  Serial.begin(115200);
  while (!Serial) delay(1);
  Serial.println("Hello, Nano RP2040!");
  pinMode(2, INPUT_PULLUP);
  pinMode(3, OUTPUT);
}

void loop() {
  digitalWrite(3, digitalRead(2));
  if (Serial.available()) {
    Serial.read();
    Serial.println(analogRead(A0));
  }
}
