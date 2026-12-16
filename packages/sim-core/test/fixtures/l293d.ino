// L293D: bridge 1 (1,2EN on D9 PWM, 1A D7, 2A D8); bridge 2 (3,4EN tied to 5 V, 3A on D6 PWM,
// 4A D4). Each phase waits for a character on Serial.
void phase(const char *name) {
  Serial.println(name);
  while (Serial.read() < 0) {}
}

void setup() {
  Serial.begin(115200);
  pinMode(7, OUTPUT);
  pinMode(8, OUTPUT);
  pinMode(4, OUTPUT);
  digitalWrite(7, HIGH);
  digitalWrite(8, LOW);
  analogWrite(9, 191);  // forward at 191/255
  analogWrite(6, 128);  // bridge 2 driven by PWM on its input instead
  digitalWrite(4, LOW);
  phase("forward");
  digitalWrite(7, LOW);
  digitalWrite(8, HIGH);
  analogWrite(9, 64);  // reverse at 64/255
  phase("reverse");
  digitalWrite(7, HIGH);
  analogWrite(9, 255);  // both inputs HIGH with the bridge on: brake
  phase("brake");
  analogWrite(9, 0);  // bridge off: coast
  phase("coast");
}

void loop() {}
