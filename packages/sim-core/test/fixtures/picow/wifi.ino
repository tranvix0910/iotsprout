// WiFi on the Pico W needs the CYW43 radio, which the simulator does not have. WiFi.begin()
// must fail cleanly and the sketch keep running.
#include <WiFi.h>

void setup() {
  Serial.begin(115200);
  while (!Serial) delay(1);
  WiFi.mode(WIFI_STA);
  WiFi.begin("iotsprout", "password");
  delay(500);
  Serial.println(WiFi.status() == WL_CONNECTED ? "connected" : "no wifi");
  pinMode(LED_BUILTIN, OUTPUT);
}

void loop() {
  digitalWrite(LED_BUILTIN, HIGH);
  delay(100);
  digitalWrite(LED_BUILTIN, LOW);
  delay(100);
}
