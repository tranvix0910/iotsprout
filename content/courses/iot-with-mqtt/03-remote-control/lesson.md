---
title: Remote control
slug: 03-remote-control
order: 3
summary: Subscribe to a topic and switch an LED from the dashboard.
durationMinutes: 25
level: intermediate
parts: [led, resistor]
goals:
  - Subscribe to a topic and handle incoming messages in a callback
  - Compare a payload with a word safely
  - Report the device's state back with a retained message
---

Publishing sends data out. **Subscribing** is the other direction: the sketch tells the broker "send me every message on this topic". That is how a dashboard, a phone or another device controls your board.

The LED on pin ~9 is already wired for you.

## Step 1: Subscribe

Start MQTT as before, then subscribe in `setup()`:

```cpp
mqtt.subscribe("led");
```

A subscription can also use **wildcards**: `+` matches one level (`garden/+` gets `garden/moisture` and `garden/pump`), and `#` matches everything below (`garden/#`). Here one exact topic is enough.

What you should see: the checklist ticks "The sketch subscribes".

**Hint:** Subscribe after `mqtt.connected()` is true, or the broker never hears about it.

## Step 2: Handle messages

When a message arrives, the library calls a function you choose, called a **callback**. Write it above `setup()`:

```cpp
void onMessage(const char* topic, const uint8_t* payload, unsigned int length) {
  if (strcmp(topic, "led") != 0) return;
  if (is(payload, length, "on")) digitalWrite(LED, HIGH);
  else if (is(payload, length, "off")) digitalWrite(LED, LOW);
}
```

and register it in `setup()` with `mqtt.onMessage(onMessage);`.

A payload is a list of bytes with a length, not a normal string with an end marker, so compare it with `memcmp`. The helper `is` checks the length and the bytes:

```cpp
bool is(const uint8_t* payload, unsigned int length, const char* word) {
  return length == strlen(word) && memcmp(payload, word, length) == 0;
}
```

`strcmp` returns 0 when two strings are equal. Add `#include <string.h>` for these functions.

What you should see: nothing changes yet, because the messages are still waiting.

**Hint:** Payloads are case-sensitive. The dashboard switch sends `on`, not `ON`.

## Step 3: Let messages in, and report back

Messages wait inside the network module until the sketch asks for them. `mqtt.loop()` does that, and calls `onMessage` for each one. Call it at the top of `loop()`, and never block `loop()` for long.

A good device also says what it did. After switching the LED, publish its new state, retained, on `led/state`:

```cpp
mqtt.publish("led/state", "on", true);
```

```blocks
title Switch in, state out
row sw:io:"Switch widget" br:store:"broker" lp:"mqtt.loop()" -> cb:"onMessage()" -> led:plant:"LED pin 9"
edge sw -> br "led"
edge br -> lp "on / off"
back cb -> br "led/state"
note br "retains led/state"
```

What you should see: open the [dashboard](/dashboard), add a Switch on `led` and a Text widget on `led/state`. Flip the switch: the LED in the simulator follows, and the text shows the state the board reported.

**Hint:** If the LED never reacts, check that `mqtt.loop();` is inside `loop()`.

## Quiz

```yaml
- question: Which subscription receives both garden/moisture and garden/pump, but not garden/pump/speed?
  options:
    - garden/#
    - garden/+
    - garden
  answer: 1
  explanation: "+ matches exactly one level. # would also match garden/pump/speed."
- question: When does onMessage run?
  options:
    - As soon as the message reaches the broker
    - During mqtt.loop(), once for each waiting message
    - Only in setup()
  answer: 1
  explanation: The library hands messages to the callback when the sketch calls mqtt.loop().
- question: Why does the board publish led/state after switching the LED?
  options:
    - So the dashboard shows what the board actually did, not only what was asked
    - Because MQTT requires a reply to every message
    - To turn the LED off again
  answer: 0
  explanation: A command can be lost or refused. A state report from the device shows the truth.
```
