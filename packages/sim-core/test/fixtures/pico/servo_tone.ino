// Arduino-Pico drives both of these from PIO: a servo on GP3 and a tone on GP4.
#include <Servo.h>

Servo servo;

void setup() {
  servo.attach(3, 1000, 2000);
  servo.write(90);
  tone(4, 1000);
  delay(200);
  servo.write(180);
  noTone(4);
}

void loop() {}
