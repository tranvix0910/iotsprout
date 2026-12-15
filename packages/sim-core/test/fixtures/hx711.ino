#include <HX711.h>

HX711 scale;

void setup() {
  Serial.begin(115200);
  scale.begin(3, 2);  // DT on D3, SCK on D2
  Serial.println("ready");
}

void loop() {
  if (Serial.available()) {
    char c = Serial.read();
    if (c == 't') scale.tare(5);
    if (c == 'b') scale.set_gain(HX711_CHANNEL_B_GAIN_32);
    if (c == 'a') scale.set_gain(HX711_CHANNEL_A_GAIN_128);
    if (c == 'p') {
      scale.power_down();
      delay(5);
      scale.power_up();
    }
  }
  if (scale.wait_ready_timeout(1000)) {
    Serial.println((long)scale.read());
  } else {
    Serial.println("timeout");
  }
}
