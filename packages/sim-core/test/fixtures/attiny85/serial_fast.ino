// The same software UART at 115200 baud.
void setup() {
  Serial.begin(115200);
  Serial.println("Fast: 0x55 U, 0x00 and 0xFF bytes follow");
  Serial.write((uint8_t)0x00);
  Serial.write((uint8_t)0xFF);
  Serial.println();
}

void loop() {}
