---
title: Hello, MQTT
slug: 01-hello-mqtt
order: 1
summary: Send your first messages to an MQTT broker and see them on the dashboard.
durationMinutes: 20
level: intermediate
parts: []
goals:
  - Explain what a broker, a topic and a message are
  - Publish a message from a sketch with the IoTSproutMQTT library
  - Know when to use a retained message
---

In Arduino Basics your board talked to you over a USB cable. In the **internet of things** (IoT), devices talk to each other and to apps over a network. This course uses **MQTT**, the most common way small devices send messages.

MQTT works like a notice board. Devices never talk to each other directly. Every message goes to a server called the **broker**, which passes it on to whoever asked for it.

```blocks
title Publish, broker, subscribe
row uno:"Uno sketch" br:store:"broker" dash:io:"dashboard"
edge uno -> br "publish hello"
edge br -> dash "to subscribers"
note br "keeps retained"
```

This lesson needs only the board. Sign in so your messages go to the real IoTSprout broker; signed out, they stay inside the page, which is fine for learning.

## Step 1: Start the library

Each message has a **topic**, a name like `hello` or `garden/moisture`, and a **payload**, the content. Levels in a topic are separated by `/`.

In the simulator, the **IoTSproutMQTT** library gives your sketch a network connection. Add it at the top of the sketch and make one `mqtt` object:

```cpp
#include <IoTSproutMQTT.h>

IoTSproutMQTT mqtt;
```

In `setup()`, start it and wait until the connection is up:

```cpp
mqtt.begin();
while (!mqtt.connected()) delay(10);
```

`while (!mqtt.connected())` repeats `delay(10)` as long as the board is **not** connected. A message sent before that would be lost.

What you should see: the sketch compiles. Nothing is sent yet.

**Hint:** The include line uses angle brackets, `<IoTSproutMQTT.h>`, and the name is case-sensitive.

## Step 2: Publish a message

**Publishing** means sending a message to a topic:

```cpp
mqtt.publish("hello", "Hello from my Uno!");
```

The first text is the topic, the second is the payload. Your topics live in your own space on the broker: `hello` in your sketch is `u/<your id>/hello` on the broker, so nobody else can read or overwrite your messages.

What you should see: run the sketch and open the **Network** tab under the editor. A line shows `hello Hello from my Uno!`.

**Hint:** Topics are case-sensitive. `Hello` and `hello` are two different topics.

## Step 3: Keep a status message

A normal message reaches only the apps listening at that moment. A **retained** message is kept by the broker, and anyone who subscribes later gets it straight away. It is perfect for a status such as "online":

```cpp
mqtt.publish("status", "online", true);
```

The `true` at the end asks the broker to retain it. Also add `mqtt.loop();` inside `loop()`. It does the library's housekeeping and delivers incoming messages; every MQTT sketch calls it all the time.

What you should see: the Network tab shows `status online (retained)`. Open the [dashboard](/dashboard) in another tab and add a Text widget on `status`: it shows `online` even though the message was sent before the dashboard opened.

**Hint:** Without `true`, the message is not retained and a dashboard opened later shows nothing for `status`.

## Quiz

```yaml
- question: Who passes MQTT messages from one device to another?
  options:
    - The devices send them to each other directly
    - The broker
    - The USB cable
  answer: 1
  explanation: Every client connects to the broker. Publishers send to it and it forwards each message to the subscribers of that topic.
- question: What is a retained message?
  options:
    - A message the broker keeps and gives to clients that subscribe later
    - A message that is sent twice
    - A message only the sender can read
  answer: 0
  explanation: The broker keeps the last retained message of each topic, so a dashboard opened later still sees the current status.
- question: Why does the sketch wait for mqtt.connected() before publishing?
  options:
    - To save power
    - Because a message published before the connection is up is lost
    - Because publish() only works inside loop()
  answer: 1
  explanation: Until the connection is up there is nowhere to send the message.
```
