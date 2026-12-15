---
title: Fade with PWM
slug: 04-fade-pwm
order: 4
summary: Make an LED glow brighter and dimmer with pulse-width modulation.
durationMinutes: 25
level: beginner
parts: [led, resistor]
goals:
  - Explain what PWM is and why it dims an LED
  - Find the PWM pins on the Uno
  - Use analogWrite with values from 0 to 255
---

A digital pin is either fully on or fully off. So how do you make an LED half bright? You switch it on and off so fast that your eye cannot see the flicker. That trick is called **PWM**.

## Step 1: Wire the LED to a PWM pin

**PWM** (pulse-width modulation) switches a pin on and off hundreds of times a second. The **duty cycle** is how much of each on-off cycle the pin spends on:

| Duty cycle | What the LED does             |
| ---------- | ----------------------------- |
| 0%         | always off                    |
| 25%        | on a quarter of the time: dim |
| 100%       | always on: full brightness    |

Your eye averages the fast flicker, so the LED looks dimmer or brighter.

Only some pins can do PWM. On the Uno they are pins **3, 5, 6, 9, 10 and 11**, marked with a `~` on the board.

The resistor and LED are placed and partly wired. Wire **pin 9** to the free end of the resistor (r1 pin 1).

What you should see: no light yet.

**Hint:** Pins 8, 12 and 13 have no `~`. On those pins `analogWrite` can only switch fully on or fully off.

## Step 2: Set a brightness

`analogWrite(pin, value)` starts PWM on a pin. The value goes from **0** (always off) to **255** (always on). So 64 is about 25%, and 128 is about 50%.

Try it in `loop()`:

```cpp
analogWrite(LED, 50);
```

Why 255? The board stores the value in one **byte**. A byte is made of 8 **bits**, and a bit is a single 0 or 1. The largest number 8 bits can hold is 255.

What you should see: the LED glows dimly. Try 10, 128 and 255, and compare.

**Hint:** If every value gives the same full brightness, the LED is probably not on a `~` pin. Check that the wire goes to pin 9.

## Step 3: Fade up and down

Replace the line from Step 2 with two for loops:

```cpp
for (int brightness = 0; brightness <= 255; brightness += 5) {
  analogWrite(LED, brightness);
  delay(10);
}
for (int brightness = 255; brightness >= 0; brightness -= 5) {
  analogWrite(LED, brightness);
  delay(10);
}
```

The first loop counts up 0, 5, 10 … 255. `brightness <= 255` means "brightness is less than or equal to 255", so 255 itself is included. `brightness += 5` means "add 5 to brightness". The second loop counts down with `-= 5` ("take 5 away"), and keeps going while `brightness >= 0`, "greater than or equal to 0". Each value is shown for 10 ms, so one fade takes about half a second: 52 steps × 10 ms.

What you should see: the LED smoothly gets brighter, then dimmer, like breathing.

When you check your work, the checker looks at the LED at fixed moments, so keep these exact numbers: steps of 5, and `delay(10)` for each step. Other fades, like the Fade example on arduino.cc, work fine on a real board but have different timing.

**Hint:** If the LED jumps from bright straight to dark, the second loop is missing. If it only blinks, check that you used `analogWrite`, not `digitalWrite`.

## Quiz

```yaml
- question: How does PWM make an LED look half as bright?
  options:
    - It lowers the voltage to 2.5 V
    - It switches the pin on and off very fast, on for about half of the time
    - It turns off half of the LED
  answer: 1
  explanation: The pin is still either 0 V or 5 V. It is on about half the time, and your eye averages the flicker.
- question: Which of these pins can do PWM on an Uno?
  options:
    - Pin 8
    - Pin 9
    - Pin 13
  answer: 1
  explanation: PWM pins are marked ~ on the board, 3, 5, 6, 9, 10 and 11.
- question: What does analogWrite(LED, 255) do?
  options:
    - The LED is always on, full brightness
    - The LED is off
    - The LED is at half brightness
  answer: 0
  explanation: 255 is the largest value, a duty cycle of 100%.
```
