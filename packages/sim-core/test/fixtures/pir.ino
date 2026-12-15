// PIR motion sensor OUT on D2: prints each change of the output with the time in ms.
const int PIR = 2;
int last = LOW;

void setup() {
  Serial.begin(115200);
  pinMode(PIR, INPUT);
}

void loop() {
  int now = digitalRead(PIR);
  if (now != last) {
    Serial.print(now == HIGH ? "H " : "L ");
    Serial.println(millis());
    last = now;
  }
}
