// KY-040 rotary encoder: CLK=D2, DT=D3, SW=D4. On each falling edge of CLK, DT HIGH means
// clockwise. Prints the position after every change and "pressed" when SW goes LOW.
const byte CLK = 2, DT = 3, SW = 4;
int position = 0;
byte lastClk;
byte lastSw;

void setup() {
  Serial.begin(115200);
  pinMode(CLK, INPUT);
  pinMode(DT, INPUT);
  pinMode(SW, INPUT_PULLUP);
  lastClk = digitalRead(CLK);
  lastSw = digitalRead(SW);
}

void loop() {
  byte clk = digitalRead(CLK);
  if (clk != lastClk && clk == LOW) {
    position += digitalRead(DT) == HIGH ? 1 : -1;
    Serial.println(position);
  }
  lastClk = clk;
  byte sw = digitalRead(SW);
  if (sw != lastSw && sw == LOW) Serial.println("pressed");
  lastSw = sw;
}
