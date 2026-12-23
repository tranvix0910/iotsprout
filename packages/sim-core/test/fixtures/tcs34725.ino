// TCS34725 colour sensor with the Adafruit library: raw counts and the dominant colour.
#include <Wire.h>
#include <Adafruit_TCS34725.h>

Adafruit_TCS34725 tcs(TCS34725_INTEGRATIONTIME_50MS, TCS34725_GAIN_4X);

void setup() {
  Serial.begin(115200);
  if (!tcs.begin()) {
    Serial.println("no sensor");
    for (;;) {}
  }
  Serial.println("ok");
}

void loop() {
  uint16_t r, g, b, c;
  tcs.getRawData(&r, &g, &b, &c);
  const char *name = "white";
  if (c < 300) name = "black";
  else if (r > g * 2 && r > b * 2) name = "red";
  else if (g > r * 2 && g > b * 2) name = "green";
  else if (b > r * 2 && b > g * 2) name = "blue";
  Serial.print(r);
  Serial.print(' ');
  Serial.print(g);
  Serial.print(' ');
  Serial.print(b);
  Serial.print(' ');
  Serial.print(c);
  Serial.print(' ');
  Serial.println(name);
}
