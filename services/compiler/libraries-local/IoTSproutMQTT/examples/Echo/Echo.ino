// Subscribes to "cmd" and publishes every message it gets back on "echo".
#include <IoTSproutMQTT.h>

IoTSproutMQTT mqtt;

void onMessage(const char* topic, const uint8_t* payload, unsigned int length) {
  Serial.print(topic);
  Serial.print(": ");
  Serial.write(payload, length);
  Serial.println();
  mqtt.publish("echo", payload, length);
}

void setup() {
  Serial.begin(115200);
  if (!mqtt.begin()) Serial.println("no network module");
  while (!mqtt.connected()) delay(10);
  mqtt.onMessage(onMessage);
  mqtt.subscribe("cmd");
  mqtt.publish("status", "online", true);
}

void loop() { mqtt.loop(); }
