// 28BYJ-48 on a ULN2003 board, IN1..IN4 on pins 8..11. One output turn forward with the
// Stepper library's full steps (2048), then one turn back with half steps (4096).
#include <Stepper.h>

const int IN1 = 8, IN2 = 9, IN3 = 10, IN4 = 11;
// The Stepper library's 4-wire sequence energizes its pins 1+3, 2+3, 2+4, 1+4: in the order
// IN1, IN3, IN2, IN4 that is IN1+IN2, IN2+IN3, IN3+IN4, IN4+IN1.
Stepper motor(2048, IN1, IN3, IN2, IN4);

const byte HALF[8] = {0b0001, 0b0011, 0b0010, 0b0110, 0b0100, 0b1100, 0b1000, 0b1001};

void coils(byte bits) {
  digitalWrite(IN1, bits & 1);
  digitalWrite(IN2, bits & 2);
  digitalWrite(IN3, bits & 4);
  digitalWrite(IN4, bits & 8);
}

void setup() {
  Serial.begin(115200);
  motor.setSpeed(60); // faster than the real motor, to keep the test short
  motor.step(2048);
  Serial.println("full");
  for (int i = 4096; i > 0; i--) { // from IN1+IN2 back through IN1, IN1+IN4, IN4...
    coils(HALF[i & 7]);
    delayMicroseconds(250);
  }
  coils(0);
  Serial.println("half");
}

void loop() {}
