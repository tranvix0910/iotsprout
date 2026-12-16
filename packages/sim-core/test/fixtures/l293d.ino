// L293D: motor 1 with EN1 on D9 (PWM), IN1 on D8 and IN2 on D7. Full speed, half speed,
// reverse, then brake, half a second each.
const int EN1 = 9, IN1 = 8, IN2 = 7;

void setup() {
  Serial.begin(115200);
  pinMode(EN1, OUTPUT);
  pinMode(IN1, OUTPUT);
  pinMode(IN2, OUTPUT);
}

void loop() {
  digitalWrite(IN1, HIGH);
  digitalWrite(IN2, LOW);
  analogWrite(EN1, 255);
  Serial.println("full");
  delay(500);
  analogWrite(EN1, 128);
  Serial.println("half");
  delay(500);
  digitalWrite(IN1, LOW);
  digitalWrite(IN2, HIGH);
  analogWrite(EN1, 255);
  Serial.println("reverse");
  delay(500);
  digitalWrite(IN2, LOW);
  Serial.println("brake");
  delay(500);
}
