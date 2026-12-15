// Two bipolar steppers driven with the Arduino Stepper library (4-wire, full steps).
// Wiring: pins 8..11 -> A+, A-, B+, B- of the first motor; 4..7 likewise for the second.
#include <Stepper.h>

Stepper outer(200, 8, 9, 10, 11);
Stepper inner(200, 4, 5, 6, 7);

void setup() {
  Serial.begin(115200);
  outer.setSpeed(120);
  inner.setSpeed(120);
  outer.step(100);
  Serial.println("a");
  outer.step(-30);
  inner.step(-50);
  Serial.println("b");
}

void loop() {}
