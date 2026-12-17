// L298N: motor A on ENA D9 (PWM), IN1 D8, IN2 D7; motor B on IN3 D5, IN4 D4 with its ENB
// jumper on. Motor A full speed, then half (PWM 128), then reversed, then braked; motor B
// turns backward throughout. Half a second each.
const int ENA = 9, IN1 = 8, IN2 = 7, IN3 = 5, IN4 = 4;

void setup() {
  Serial.begin(115200);
  pinMode(ENA, OUTPUT);
  pinMode(IN1, OUTPUT);
  pinMode(IN2, OUTPUT);
  pinMode(IN3, OUTPUT);
  pinMode(IN4, OUTPUT);
  digitalWrite(IN3, LOW);
  digitalWrite(IN4, HIGH);
}

void loop() {
  digitalWrite(IN1, HIGH);
  digitalWrite(IN2, LOW);
  analogWrite(ENA, 255);
  Serial.println("full");
  delay(500);
  analogWrite(ENA, 128);
  Serial.println("half");
  delay(500);
  digitalWrite(IN1, LOW);
  digitalWrite(IN2, HIGH);
  analogWrite(ENA, 255);
  Serial.println("reverse");
  delay(500);
  digitalWrite(IN2, LOW);
  Serial.println("brake");
  delay(500);
}
