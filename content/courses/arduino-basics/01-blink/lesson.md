---
title: Blink
slug: 01-blink
order: 1
summary: Wire your first LED and write a program that turns it on and off.
durationMinutes: 20
level: beginner
parts: [led, resistor]
goals:
  - Wire an LED with a resistor to an Arduino pin
  - Know why an LED needs a resistor
  - Use pinMode, digitalWrite and delay
---

An **Arduino Uno** is a small computer on a board. It runs one program, called a **sketch**, over and over. Along its edges are **pins**: metal contacts where you connect parts. A pin can switch between 0 volts and 5 volts. **Voltage** is the "push" that makes electricity flow, measured in volts (V).

In this lesson you will make a light blink. It is the "Hello, world" of electronics.

## Step 1: Wire the LED

An **LED** (light-emitting diode) is a light that only lets electricity flow one way. It has two legs:

- the **anode** (A), the longer leg, is the + side;
- the **cathode** (C), the shorter leg, is the − side.

Electricity must flow in through the anode and out through the cathode, or the LED stays dark.

Build this loop:

1. Wire **pin 13** to one end of the **resistor**.
2. Wire the other end of the resistor to the LED's **anode (A)**.
3. Wire the LED's **cathode (C)** to a **GND** pin on the board.

![Pin 13 goes to the resistor, the resistor to the LED's long leg, and the short leg back to GND](images/blink-wiring.svg)

**Why the resistor?** **Current** is how much electricity flows, measured in milliamps (mA). An LED has almost no resistance of its own, so on its own it would let far too much current through and burn out. It could also damage the pin. A **resistor** limits the current. Its size is measured in ohms (Ω). A red LED uses about 2 V, so the resistor gets the other 3 V: current = voltage ÷ resistance (this rule is called **Ohm's law**), so 3 V ÷ 220 Ω ≈ 0.014 A, or 14 mA. That is bright and safe. It does not matter which side of the LED the resistor is on, as long as it is in the loop.

**GND** (ground) is the 0 V side of the board. Every circuit needs a path back to GND, because electricity only flows in a closed loop.

What you should see: nothing yet. The LED needs a program to turn pin 13 on.

**Hint:** If the editor warns "led1 has no resistor", the LED is wired straight to the pin. Put the resistor between pin 13 and the anode.

## Step 2: Make pin 13 an output

Open the code. Every sketch has two parts:

- `setup()` runs **once** when the board starts;
- `loop()` runs **again and again** after that, forever.

A pin can be an **input** (it listens) or an **output** (it sends out a voltage). Pins start as inputs, so tell the board that pin 13 is an output. Inside `setup()`, write:

```cpp
pinMode(13, OUTPUT);
```

Every line of code ends with a semicolon `;`. Text after `//` is a **comment**: a note for people that the board ignores.

What you should see: still nothing. The pin is ready but still at 0 V.

**Hint:** Spelling and capital letters matter. It is `pinMode` with a capital M, and `OUTPUT` in capitals.

## Step 3: Blink

Inside `loop()`, write:

```cpp
digitalWrite(13, HIGH);
delay(500);
digitalWrite(13, LOW);
delay(500);
```

- `digitalWrite(13, HIGH)` sets pin 13 to 5 V. Current flows through the resistor and LED to GND, and the LED lights up.
- `digitalWrite(13, LOW)` sets pin 13 to 0 V. No push, no current, no light.
- `delay(500)` makes the board wait 500 **milliseconds** (ms). 1000 ms is one second.

Because `loop()` repeats, the LED is on for half a second, off for half a second, forever.

What you should see: run the simulation. The LED blinks once a second. It should look like this finished example:

```simulator
solution
```

**Hint:** Without the delays the LED would switch faster than your eye can see and just look dim. Change both delays to 100 to make it blink fast. Any blink you can see passes the check, so other delays are fine too.

## Quiz

```yaml
- question: Why does the LED need a resistor?
  options:
    - To make the LED a different color
    - To limit the current so the LED and the pin are not damaged
    - To store electricity for later
    - To make the LED blink
  answer: 1
  explanation: An LED barely resists current on its own. The resistor keeps the current at a safe level, about 14 mA with 220 Ω.
- question: Which LED leg should connect toward the Arduino pin?
  options:
    - The anode (longer leg)
    - The cathode (shorter leg)
    - Either one, LEDs work both ways
  answer: 0
  explanation: Current flows into the anode and out of the cathode. Turned around, the LED stays dark.
- question: What happens if you forget pinMode(13, OUTPUT)?
  options:
    - The board refuses to run the sketch
    - The LED is brighter
    - Pin 13 stays an input, so digitalWrite cannot light the LED
  answer: 2
  explanation: Pins start as inputs. An input pin cannot send out enough current to light the LED properly, so it stays dark or glows very faintly.
```
