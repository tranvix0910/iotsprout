// HC-SR04 on the Franzininho: TRIG on PB3, ECHO on PB4; the echo time in µs at 9600 baud.
const int TRIG = PB3;
const int ECHO = PB4;

void setup() {
  Serial.begin(9600);
  pinMode(TRIG, OUTPUT);
  pinMode(ECHO, INPUT);
}

void loop() {
  digitalWrite(TRIG, LOW);
  delayMicroseconds(2);
  digitalWrite(TRIG, HIGH);
  delayMicroseconds(10);
  digitalWrite(TRIG, LOW);
  unsigned long us = pulseIn(ECHO, HIGH, 30000UL);
  Serial.println(us);
  delay(60);
}
