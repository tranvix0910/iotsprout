// Serial is USB CDC. Plain numbers are GPIOs on this core, so header pins need D2, D3.
// D2 (GPIO25) with INPUT_PULLUP copies to D3 (GPIO15); A0 is GPIO26.
void setup() {
  Serial.begin(115200);
  while (!Serial) delay(1);
  Serial.println("Hello, Nano RP2040!");
  pinMode(D2, INPUT_PULLUP);
  pinMode(D3, OUTPUT);
}

void loop() {
  digitalWrite(D3, digitalRead(D2));
  if (Serial.available()) {
    Serial.read();
    Serial.println(analogRead(A0));
  }
}
