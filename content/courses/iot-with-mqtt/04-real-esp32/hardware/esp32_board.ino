// The "Real ESP32" lesson's program for a physical ESP32 (Arduino core 3.x).
// It does what the simulated sketch does, over WiFi and TLS to the IoTSprout broker.
// Fill in the five values below from the dashboard's "Connect a real board" panel.
#include <WiFi.h>
#include <esp_crt_bundle.h>  // the usual public certificate authorities
#include <mqtt_client.h>      // ESP-IDF's MQTT client, built into the ESP32 core
#include <string.h>

const char* WIFI_NAME = "your-wifi";
const char* WIFI_PASSWORD = "your-wifi-password";
const char* BROKER_URI = "mqtts://mqtt.example.org:8883";  // Host and Port (TLS)
const char* TOKEN = "paste-the-password-here";             // Password
const char* PREFIX = "u/your-user-id/";                    // Topic prefix

const int LED = 2;  // the blue LED on most ESP32 dev boards

esp_mqtt_client_handle_t client;
bool online = false;
unsigned long lastSent = 0;

// Topics in the sketch are relative, like in the simulator; the prefix is added here.
String topic(const char* name) { return String(PREFIX) + name; }

void publish(const char* name, const char* payload, bool retain = false) {
  esp_mqtt_client_publish(client, topic(name).c_str(), payload, 0, 0, retain);
}

void onEvent(void*, esp_event_base_t, int32_t id, void* data) {
  auto* e = static_cast<esp_mqtt_event_handle_t>(data);
  if (id == MQTT_EVENT_CONNECTED) {
    online = true;
    esp_mqtt_client_subscribe(client, topic("board/led").c_str(), 0);
    publish("board/status", "online", true);
  } else if (id == MQTT_EVENT_DISCONNECTED) {
    online = false;
  } else if (id == MQTT_EVENT_DATA) {
    String t(e->topic, e->topic_len);
    if (t == topic("board/led")) {
      bool on = e->data_len == 2 && memcmp(e->data, "on", 2) == 0;
      digitalWrite(LED, on ? HIGH : LOW);
    }
  }
}

void setup() {
  pinMode(LED, OUTPUT);
  Serial.begin(115200);
  WiFi.begin(WIFI_NAME, WIFI_PASSWORD);
  while (WiFi.status() != WL_CONNECTED) delay(200);
  Serial.println("WiFi connected");

  esp_mqtt_client_config_t config = {};
  config.broker.address.uri = BROKER_URI;
  // Trust the usual public certificate authorities (for a broker with a real certificate).
  config.broker.verification.crt_bundle_attach = esp_crt_bundle_attach;
  config.credentials.username = "token";
  config.credentials.authentication.password = TOKEN;
  // If the broker goes away, it publishes "offline" for us.
  static String will = topic("board/status");
  config.session.last_will.topic = will.c_str();
  config.session.last_will.msg = "offline";
  config.session.last_will.retain = 1;
  client = esp_mqtt_client_init(&config);
  esp_mqtt_client_register_event(client, MQTT_EVENT_ANY, onEvent, nullptr);
  esp_mqtt_client_start(client);  // connects, and reconnects on its own
}

void loop() {
  if (online && millis() - lastSent >= 1000) {
    lastSent = millis();
    char text[12];
    ultoa(millis() / 1000, text, 10);
    publish("board/uptime", text);
  }
}
