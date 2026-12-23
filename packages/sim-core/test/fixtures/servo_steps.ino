// Servo on D9: 0 degrees at start, 90 after 1 s, 180 after 2 s.
#include <Servo.h>

Servo servo;

void setup() {
  Serial.begin(115200);
  servo.attach(9);
  servo.write(0);
  delay(1000);
  servo.write(90);
  Serial.println("90");
  delay(1000);
  servo.write(180);
  Serial.println("180");
}

void loop() {}
