---
title: A real ESP32
slug: 04-real-esp32
order: 4
summary: Try a device program in the simulator, then run it on a physical ESP32 connected to the same broker.
durationMinutes: 40
level: intermediate
parts: [led, resistor]
goals:
  - Get credentials for a physical board from the dashboard
  - Connect an ESP32 to the broker over WiFi and TLS
  - See a simulated sketch, a real board and the dashboard share one topic space
---

Everything so far ran in the simulator. The broker, though, is real: the same one a physical board can join. In this lesson you write a small device program, check it in the simulator, then put the same logic on an **ESP32**, a cheap board with WiFi built in.

You need an ESP32 dev board, a USB cable, the [Arduino IDE](https://www.arduino.cc/en/software) and a 2.4 GHz WiFi network. No ESP32? Do Step 1 and read the rest; the checks only grade the simulator part.

## Step 1: Try the device program in the simulator

The device does three things:

1. On connect, it publishes `online` (retained) on `board/status`.
2. Every second, it publishes its **uptime**, the seconds since it started, on `board/uptime`.
3. It subscribes to `board/led` and switches the LED for `on` and `off`.

Write it with what you learned in the last two lessons. For the uptime, `ultoa(millis() / 1000, text, 10)` turns the seconds into text.

What you should see: in the [dashboard](/dashboard), a Text widget on `board/uptime` counts up and a Switch on `board/led` turns the simulated LED on.

**Hint:** Use the `millis()` timer from Publish readings for the uptime, and the `onMessage` callback from Remote control for the LED.

## Step 2: Get your board's credentials

A board signs in to the broker like you sign in to a website. Open the [dashboard](/dashboard) while signed in and choose **Show board credentials** at the bottom. It shows:

| Field        | What it is                                                     |
| ------------ | -------------------------------------------------------------- |
| Host, Port   | Where the broker listens for boards, with **TLS** encryption   |
| Username     | Always `token`                                                 |
| Password     | A **token**: a signed pass that says who you are, for 30 days  |
| Topic prefix | Your space, `u/<your id>/`; a board must add it to every topic |

The token only opens your own space, so a board can never read or change anyone else's topics. Keep it private anyway: anyone with it can publish in your space until it expires. When it expires, get a new one and upload the sketch again.

What you should see: five values you will paste into the sketch.

**Hint:** If the panel says no broker is configured, this server has no MQTT broker. Run your own as described in `services/mqtt/README.md`, or keep using the simulator.

## Step 3: Program the ESP32

In the Arduino IDE, install the **esp32** boards package by Espressif (Tools → Board → Boards Manager), choose **ESP32 Dev Module**, and paste this sketch. It uses the MQTT client built into the ESP32 core, so there is no extra library to install. Fill in your WiFi name and password and the values from Step 2; `BROKER_URI` is `mqtts://<Host>:<Port>`.

```cpp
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
```

The logic is the same as in the simulator. Two things are new:

- `topic()` adds your prefix, because a real board talks to the broker directly, without the simulator doing it for you.
- The **last will** is a message the broker publishes for the board if it disappears without saying goodbye, so `board/status` turns `offline` when you unplug it.

What you should see: upload the sketch and open the Serial Monitor at 115200 baud. It prints `WiFi connected`. On the dashboard, `board/status` shows `online` and `board/uptime` counts up.

**Hint:** If it never connects, check that the WiFi is 2.4 GHz (the ESP32 has no 5 GHz radio) and that the URI starts with `mqtts://`.

## Step 4: One space, three clients

Now the dashboard, the simulated sketch and the real board all use your space. Flip the `board/led` switch on the dashboard: the LED on the real board turns on, and so does the LED in a running simulation of Step 1's sketch. Both subscribe to the same topic, and the broker delivers to every subscriber.

```blocks
title One space, three clients
row dash:io:"dashboard" br:store:"broker" sim:"simulated sketch"
row esp:"real ESP32"@2
edge dash -> br "board/led"
edge br -> sim "board/led"
edge br -> esp "board/led"
note br "last will: offline"
```

Unplug the board. After a short time `board/status` shows `offline`: the broker sent the last will.

What you should see: one switch controls both LEDs.

**Hint:** If only one of them reacts, check that both use exactly the topic `board/led`.

## Quiz

```yaml
- question: What does the board send as its MQTT password?
  options:
    - Your IoTSprout account password
    - A token from the dashboard that only opens your own topic space
    - The WiFi password
  answer: 1
  explanation: The token is signed by the server, expires, and only allows topics under u/<your id>/.
- question: Why does the real board add the topic prefix itself?
  options:
    - Because the broker only accepts topics under the user's own space, and in the simulator IoTSprout adds the prefix for you
    - To make the topic longer
    - Because the ESP32 cannot publish short topics
  answer: 0
  explanation: The simulator maps "board/led" to "u/<your id>/board/led". A real board talks to the broker directly and must do it itself.
- question: What is a last will?
  options:
    - The final message the board publishes in loop()
    - A message the broker publishes on the board's behalf if the board disconnects unexpectedly
    - A setting that deletes retained messages
  answer: 1
  explanation: The board gives the broker its last will when it connects; the broker sends it if the board vanishes.
```
