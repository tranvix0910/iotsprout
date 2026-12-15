// Rotary phone dial: DIAL (off-normal) on D2, PULSE on D3, both to GND with pull-ups.
// Counts the pulse contact opening while the dial is off normal, prints the digit at the end.
const int DIAL = 2;
const int PULSE = 3;

void setup() {
  Serial.begin(115200);
  pinMode(DIAL, INPUT_PULLUP);
  pinMode(PULSE, INPUT_PULLUP);
}

int count = 0;
bool lastPulse = false;
bool dialing = false;

void loop() {
  bool off = digitalRead(DIAL) == LOW;
  bool open = digitalRead(PULSE) == HIGH;
  if (off) {
    dialing = true;
    if (open && !lastPulse) count++;
  } else if (dialing) {
    Serial.println(count % 10);
    count = 0;
    dialing = false;
  }
  lastPulse = open;
}
