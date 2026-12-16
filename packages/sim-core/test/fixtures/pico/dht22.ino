// DHT22 on GP2 read with the DHT library, printed on USB Serial every 2 s.
#include <DHT.h>

DHT dht(2, DHT22);

void setup() {
  Serial.begin(115200);
  while (!Serial) delay(1);
  dht.begin();
}

void loop() {
  float t = dht.readTemperature();
  float h = dht.readHumidity();
  Serial.print("T=");
  Serial.print(t, 1);
  Serial.print(" H=");
  Serial.println(h, 1);
  delay(2000);
}
