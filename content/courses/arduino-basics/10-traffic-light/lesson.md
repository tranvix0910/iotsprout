---
title: "Final project: traffic light"
slug: 10-traffic-light
order: 10
summary: Combine LEDs, a button and timing into a pedestrian crossing.
durationMinutes: 40
level: beginner
parts: [led, resistor, pushbutton]
goals:
  - Plan a project as a sequence of states
  - Combine outputs, an input and delays in one sketch
  - Write your own function
---

Time to put it all together. You will build a pedestrian crossing. Cars see a traffic light. When someone presses the button, the light goes from green to yellow to red, waits so people can cross, and turns green again.

You already know every piece: LEDs with resistors (lesson 1 and 2), a button with a pull-up (lesson 3) and timing with delay.

## Step 1: Wire the lights and the button

Wire each LED with its own 220 Ω resistor, and the button to pin 2:

| Part              | Board pin | Path                                |
| ----------------- | --------- | ----------------------------------- |
| red LED (led1)    | 12        | pin 12 → r1 → anode → cathode → GND |
| yellow LED (led2) | 11        | pin 11 → r2 → anode → cathode → GND |
| green LED (led3)  | 10        | pin 10 → r3 → anode → cathode → GND |
| button (btn)      | 2         | pin 2 → leg 1.l; leg 2.r → GND      |

What you should see: no lights yet.

**Hint:** Check each LED's color against the table. Swapping two wires is easy to do and hard to spot later.

## Step 2: Plan the states and set up the pins

A **state** is one situation the system can be in. A traffic light has a few, and moves between them in a fixed order:

| State        | Red | Yellow | Green | How long                    |
| ------------ | --- | ------ | ----- | --------------------------- |
| Cars drive   | off | off    | on    | until the button is pressed |
| Get ready    | off | on     | off   | 1 second                    |
| People cross | on  | off    | off   | 3 seconds                   |

Then it goes back to "Cars drive". Writing a table like this before you code is how engineers plan.

```blocks
title The crossing states
row cars:state:"Cars drive" ready:state:"Get ready" cross:state:"People cross"
edge cars -> ready "button pressed"
edge ready -> cross "1 s"
back cross -> cars "3 s"
```

In `setup()`, make the three LED pins outputs and the button pin `INPUT_PULLUP`. Then start in the first state:

```cpp
digitalWrite(GREEN, HIGH);
```

What you should see: the green LED is on.

**Hint:** Without `INPUT_PULLUP` the button pin floats. The sketch then thinks someone pressed the button and starts changing lights by itself.

## Step 3: Write the crossing sequence

A **function** is a named block of code you can run with one line. You already use functions like `digitalWrite`. Now write your own. Below `loop()`, start it like this:

```cpp
void letPeopleCross() {
  // Get ready: green off, yellow on, for 1 second
  digitalWrite(GREEN, LOW);
  digitalWrite(YELLOW, HIGH);
  delay(1000);

  // People cross: your turn

  // Back to "Cars drive": your turn
}
```

`void` means the function gives no value back. The code between `{ }` runs from top to bottom when the function is called.

Finish the function yourself, using the state table. For "People cross", turn yellow off, turn red on and wait 3 seconds. Then go back to "Cars drive": red off, green on. Each light that turns on must also turn off at the right moment, or two lights end up on at once.

In `loop()`, run it when the button is pressed:

```cpp
if (digitalRead(BUTTON) == LOW) {
  letPeopleCross();
}
```

What you should see: green. Press the button: yellow for one second, red for three, then green again.

When you check your work, the checker presses the button and watches for yellow, then red, then green again. Other durations pass too: yellow for 0.3 to 3 seconds, red for 1 to 5 seconds.

**Hint:** Walk through the state table one row at a time. For each row, write one `digitalWrite` for every LED that changes, then one `delay` for how long the row lasts. If two lights are on together, one `LOW` is missing.

## Step 4: Ideas to go further

Your traffic light works. Some ideas to try on your own, after you check your work:

- Add a second pair of LEDs, red and green, for the pedestrians.
- Make the buzzer from lesson 8 beep while people may cross, as real crossings do for blind people.
- Make sure the light stays green for at least 5 seconds between crossings, so cars are not stopped all the time.

**Hint:** Keep a copy of the working version first. Change one thing at a time, and run the simulation after each change.

## Quiz

```yaml
- question: What is a state in this project?
  options:
    - One situation the system can be in, like "cars drive" or "people cross"
    - The number of LEDs
    - The pin a part is wired to
  answer: 0
  explanation: The traffic light moves between a few fixed states in a fixed order.
- question: Why does the button use INPUT_PULLUP?
  options:
    - It makes the button light up
    - It keeps the pin HIGH while the button is up, so the sketch does not see presses that never happened
    - It makes the LEDs brighter
  answer: 1
  explanation: Without a pull-up the pin floats and can read LOW at random.
- question: What does the word void mean in void letPeopleCross()?
  options:
    - The function is empty
    - The function gives no value back
    - The function runs forever
  answer: 1
  explanation: void means "returns nothing". The function just does its work and ends.
```
