#include <PulseSensorPlayground.h>

PulseSensorPlayground pulseSensor;

void setup() {
  Serial.begin(115200);
  pulseSensor.analogInput(A0);
  pulseSensor.setThreshold(550);
  if (!pulseSensor.begin()) Serial.println("no sensor");
}

void loop() {
  if (pulseSensor.sawStartOfBeat()) {
    Serial.println(pulseSensor.getBeatsPerMinute());
  }
  delay(20);
}
