// A4988: STEP on D3, DIR on D4, ENABLE on D5 (active LOW). 200 steps forward, 50 back, then
// 20 steps with the outputs disabled, 100 ms apart.
const int STEP = 3, DIR = 4, EN = 5;

void pulses(int n) {
  for (int i = 0; i < n; i++) {
    digitalWrite(STEP, HIGH);
    delayMicroseconds(500);
    digitalWrite(STEP, LOW);
    delayMicroseconds(500);
  }
}

void setup() {
  Serial.begin(115200);
  pinMode(STEP, OUTPUT);
  pinMode(DIR, OUTPUT);
  pinMode(EN, OUTPUT);
  digitalWrite(EN, LOW);
  digitalWrite(DIR, HIGH);
  pulses(200);
  Serial.println("forward");
  delay(100);
  digitalWrite(DIR, LOW);
  pulses(50);
  Serial.println("back");
  delay(100);
  digitalWrite(EN, HIGH);
  digitalWrite(DIR, HIGH);
  pulses(20);
  Serial.println("disabled");
}

void loop() {}
