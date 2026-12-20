---
title: Publish readings
slug: 02-publish-readings
order: 2
summary: Send a sensor reading to the broker twice a second and chart it on the dashboard.
durationMinutes: 25
level: intermediate
parts: [potentiometer]
goals:
  - Publish a sensor reading at a steady rate
  - Use millis() instead of delay() so the sketch stays responsive
  - Turn a number into text with itoa
---

A connected device is most often a **sensor node**: it measures something and publishes the value again and again, so an app can show it and react. Here a knob stands in for a sensor. In the smart garden at the end of the course, the same code reads soil moisture.

## Step 1: Wire the knob

The knob (a **potentiometer**) gives a voltage between 0 V and 5 V on its middle pin. You used it in Arduino Basics.

1. Wire **SIG** (the middle pin) to **A0**.
2. Wire **VCC** to **5V**.
3. Wire **GND** to **GND**.

What you should see: the checklist ticks the three wiring checks.

**Hint:** If the reading never changes, SIG is probably on a different analog pin than the one the sketch reads.

## Step 2: Connect

Start MQTT the same way as in the last lesson: include the library, make the `mqtt` object, then call `mqtt.begin()` and wait for `mqtt.connected()` in `setup()`. Call `mqtt.loop()` at the top of `loop()`.

What you should see: the sketch compiles and runs, but publishes nothing yet.

**Hint:** Copy the first lines from your Hello, MQTT sketch; every MQTT sketch starts the same way.

## Step 3: Publish twice a second

You could publish and then `delay(500)`. But while `delay` runs, the board does nothing else, and `mqtt.loop()` cannot deliver incoming messages. Instead, check the clock:

```cpp
unsigned long lastSent = 0;   // above setup()

if (millis() - lastSent >= 500) {
  lastSent = millis();
  int percent = map(analogRead(A0), 0, 1023, 0, 100);
  char text[8];
  itoa(percent, text, 10);
  mqtt.publish("knob", text);
}
```

`millis()` is the time in milliseconds since the board started. The `if` runs once every 500 ms, and `loop()` keeps spinning in between.

A payload is text, so the number has to be turned into characters first. `itoa(percent, text, 10)` writes the number into `text` in base 10, so 42 becomes `"42"`.

```blocks
title From knob to dashboard
row knob:io:"knob" -> adc:"analogRead(A0)" -> map:"map 0–100" -> txt:"itoa → text" br:store:"broker" dash:io:"gauge, chart"
edge txt -> br "publish knob"
edge br -> dash
note txt "every 500 ms"
```

What you should see: open the [dashboard](/dashboard), add a Gauge and a Chart on the topic `knob`, then turn the knob while the sketch runs. Turned all the way up, it publishes `100`.

**Hint:** If the dashboard shows numbers up to 1023, you are publishing the raw `analogRead` value. Use `map` to turn it into 0 to 100.

## Quiz

```yaml
- question: Why use millis() instead of delay(500) between readings?
  options:
    - millis() is more accurate
    - delay() stops the whole sketch, so mqtt.loop() cannot run while it waits
    - delay() does not work with MQTT at all
  answer: 1
  explanation: With millis() the loop keeps running and only sends when the time has passed, so incoming messages are still handled.
- question: What does itoa(42, text, 10) do?
  options:
    - Writes the characters "42" into text
    - Adds 10 to 42
    - Publishes 42 on topic 10
  answer: 0
  explanation: Payloads are text, so numbers are turned into characters before publishing.
- question: Which topic name is a good choice for a garden's soil moisture?
  options:
    - "garden/moisture"
    - "#"
    - "garden/+"
  answer: 0
  explanation: "+ and # are wildcards for subscribing. You cannot publish to a topic that contains them."
```
