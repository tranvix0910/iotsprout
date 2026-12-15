---
title: Light sensor
slug: 07-light-sensor
order: 7
summary: Build a night light that switches on by itself when it gets dark.
durationMinutes: 30
level: beginner
parts: [led, resistor, photoresistor]
goals:
  - Explain how a photoresistor and a fixed resistor make a voltage divider
  - Read a sensor with analogRead
  - Make a decision with a threshold
---

A **sensor** is a part that measures something about the world and turns it into a voltage. In this lesson you use a light sensor to build a night light: dark room, light on; bright room, light off.

The LED is already wired to pin 13.

## Step 1: Wire the light sensor

The sensor is a small board with a **photoresistor** on it, also called an LDR (light-dependent resistor). Its resistance changes with light:

| Light       | Photoresistor                  |
| ----------- | ------------------------------ |
| bright room | low resistance, under 1 kΩ     |
| dark        | high resistance, 50 kΩ or more |

(kΩ means kilo-ohm, 1000 Ω.)

The board connects the photoresistor **in series** with a fixed 10 kΩ resistor, between 5 V and GND. In series means one after the other, so the same current flows through both. That is a **voltage divider**, just like the potentiometer: the voltage in the middle depends on how the two resistances compare. Here, more light lowers the photoresistor's resistance, so the middle point, pin **AO**, rises toward 5 V. Less light lets it fall toward 0 V.

1. Wire **VCC** to **5V**.
2. Wire **GND** to **GND**.
3. Wire **AO** (analog out) to **A0**.

Leave **DO** unwired. It is a digital output this lesson does not use.

What you should see: no change yet.

**Hint:** AO and DO sit next to each other. AO is the one that gives a changing voltage.

## Step 2: Read the light level

Print the reading, as you did with the knob:

```cpp
int light = analogRead(SENSOR);
Serial.print("Light: ");
Serial.println(light);
delay(100);
```

What you should see: run the simulation and open the serial monitor. Move the light slider on the sensor. In a bright room (500 lux) the number is about 960. Near darkness (1 lux) it drops to about 170. **Lux** is the unit of brightness: a living room is about 100–500 lux, full sunlight over 10 000.

On real sensor boards the divider is often the other way round: more light gives a **smaller** number. That is why you print the reading first. Always check which way your sensor goes before you pick a threshold.

**Hint:** Write down the number for "bright" and for "dark". You need them in the next step.

## Step 3: Switch the LED on in the dark

A **threshold** is the value where your sketch changes its mind. Add a constant at the top:

```cpp
const int DARK = 300;   // readings below this count as dark
```

and after printing, in `loop()`:

```cpp
if (light < DARK) {
  digitalWrite(LED, HIGH);
} else {
  digitalWrite(LED, LOW);
}
```

`<` means "less than". So when the reading is below 300, the LED turns on.

What you should see: slide the light down. The LED turns on. Slide it back up. The LED turns off.

**Hint:** If the LED is on in the light and off in the dark, the comparison is the wrong way round. In the simulator, use `<`, not `>`. On a real sensor where more light gives a smaller number, it is the other way round.

## Quiz

```yaml
- question: What happens to a photoresistor's resistance when the light gets brighter?
  options:
    - It goes down
    - It goes up
    - It stays the same
  answer: 0
  explanation: Light frees up charges inside the photoresistor's material, so it conducts better and its resistance drops.
- question: Why does the sensor board pair the photoresistor with a fixed 10 kΩ resistor?
  options:
    - To protect the photoresistor from sunlight
    - To make a voltage divider, so a change in resistance becomes a change in voltage the board can read
    - To make the LED brighter
  answer: 1
  explanation: analogRead measures voltage, not resistance. The divider turns resistance into voltage.
- question: "With if (light < 300), when does the LED turn on?"
  options:
    - When the reading is above 300
    - When the reading is below 300, that is, when it is dark
    - Always
  answer: 1
  explanation: "< means less than. A low reading means little light."
```
