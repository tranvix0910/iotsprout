// TB6612FNG: motor A on PWMA D5, AIN1 D7, AIN2 D8; motor B on PWMB D6, BIN1 D4, BIN2 D2;
// STBY on D9. A full speed forward while B runs backward at half (PWM 128), then both
// short-brake, then standby. Half a second each.
const int PWMA = 5, AIN1 = 7, AIN2 = 8, PWMB = 6, BIN1 = 4, BIN2 = 2, STBY = 9;

void setup() {
  Serial.begin(115200);
  const int pins[] = {PWMA, AIN1, AIN2, PWMB, BIN1, BIN2, STBY};
  for (int p : pins) pinMode(p, OUTPUT);
  digitalWrite(STBY, HIGH);
  digitalWrite(AIN1, HIGH);
  digitalWrite(AIN2, LOW);
  analogWrite(PWMA, 255);
  digitalWrite(BIN1, LOW);
  digitalWrite(BIN2, HIGH);
  analogWrite(PWMB, 128);
  Serial.println("run");
  delay(500);
  digitalWrite(AIN2, HIGH);
  digitalWrite(BIN1, HIGH);
  Serial.println("brake");
  delay(500);
  digitalWrite(STBY, LOW);
  Serial.println("standby");
}

void loop() {}
