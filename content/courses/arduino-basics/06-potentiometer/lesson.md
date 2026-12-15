---
title: Potentiometer
slug: 06-potentiometer
order: 6
summary: Read a turning knob with analogRead and use it to set an LED's brightness.
durationMinutes: 30
level: beginner
parts: [led, resistor, potentiometer]
goals:
  - Explain how a potentiometer works as a voltage divider
  - Read an analog voltage with analogRead
  - Convert ranges with map
---

A button is either pressed or not. A knob can be anywhere in between. To read "anywhere in between" you need an **analog input**: a pin that measures a voltage, not just HIGH or LOW.

The LED is already wired to pin 9, a PWM pin, so you can set its brightness.

## Step 1: Wire the potentiometer

A **potentiometer** ("pot" for short) is a knob with three pins. Inside is a strip of resistance between the two outer pins, and a contact, the **wiper**, that slides along the strip as you turn the knob. The wiper is the middle pin, **SIG**.

1. Wire **VCC** to **5V**.
2. Wire **GND** to **GND**.
3. Wire **SIG** to **A0**, an analog input pin.

**Why this works:** the strip has 5 V at one end and 0 V at the other. The wiper picks off a voltage in between: near GND it reads close to 0 V, in the middle about 2.5 V, near VCC close to 5 V. Splitting a voltage like this is called a **voltage divider**. You will meet it again in the next lesson.

What you should see: no change yet.

**Hint:** The middle pin must go to A0. If you swap SIG with VCC or GND, turning the knob changes nothing useful. On a real board it can even be harmful: with 5V on the middle pin, turning the knob to one end connects 5V almost straight to GND.

## Step 2: Read the knob

`analogRead(A0)` measures the voltage on A0 and gives a number from **0** (0 V) to **1023** (5 V). The board's **analog-to-digital converter** (ADC) does this: it turns a voltage into a number.

In `loop()`:

```cpp
int value = analogRead(KNOB);
Serial.print("Knob: ");
Serial.println(value);
delay(100);
```

What you should see: run the simulation and open the serial monitor. Turn the knob. The number follows it: 0 all the way down, about 512 in the middle, 1023 all the way up.

**Hint:** Always 0? Check that VCC goes to 5V, and that the sketch reads the same pin the knob is wired to.

## Step 3: Set the brightness with the knob

The knob gives 0–1023, but `analogWrite` wants 0–255. `map` converts one range into another:

```cpp
int brightness = map(value, 0, 1023, 0, 255);
analogWrite(LED, brightness);
```

Read it as: "value is somewhere between 0 and 1023; give me the same spot between 0 and 255". So 512 becomes about 127.

Put these two lines after `analogRead`, before the `Serial.print`.

What you should see: turning the knob up makes the LED brighter. All the way down, it is off.

**Hint:** If the LED blinks or is always on at full, check you used `analogWrite`, not `digitalWrite`, and that the LED is on a `~` pin.

## Quiz

```yaml
- question: What range of numbers does analogRead give on an Uno?
  options:
    - 0 to 255
    - 0 to 1023
    - 0 to 5
  answer: 1
  explanation: The ADC turns 0 V to 5 V into a number from 0 to 1023.
- question: Which potentiometer pin carries the changing voltage?
  options:
    - The middle pin, SIG (the wiper)
    - VCC
    - GND
  answer: 0
  explanation: The outer pins sit at 5 V and 0 V. The wiper in the middle picks off a voltage between them.
- question: What does map(512, 0, 1023, 0, 255) give?
  options:
    - About 512
    - About 127
    - "255"
  answer: 1
  explanation: 512 is about halfway from 0 to 1023, so map gives about halfway from 0 to 255.
```
