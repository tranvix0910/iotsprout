// ESC on D9 with the Servo library: hold minimum throttle (1000 us) for 2 s so the ESC arms,
// then half throttle (1500 us) for 1 s, then full (2000 us).
#include <Servo.h>

Servo esc;

void setup() {
  Serial.begin(115200);
  esc.attach(9, 1000, 2000);
  esc.writeMicroseconds(1000);
  Serial.println("arming");
  delay(2000);
  esc.writeMicroseconds(1500);
  Serial.println("half");
  delay(1000);
  esc.writeMicroseconds(2000);
  Serial.println("full");
}

void loop() {}
