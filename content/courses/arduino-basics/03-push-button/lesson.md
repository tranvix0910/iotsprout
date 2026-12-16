---
title: Push button
slug: 03-push-button
order: 3
summary: Read a push button and turn an LED on while it is pressed.
durationMinutes: 25
level: beginner
parts: [led, resistor, pushbutton]
goals:
  - Wire a push button to a digital input
  - Understand floating pins and what a pull-up resistor does
  - Use digitalRead and if / else
---

So far the board only talked. Now it will listen. A pin set as an **input** can tell whether it is at 5 V (HIGH) or 0 V (LOW). That is a **digital input**.

The LED on pin 13 is already wired for you, just like in Blink.

## Step 1: Wire the button

A **push button** connects two wires while you hold it down, and disconnects them when you let go.

This button has four legs in two pairs. Legs **1.l** and **1.r** are always connected to each other inside the button. So are **2.l** and **2.r**. Pressing the button connects pair 1 to pair 2.

1. Wire **pin 2** to leg **1.l**.
2. Wire leg **2.r** to **GND**.

Now pressing the button connects pin 2 to GND.

What you should see: nothing changes yet.

**Hint:** Use one leg from each pair: a "1" leg and a "2" leg. If you wire 1.l and 1.r, the two wires are always connected and the button does nothing.

## Step 2: Add a pull-up

When the button is pressed, pin 2 is connected to GND, so it reads LOW. But when the button is released, pin 2 is connected to nothing. A pin connected to nothing is **floating**: it picks up electrical noise and can read HIGH or LOW at random.

The fix is a **pull-up resistor**: a resistor from the pin to 5 V. It gently pulls the pin up to HIGH when nothing else is connected. When you press the button, the direct path to GND wins over the gentle pull, and the pin reads LOW.

The Uno has a pull-up resistor built into every pin. Switch it on in `setup()`:

```cpp
pinMode(BUTTON, INPUT_PULLUP);
```

`BUTTON` is a **constant**: a variable marked `const` that never changes. The starter code sets `const int BUTTON = 2;` so the code says what the pin is for.

With a pull-up, the button works "upside down":

| Button   | Pin 2 reads |
| -------- | ----------- |
| released | HIGH        |
| pressed  | LOW         |

What you should see: still nothing, until the next step.

**Hint:** With plain `INPUT` instead of `INPUT_PULLUP`, the pin floats while the button is up. The simulator reads a floating pin as LOW, so the LED turns on without a press.

## Step 3: Turn the LED on while pressed

`digitalRead(BUTTON)` gives HIGH or LOW. Use `if` to choose what to do:

```cpp
if (digitalRead(BUTTON) == LOW) {
  digitalWrite(LED, HIGH);
} else {
  digitalWrite(LED, LOW);
}
```

`==` asks "is it equal?". A single `=` would put a value into a variable instead, which is a different thing. The code in the first `{ }` runs when the answer is yes; the code after `else` runs when it is no.

What you should see: run the simulation and hold the button. The LED is on while you hold it and off when you let go.

**Hint:** If the LED does the opposite of the button, you are checking for HIGH. With a pull-up, pressed means LOW.

## Quiz

```yaml
- question: What does a floating input pin read?
  options:
    - Always HIGH
    - Always LOW
    - Random values, because it is not connected to anything
  answer: 2
  explanation: A pin connected to nothing picks up noise. A pull-up or pull-down resistor gives it a definite level.
- question: With INPUT_PULLUP and the button wired to GND, what does the pin read when the button is pressed?
  options:
    - HIGH
    - LOW
  answer: 1
  explanation: Pressing connects the pin straight to GND, which wins over the weak pull-up, so it reads LOW.
- question: What is the difference between = and == in Arduino code?
  options:
    - There is no difference
    - "= stores a value in a variable; == checks whether two values are equal"
    - "== stores a value; = checks whether two values are equal"
  answer: 1
  explanation: "if (x == 3) asks a question. x = 3 changes x."
```
