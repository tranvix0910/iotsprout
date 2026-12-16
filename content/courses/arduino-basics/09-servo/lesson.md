---
title: Servo
slug: 09-servo
order: 9
summary: Move a servo motor's arm to exact angles with the Servo library.
durationMinutes: 25
level: beginner
parts: [servo]
goals:
  - Explain how a servo knows which angle to turn to
  - Use a library with #include
  - Move a servo with attach and write
---

A normal motor just spins. A **servo** is a motor that turns to an exact angle, between 0 and 180 degrees, and holds it there. Servos move robot arms, steering wheels on model cars and the flaps on model planes.

## Step 1: Wire the servo

A servo has three wires:

| Wire    | What it is for                   | Wire it to |
| ------- | -------------------------------- | ---------- |
| **GND** | the 0 V return path              | GND        |
| **V+**  | power for the motor              | 5V         |
| **PWM** | the signal that says which angle | pin 9      |

The motor gets its power from V+, not from the signal pin. The signal pin only carries a message, so it needs very little current.

The signal wire is labelled PWM, but this is not the `analogWrite` brightness signal from lesson 4. A servo needs its own kind of pulse, which you will make with a library in the next step. That library works on any digital pin, not only the `~` pins.

On a real board, a small servo like the SG90 can run from the 5V pin. A bigger servo draws more current than the board can give, which can make the board restart. Give it its own power supply, and join that supply's GND to the board's GND.

What you should see: the arm does not move yet.

**Hint:** Three wires, three different board pins. If V+ is not connected, the servo has no power and cannot move.

## Step 2: Attach the servo

The servo understands a special signal. Fifty times a second (every 20 ms), the board sends a short **pulse**, a moment of HIGH. The length of the pulse is the angle:

| Pulse length | Angle |
| ------------ | ----- |
| about 0.5 ms | 0°    |
| about 1.5 ms | 90°   |
| about 2.5 ms | 180°  |

Timing those pulses by hand is hard, so use a **library**: ready-made code that someone has already written and tested. Put this at the very top of the sketch:

```cpp
#include <Servo.h>

Servo arm;
```

`#include` adds the Servo library to your sketch. `Servo arm;` makes an **object** called `arm`: one servo you can control.

In `setup()`, tell it which pin the signal wire is on:

```cpp
arm.attach(9);
```

The dot means "ask `arm` to do something".

What you should see: run the simulation. The arm moves to the middle, 90°, which is where the library starts.

**Hint:** Without `arm.attach(9)` the library sends no pulses, and the servo does not know where to go.

## Step 3: Move it

`arm.write(angle)` sets the angle in degrees. In `loop()`:

```cpp
arm.write(0);
delay(1000);
arm.write(90);
delay(1000);
arm.write(180);
delay(1000);
```

The delays give the motor time to get there: a real servo needs about 0.1 s for every 60°.

Angles outside 0–180 are cut off at the ends: `arm.write(200)` acts like `arm.write(180)`.

What you should see: the arm moves to 0°, 90° and 180°, staying one second at each, then jumps back to 0°.

**Hint:** If the arm hardly moves or shakes in place, check that every `arm.write` has a `delay(1000)` after it. Without the waits the arm gets a new angle before it can reach the last one.

## Quiz

```yaml
- question: How does a servo know which angle to turn to?
  options:
    - From the voltage on its V+ wire
    - From the length of the pulse on its signal wire
    - From the number of wires connected
  answer: 1
  explanation: A pulse of about 1.5 ms every 20 ms means 90°. Shorter pulses mean smaller angles, longer ones larger angles.
- question: What does #include <Servo.h> do?
  options:
    - Adds the Servo library, ready-made code for controlling servos
    - Moves the servo to 0°
    - Connects the servo to pin 9
  answer: 0
  explanation: A library gives you tested code like attach() and write(), so you do not have to time the pulses yourself.
- question: Which wire powers the servo's motor?
  options:
    - PWM
    - GND
    - V+
  answer: 2
  explanation: V+ carries the power. The PWM wire only carries the angle signal.
```
