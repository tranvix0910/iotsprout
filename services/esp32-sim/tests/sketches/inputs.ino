// Button on GPIO4 (to GND, internal pull-up), potentiometer on GPIO34, LED on GPIO5 (PWM).
volatile int presses = 0;
void onPress() { presses++; }

void setup() {
  Serial.begin(115200);
  pinMode(4, INPUT_PULLUP);
  attachInterrupt(4, onPress, FALLING);
  Serial.printf("boot button=%d\n", digitalRead(4));
}

void loop() {
  int pot = analogRead(34);
  analogWrite(5, pot / 16);
  Serial.printf("button=%d presses=%d pot=%d mv=%lu\n", digitalRead(4), presses, pot,
                analogReadMilliVolts(34));
  delay(200);
}
