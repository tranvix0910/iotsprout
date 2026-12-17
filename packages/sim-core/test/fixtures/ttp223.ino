// TTP223 SIG on D2 mirrored on D13 and printed when it changes.
int last = -1;

void setup() {
  Serial.begin(115200);
  pinMode(2, INPUT);
  pinMode(13, OUTPUT);
}

void loop() {
  int s = digitalRead(2);
  digitalWrite(13, s);
  if (s != last) {
    Serial.println(s ? "touch" : "release");
    last = s;
  }
}
